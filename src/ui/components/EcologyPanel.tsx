import { closure, summarizeLifeHistory, TEMPLATES, ANIMAL_SPECS, type LedgerYear } from '../../engine';
import { ParamInput } from './ParamInput';
import type { SimView } from '../../sync/view';

const r1 = (x: number) => (Math.abs(x) >= 100 ? Math.round(x) : Math.round(x * 10) / 10).toLocaleString();
const r2 = (x: number) => (Math.round(x * 100) / 100).toLocaleString();
const pct = (x: number) => `${Math.round(x * 100)}%`;

const INTERACTIONS: [string, string][] = [
  ['facilitation', 'Nurse-plant facilitation (less drought stress under cover)'],
  ['pathogens', 'Host-specific soil pathogens (Janzen-Connell)'],
  ['seedPredation', 'Seed and spore predation in the bank'],
  ['mycorrhizalFeedback', 'Mycorrhizal feedback (uptake benefit, carbon cost)'],
  ['decomposers', 'Decomposer activity (x reference rates)'],
];

function Budget({ y, label }: { y: LedgerYear; label: string }) {
  const c = closure(y);
  const C = y.carbon, W = y.water, N = y.nitrogen, P = y.phosphorus;
  return (
    <details open>
      <summary><strong>{label}</strong> <span className="muted small">({y.days} days; map means)</span></summary>
      <div className="scroll-x">
        <table className="grid small">
          <thead><tr><th>Flow</th><th>In</th><th>Out</th><th>Closure</th></tr></thead>
          <tbody>
            <tr><td>Carbon (gC m⁻²)</td>
              <td>GPP {r1(C.gpp)}; overstory litter {r1(C.overstoryLitter)}</td>
              <td>plant respiration {r1(C.autoResp + C.growthResp)}; decomposers {r1(C.heteroResp)}; fire {r1(C.fire)}; herbivores {r1(C.grazed)}; propagules {r2(C.propagules)} <span className="muted">(litterfall {r1(C.litterfall)} is internal)</span></td>
              <td className="num">{c.carbon === null ? '–' : r2(c.carbon)}</td></tr>
            <tr><td>Water (mm)</td>
              <td>rain {r1(W.precip)}; seepage {r1(W.seepage)}</td>
              <td>interception {r1(W.interception)}; evapotranspiration {r1(W.evapotranspiration)}; runoff off the map {r1(W.runoffOut)}; deep drainage {r1(W.percolation)}</td>
              <td className="num">{c.water === null ? '–' : r2(c.water)}</td></tr>
            <tr><td>Available N (g m⁻²)</td>
              <td>deposition {r2(N.deposition)}; mineralization and dung {r2(N.mineralized)}</td>
              <td>plant uptake {r2(N.uptake)}; leaching and denitrification {r2(N.leached)}; fire {r2(N.fire)}{N.unmet > 0.005 ? `; unmet demand ${r2(N.unmet)}` : ''}</td>
              <td className="num">{c.nitrogen === null ? '–' : r2(c.nitrogen)}</td></tr>
            <tr><td>Available P (g m⁻²)</td>
              <td>weathering {r2(P.weathering)}; mineralization {r2(P.mineralized)}{P.fire < 0 ? `; ash ${r2(-P.fire)}` : ''}</td>
              <td>plant uptake {r2(P.uptake)}; leaching and fixation {r2(P.leached)}{P.unmet > 0.005 ? `; unmet demand ${r2(P.unmet)}` : ''}</td>
              <td className="num">{c.phosphorus === null ? '–' : r2(c.phosphorus)}</td></tr>
          </tbody>
        </table>
      </div>
      <p className="small muted">Pools at the {y.days >= 365 ? 'end of the year' : 'last census'}: plant carbon {r1(y.pools.plantC)}, litter {r1(y.pools.litterC)}, soil organic carbon {r1(y.pools.soilOrganicC)} gC m⁻²; soil water {r1(y.pools.soilWater)} mm, standing water {r1(y.pools.surfaceWater)} mm; available N {r2(y.pools.availableN)}, P {r2(y.pools.availableP)} g m⁻².</p>
    </details>
  );
}

export function EcologyPanel({ sim, onSetParam }: { sim: SimView; onSetParam(path: string, value: number): void }) {
  const census = sim.census[sim.census.length - 1];
  const demo = census?.demography ?? {};
  const gen = census?.genetics ?? {};
  const nPatches = sim.world.patches.length;
  const ledger = sim.ledger;
  const done = ledger.length >= 2 ? ledger[ledger.length - 2] : null;
  const current = ledger[ledger.length - 1];
  const animals: Record<string, number> = { pollinator: 0, grazer: 0, frugivore: 0 };
  for (const a of sim.animals) animals[a.species]++;
  const lineages = sim.lineages.filter((l) => l.extinctTick === null || demo[l.id]);
  return (
    <div className="panel ecology">
      <h3>Populations and life histories</h3>
      <p className="small muted">Measured at the last census{census ? ` (tick ${census.tick})` : ''}. Population size is one outcome among several: a large clone or a short boom is not evolutionary success by itself, so persistence, spread across patches, genets, genetic diversity and effective size are shown beside it. Life-history strategies are measured from what individuals did, not assigned.</p>
      <div className="scroll-x">
        <table className="grid small">
          <thead><tr>
            <th>Lineage</th><th title="Free-living individuals">N</th><th title="N now / N at the previous census">λ</th>
            <th title="Births, recruits (germinations) and deaths since the previous census">B / R / D</th>
            <th title="Seeds in the soil bank (mean age in days)">Seed bank</th><th title="Spore and gemma units in banks">Spore bank</th>
            <th title={`Habitat patches occupied, of ${nPatches}; in brackets, held only by seeds`}>Patches</th>
            <th title="Genetic individuals / free-living modules (ramets)">Genets / ramets</th>
            <th title="Expected heterozygosity and harmonic-mean effective size (popgen)">He, Ne</th>
            <th>Realized life history</th>
          </tr></thead>
          <tbody>
            {lineages.map((l) => {
              const d = demo[l.id];
              const g = gen[l.id];
              const lh = summarizeLifeHistory(l.lifeHistory);
              return (
                <tr key={l.id}>
                  <td><span className="swatch" style={{ background: TEMPLATES[l.templateId].color }} />{l.name}{l.extinctTick !== null ? <span className="muted"> (extinct)</span> : null}</td>
                  <td className="num">{d?.n ?? 0}</td>
                  <td className="num">{d?.lambda ?? '–'}</td>
                  <td className="num">{d ? `${d.births} / ${d.recruits} / ${d.deaths}` : '–'}</td>
                  <td className="num">{d?.seedBank ? `${d.seedBank} (${d.seedBankAge_d} d)` : '–'}</td>
                  <td className="num">{d?.propaguleBank ? d.propaguleBank.toLocaleString() : '–'}</td>
                  <td className="num">{d ? `${d.patches.length}${d.bankOnlyPatches ? ` (${d.bankOnlyPatches})` : ''}` : '–'}</td>
                  <td className="num">{d ? `${d.genets} / ${d.ramets}` : '–'}</td>
                  <td className="num">{g ? `${r2(g.He)}, ${g.NeHarmonic === null ? '–' : r1(g.NeHarmonic)}` : '–'}</td>
                  <td>{lh ? <span title={`${lh.reproducers} reproducers have died. Semelparous ${pct(lh.semelparousShare)}, annual ${pct(lh.annualShare)}, biennial ${pct(lh.biennialShare)}; mean ${r1(lh.meanReproSeasons)} breeding seasons; first reproduction at ${r1(lh.meanAgeAtFirstRepro_d)} d; lifespan ${r1(lh.meanLifespan_d)} d; ${pct(lh.reachReproduction)} of deaths had reproduced; ${pct(lh.clonalShareOfBirths)} of births clonal.`}>{lh.label}</span> : <span className="muted">too few deaths yet</span>}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <h3>Ecosystem budgets</h3>
      <p className="small muted">Plants get energy only from light (GPP); fixed carbon returns to the air through respiration of plants, decomposers and animals and through fire, so energy is not recycled. Water, nitrogen and phosphorus cycle through plants, litter and soil. Closure is the change in pools minus net inputs: near zero means the listed flows account for what happened. Sources and units: Model tab and docs.</p>
      {current && <Budget y={current} label={`Year ${current.year + 1} so far`} />}
      {done && <Budget y={done} label={`Year ${done.year + 1}`} />}

      <h3>Interactions</h3>
      <p className="small muted">Strength 0 switches a module off; 0.5 is the default; higher values exaggerate it. Changes apply from the next day and are logged.</p>
      <table className="grid small"><tbody>
        {INTERACTIONS.map(([k, label]) => (
          <tr key={k}><td>{label}</td><td className="num"><ParamInput value={(sim.params.interactions as unknown as Record<string, number>)[k]} onCommit={(v) => onSetParam(`interactions.${k}`, v)} /></td></tr>
        ))}
        <tr><td>Nitrogen deposition (g N m⁻² yr⁻¹)</td><td className="num"><ParamInput value={sim.params.nDeposition_gN_m2_yr} onCommit={(v) => onSetParam('nDeposition_gN_m2_yr', v)} /></td></tr>
      </tbody></table>

      <h3>Animals</h3>
      <p className="small muted">Optional agents with energy budgets that move, feed, breed and die. With no pollinator agents, pollination uses the weather-driven activity field. Setting a number releases that many animals now; immigrants trickle in while a species is rare.</p>
      <table className="grid small">
        <thead><tr><th>Species</th><th>Now</th><th>Starting number</th></tr></thead>
        <tbody>
          {(['pollinator', 'grazer', 'frugivore'] as const).map((sp) => (
            <tr key={sp}>
              <td>{ANIMAL_SPECS[sp].label}</td>
              <td className="num">{animals[sp]}</td>
              <td className="num"><ParamInput value={sim.params.animals[`${sp}s` as 'pollinators']} onCommit={(v) => onSetParam(`animals.${sp}s`, v)} /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
