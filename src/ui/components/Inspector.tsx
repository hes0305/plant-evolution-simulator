import { useState } from 'react';
import { type SimState, TEMPLATES, cellLabel, soilMoistureFraction, formatDate, LOCI, TRAITS, NODES, MODULES } from '../../engine';

export function Inspector({ sim, cell }: { sim: SimState; cell: number | null }) {
  const [selected, setSelected] = useState<number | null>(null);
  if (cell === null) return <div className="panel"><p className="muted">Click a cell on the map to inspect its environment and the individuals in it.</p></div>;
  const L = sim.world.layers;
  const patch = sim.world.patches[L.patchId[cell]];
  const here = sim.individuals.filter((i) => i.cell === cell);
  const cohorts = sim.cohorts.filter((c) => c.cell === cell);
  const ind = here.find((i) => i.id === selected) ?? null;
  return (
    <div className="panel inspector">
      <h3>Cell {cellLabel(sim.world, cell)} (index {cell})</h3>
      <table className="kv"><tbody>
        <tr><th>Patch</th><td>#{patch.id} {patch.kind} · substrate {L.substrate[cell] === 0 ? 'soil' : 'rock'}</td></tr>
        <tr><th>Elevation</th><td>{L.elevation_m[cell].toFixed(1)} m · wetness index {L.wetness[cell].toFixed(2)}</td></tr>
        <tr><th>Soil water</th><td>{L.soilWater_mm[cell].toFixed(1)} of {L.whc_mm[cell]} mm ({(soilMoistureFraction(sim.world, cell) * 100).toFixed(0)}%)</td></tr>
        <tr><th>Water film</th><td>{L.film[cell].toFixed(2)} for {L.filmHours[cell].toFixed(1)} h {L.film[cell] >= sim.params.filmThreshold && L.filmHours[cell] >= sim.params.filmMinHours ? '(sperm can swim today)' : '(too dry for swimming sperm)'}</td></tr>
        <tr><th>Light</th><td>canopy openness {L.canopyOpenness[cell].toFixed(2)} · plant leaf area {L.leafArea_m2[cell].toFixed(2)} m²</td></tr>
        <tr><th>Pollinators</th><td>activity {L.pollinators[cell].toFixed(2)}</td></tr>
        <tr><th>Soil nutrients</th><td>{L.soilNutrients[cell].toFixed(3)} now · fertility {L.fertility[cell].toFixed(2)} (relative, 0 to 1) · mineral stress {L.mineralStress[cell].toFixed(2)}</td></tr>
      </tbody></table>
      <h3>Individuals here ({here.length})</h3>
      <table className="grid small">
        <thead><tr><th>#</th><th>Lineage</th><th>Stage</th><th>Phase</th><th>Ploidy</th><th>Sex</th><th>Age</th><th>Biomass</th></tr></thead>
        <tbody>
          {here.map((i) => {
            const sd = TEMPLATES[i.templateId].stages.find((s) => s.id === i.stage)!;
            return (
              <tr key={i.id} className={i.id === selected ? 'sel' : ''} onClick={() => setSelected(i.id)}>
                <td>{i.id}</td>
                <td><span className="swatch" style={{ background: TEMPLATES[i.templateId].color }} />{i.templateId}</td>
                <td>{sd.label}</td><td>{i.phase}</td><td>{i.ploidy}n</td><td>{i.reproduction.sex}</td>
                <td>{sim.tick - i.bornTick} d</td><td>{i.size.biomass_gC.toFixed(3)} gC</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {cohorts.length > 0 && (
        <p className="small">Propagule bank here: {cohorts.map((c) => `${c.count.toLocaleString()} ${c.kind} (${c.templateId}, from #${c.parentId})`).join('; ')}</p>
      )}
      {ind && (
        <div className="detail">
          <h3>Individual #{ind.id}</h3>
          <table className="kv"><tbody>
            <tr><th>Origin</th><td>{ind.originEvent} at {formatDate(ind.bornTick)}; mother {ind.motherId ?? 'none'}, father {ind.fatherId ?? 'none'}; genet {ind.genetId}</td></tr>
            <tr><th>Stage</th><td>{ind.stage} since tick {ind.stageEnteredTick}; {ind.phase}, {ind.ploidy} chromosome set(s)</td></tr>
            <tr><th>Attached to</th><td>{ind.hostId ?? 'free-living'}{ind.reproduction.attachedCount ? ` · bears ${ind.reproduction.attachedCount} attached sporophyte(s)` : ''}</td></tr>
            <tr><th>Resources</th><td>labile carbon {ind.resources.carbon_gC.toFixed(4)} gC · storage {ind.resources.storage_gC.toFixed(4)} gC · nutrient supply {ind.resources.nutrientStatus.toFixed(2)} · biomass {ind.size.biomass_gC.toFixed(4)} gC · height {(ind.size.height_m * 100).toFixed(1)} cm · photosynthetic area {(ind.size.leafArea_m2 * 1e4).toFixed(1)} cm²</td></tr>
            <tr><th>Health</th><td>stress {ind.health.stress.toFixed(2)} · {ind.health.dormant ? 'dormant/desiccated' : 'active'}</td></tr>
            <tr><th>Reproduction</th><td>gametangia {ind.reproduction.gametangiaMature ? 'mature' : 'no'} · ovules {ind.reproduction.ovules.length}{ind.reproduction.seedTissue ? ` · seed nutritive tissue: ${ind.reproduction.seedTissue.nutritive} (${ind.reproduction.seedTissue.nutritivePloidy}n)` : ''}</td></tr>
            <tr><th>Lineage generation</th><td>{ind.generationIndex}</td></tr>
            <tr><th>Allocation</th><td>{TEMPLATES[ind.templateId].clade === 'bryophyte' || ind.phase === 'gametophyte' ? 'rhizoids/absorptive' : 'roots'} {(ind.size.rootFraction * 100).toFixed(0)}% · photosynthetic tissue {(ind.size.leafFraction * 100).toFixed(0)}% · stem/support {((1 - ind.size.rootFraction - ind.size.leafFraction) * 100).toFixed(0)}% of biomass</td></tr>
            <tr><th>Genome</th><td><code className="genome">{ind.genome.sets.map((s, k) => `set ${k + 1}: ` + s.map((v, j) => `${LOCI[j].name}=${Number.isInteger(v) ? v : v.toFixed(2)}`).join(' ')).join('\n')}</code></td></tr>
          </tbody></table>
          <h4>Expressed traits ({ind.phase}, {ind.ploidy === 1 ? 'haploid: single allele expressed' : `${ind.ploidy} sets: dominance applies`})</h4>
          <table className="grid small"><tbody>
            {(['morphology', 'physiology', 'phenology', 'reproduction', 'lifeHistory'] as const).map((d) => {
              const ts = TRAITS.filter((t) => t.domain === d && t.clades.includes(TEMPLATES[ind.templateId].clade));
              return ts.length ? <tr key={d}><th>{d === 'lifeHistory' ? 'life history' : d}</th><td>{ts.map((t) => `${t.name} ${(ind.traits[t.name] ?? 0).toFixed(2)}`).join(' · ')}</td></tr> : null;
            })}
          </tbody></table>
          <h4>Development (gene-regulatory network)</h4>
          <p className="muted small">Inherited value: module output in a reference environment (all signals neutral). Realized value: today's output given the cues this individual experiences. The difference is plasticity.</p>
          <table className="grid small">
            <thead><tr><th>Module</th><th>Inherited</th><th>Realized</th><th /></tr></thead>
            <tbody>{MODULES.map((m, j) => {
              const r = ind.dev.ref[j], o = ind.dev.out[j];
              return <tr key={m.name}><td><code>{m.name}</code></td><td className="num">{r.toFixed(2)}</td><td className="num">{o.toFixed(2)}</td>
                <td><svg width="80" height="8"><rect width="80" height="8" fill="#eee" /><rect width={80 * o} height="8" fill="#5a9" /><line x1={80 * r} x2={80 * r} y1="0" y2="8" stroke="#333" /></svg></td></tr>;
            })}</tbody>
          </table>
          <p className="small">Regulators: {NODES.map((n, j) => `${n.name} ${ind.dev.act[j].toFixed(2)}`).join(' · ')}</p>
          <h4>History</h4>
          <ul className="history">{ind.history.map((h, k) => <li key={k}>tick {h.tick}: {h.event}</li>)}</ul>
        </div>
      )}
    </div>
  );
}
