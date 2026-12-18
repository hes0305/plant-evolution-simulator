import { useEffect, useState } from 'react';
import {
  type PopGenRecord, type Phase, TEMPLATES, TEMPLATE_ORDER, TRAITS, CHROMOSOMES, LOCI, MODULES, NODES,
  
} from '../../engine';
import type { SimView, TraitQuery, TraitSummaryData } from '../../sync/view';

const DOMAINS = ['morphology', 'physiology', 'phenology', 'reproduction', 'lifeHistory'] as const;
const CORR_TRAITS = ['photosynthesis', 'respiration', 'waterUse', 'desiccationTolerance', 'defense', 'maturationRate', 'reproEffort', 'longevity'];

const f = (v: number | null | undefined, d = 2) => (v === null || v === undefined || !Number.isFinite(v) ? '–' : v.toFixed(d));

/** A small SVG line chart of one statistic over censuses, one line per lineage. */
function Series({ sim, stat, label, max }: { sim: SimView; stat: keyof PopGenRecord; label: string; max?: number }) {
  const W = 360, H = 110, P = 24;
  const recs = sim.census.filter((c) => c.genetics);
  if (recs.length < 2) return <p className="muted small">{label}: needs two or more censuses.</p>;
  const t0 = recs[0].tick, t1 = recs[recs.length - 1].tick;
  let top = max ?? 0;
  if (max === undefined) for (const c of recs) for (const g of Object.values(c.genetics!)) { const v = g[stat]; if (typeof v === 'number') top = Math.max(top, v); }
  top = top || 1;
  const x = (t: number) => P + ((t - t0) / Math.max(1, t1 - t0)) * (W - P - 6);
  const y = (v: number) => H - 16 - (v / top) * (H - 26);
  return (
    <figure className="series">
      <figcaption className="small">{label}</figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label={label}>
        <line x1={P} y1={H - 16} x2={W - 6} y2={H - 16} stroke="#bbb" />
        <text x={2} y={y(top) + 4} fontSize="9" fill="#777">{f(top, top < 10 ? 2 : 0)}</text>
        <text x={2} y={H - 13} fontSize="9" fill="#777">0</text>
        <text x={P} y={H - 2} fontSize="9" fill="#777">yr {(t0 / 365 + 1).toFixed(1)}</text>
        <text x={W - 6} y={H - 2} fontSize="9" fill="#777" textAnchor="end">yr {(t1 / 365 + 1).toFixed(1)}</text>
        {sim.lineages.map((lin) => {
          const pts = recs.map((c) => { const g = c.genetics![lin.id]; const v = g ? g[stat] : null; return typeof v === 'number' ? `${x(c.tick).toFixed(1)},${y(v).toFixed(1)}` : null; }).filter(Boolean);
          if (pts.length < 2) return null;
          return <polyline key={lin.id} points={pts.join(' ')} fill="none" stroke={TEMPLATES[lin.templateId].color} strokeWidth="1.4" />;
        })}
      </svg>
    </figure>
  );
}

/** Realized niche per lineage at the latest census: the environment where living plants are. */
function NicheTable({ sim }: { sim: SimView }) {
  const latest = [...sim.census].reverse().find((c) => c.niches);
  if (!latest) return null;
  const ms = (v: [number, number], d = 2) => `${v[0].toFixed(d)} ± ${v[1].toFixed(d)}`;
  return (
    <>
      <h3>Realized niches <span className="muted small">(environment at occupied cells, mean ± SD)</span></h3>
      <div className="scroll-x">
        <table className="grid small">
          <thead><tr><th>Lineage</th><th>N</th><th>Soil pH</th><th>Moisture</th><th>Temp. offset</th><th>Openness</th><th>Salinity</th><th>Metals</th><th>pH optimum trait</th><th>Shade tol.</th><th>Flood tol.</th></tr></thead>
          <tbody>{sim.lineages.map((l) => {
            const r = latest.niches![l.id];
            if (!r) return null;
            return (
              <tr key={l.id}>
                <td><span className="swatch" style={{ background: TEMPLATES[l.templateId].color }} />{TEMPLATES[l.templateId].label}</td>
                <td className="num">{r.n}</td><td className="num">{ms(r.pH)}</td><td className="num">{ms(r.moisture)}</td><td className="num">{ms(r.tempOffset_C)}</td>
                <td className="num">{ms(r.light)}</td><td className="num">{ms(r.salinity_dSm, 1)}</td><td className="num">{ms(r.metals)}</td>
                <td className="num">{f(r.traits.pHOptimum)}</td><td className="num">{f(r.traits.shadeTolerance)}</td><td className="num">{f(r.traits.floodTolerance)}</td>
              </tr>
            );
          })}</tbody>
        </table>
      </div>
      <p className="muted small">The fundamental niche is set by tolerance curves (lineage niche parameters plus heritable tolerance traits, Model and Genetics tabs); the realized niche also reflects dispersal, competition and history. A shift of the realized niche together with the trait means is a niche shift; a change of its spread is niche expansion or contraction.</p>
    </>
  );
}

export function GeneticsPanel({ sim, version, queryTraits }: { sim: SimView; version: number; queryTraits(q: TraitQuery): Promise<TraitSummaryData> }) {
  const [ts, setTs] = useState<TraitSummaryData | null>(null);
  const [linId, setLinId] = useState<number>(sim.lineages[0]?.id ?? 0);
  const [phaseChoice, setPhase] = useState<Phase | null>(null);
  const latest = [...sim.census].reverse().find((c) => c.genetics);
  const lin = sim.lineages.find((l) => l.id === linId) ?? sim.lineages[0];
  const clade = lin ? TEMPLATES[lin.templateId].clade : 'fern';
  // Default to the dominant, free-living phase: the gametophyte in bryophytes, the sporophyte otherwise.
  const phase: Phase = phaseChoice ?? (clade === 'bryophyte' ? 'gametophyte' : 'sporophyte');
  const relevant = TRAITS.filter((t) => t.clades.includes(clade));
  const corrTraits = CORR_TRAITS.filter((t) => relevant.some((r) => r.name === t));
  // Trait statistics need every individual's traits, so the engine computes them (in the worker when it runs there).
  const linKey = lin?.id ?? -1;
  useEffect(() => {
    if (linKey < 0) { setTs(null); return; }
    let live = true;
    const names = TRAITS.filter((t) => t.clades.includes(clade)).map((t) => t.name);
    queryTraits({ lineageId: linKey, names, phase, corrNames: CORR_TRAITS.filter((t) => names.includes(t)) }).then((d) => { if (live) setTs(d); }).catch(() => {});
    return () => { live = false; };
  }, [linKey, clade, phase, version, queryTraits]);
  const order = TEMPLATE_ORDER.map((id) => sim.lineages.find((l) => l.templateId === id)).filter((l): l is NonNullable<typeof l> => !!l);

  return (
    <div className="panel genetics">
      <h3>Population genetics by lineage {latest ? <span className="muted small">(census at tick {latest.tick})</span> : null}</h3>
      {!latest ? <p className="muted">No census yet: one runs every {sim.params.censusInterval} ticks.</p> : (
        <div className="scroll-x">
          <table className="grid small">
            <thead><tr><th>Lineage</th><th>N</th><th>He</th><th>Ho</th><th>F<sub>IS</sub></th><th>F<sub>ST</sub></th><th>Nm</th><th>Alleles/locus</th><th>N<sub>e</sub> (harm.)</th><th>N<sub>e</sub> (var.)</th><th>Selfed</th></tr></thead>
            <tbody>
              {order.map((l) => {
                const g = latest.genetics![l.id];
                return (
                  <tr key={l.id} className={l.id === lin?.id ? 'sel' : ''} onClick={() => { setLinId(l.id); setPhase(null); }} style={{ cursor: 'pointer' }}>
                    <td><span className="swatch" style={{ background: TEMPLATES[l.templateId].color }} />{TEMPLATES[l.templateId].label}</td>
                    {g ? (<>
                      <td className="num">{g.n}</td><td className="num">{f(g.He)}</td><td className="num">{f(g.Ho)}</td><td className="num">{f(g.Fis)}</td>
                      <td className="num">{f(g.Fst)}</td><td className="num">{f(g.Nm, 1)}</td><td className="num">{f(g.allelicRichness, 1)}</td>
                      <td className="num">{f(g.NeHarmonic, 0)}</td><td className="num">{f(g.NeVariance, 0)}</td>
                      <td className="num">{g.selfingShare === null ? '–' : `${(g.selfingShare * 100).toFixed(0)}%`}</td>
                    </>) : <td colSpan={10} className="muted">no living non-seed individuals at this census (e.g. an annual in its seed bank), or extinct</td>}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <p className="muted small">Neutral marker loci (8, on 6 chromosomes). He: expected heterozygosity over gene copies. Ho and F<sub>IS</sub> use individuals with two or more chromosome sets only; haploid gametophytes are never scored as heterozygous. F<sub>ST</sub> among the four map quadrants; Nm = (1/F<sub>ST</sub> − 1)/4 assumes an island model. Tap a row to choose the lineage below.</p>
      <NicheTable sim={sim} />
      <Series sim={sim} stat="He" label="Expected heterozygosity He over time" max={1} />
      <Series sim={sim} stat="allelicRichness" label="Marker alleles per locus over time (drift and bottlenecks lower it; mutation restores it)" />
      <Series sim={sim} stat="Fis" label="F_IS over time (inbreeding and selfing raise it)" max={1} />

      {lin && ts && (
        <>
          <h3>Heritable traits: {TEMPLATES[lin.templateId].label}</h3>
          <div className="row small">
            Phase: {(['sporophyte', 'gametophyte'] as Phase[]).map((p) => <button key={p} className={phase === p ? 'active' : ''} onClick={() => setPhase(p)}>{p}</button>)}
            <span className="muted"> {ts.n} living {phase}s sampled</span>
          </div>
          <p className="muted small">Expressed (genotypic) trait values in standard units; 0 is the template default. Only traits that act in the {clade} life cycle are listed. Diploid tissues express both alleles with dominance; haploid tissues express their single allele.</p>
          {DOMAINS.map((d) => {
            const rows = relevant.filter((t) => t.domain === d);
            if (!rows.length) return null;
            return (
              <details key={d} open={d === 'physiology'}>
                <summary>{d === 'lifeHistory' ? 'life history' : d} ({rows.length})</summary>
                <table className="grid small"><thead><tr><th>Trait</th><th>Mean</th><th>SD</th><th>What it does</th></tr></thead>
                  <tbody>{rows.map((t) => <tr key={t.name}><td><code>{t.name}</code></td><td className="num">{f(ts.mean[t.name])}</td><td className="num">{f(ts.sd[t.name])}</td><td className="muted">{t.effect}</td></tr>)}</tbody>
                </table>
              </details>
            );
          })}
          {corrTraits.length > 1 && ts.n < 10 && <p className="muted small">Correlations are shown once 10 or more {phase}s are sampled.</p>}
          {corrTraits.length > 1 && ts.n >= 10 && (
            <>
              <h4>Phenotypic correlations among individuals</h4>
              <p className="muted small">Pleiotropic loci (e.g. PHS1 raises photosynthesis and respiration) and linkage disequilibrium create genetic correlations, so traits do not evolve independently.</p>
              <div className="scroll-x">
                <table className="grid small corr">
                  <thead><tr><th />{corrTraits.map((t) => <th key={t} title={t}>{t.slice(0, 6)}</th>)}</tr></thead>
                  <tbody>{corrTraits.map((a) => (
                    <tr key={a}><th>{a}</th>{corrTraits.map((b) => {
                      const r = a === b ? 1 : ts.corr[a]?.[b] ?? null;
                      const bg = r === null ? 'transparent' : r > 0 ? `rgba(40,120,200,${Math.abs(r) * 0.6})` : `rgba(200,80,40,${Math.abs(r) * 0.6})`;
                      return <td key={b} className="num" style={{ background: bg }}>{f(r)}</td>;
                    })}</tr>
                  ))}</tbody>
                </table>
              </div>
            </>
          )}
        </>
      )}

      <h3>Genetic architecture</h3>
      <p className="small">{CHROMOSOMES.length} chromosomes ({CHROMOSOMES.map((c) => `${c.length_cM} cM`).join(', ')}); {LOCI.length} loci per chromosome set. Crossovers per chromosome are Poisson with mean length/100 cM (Haldane map); chromosomes assort independently.</p>
      <details><summary className="small">Loci in map order</summary>
        <table className="grid small"><thead><tr><th>Locus</th><th>Kind</th><th>Chr</th><th>cM</th><th>h</th><th>Phases</th><th>Effects</th></tr></thead>
          <tbody>{[...LOCI].sort((a, b) => a.chrom - b.chrom || a.pos_cM - b.pos_cM).map((l) => (
            <tr key={l.name}><td><code>{l.name}</code></td><td>{l.kind}</td><td>{l.chrom}</td><td className="num">{l.pos_cM.toFixed(1)}</td><td className="num">{l.h}</td>
              <td>{l.expressedIn.length === 2 ? 'both' : l.expressedIn[0]}</td>
              <td className="muted">{l.effects ? Object.entries(l.effects).map(([k, v]) => `${k} ${v > 0 ? '+' : ''}${v}`).join(', ') : ''}</td></tr>
          ))}</tbody>
        </table>
      </details>
      <details><summary className="small">Gene-regulatory network ({NODES.length} regulators, {MODULES.length} developmental modules)</summary>
        <ul className="small">{NODES.map((n) => <li key={n.name}><strong>{n.name}</strong>: {n.description} Inputs: {n.inputs.map(([s, w]) => `${s} ${w}`).join(', ')}; cross-link from {n.cross.from} {n.cross.weight}.</li>)}</ul>
        <ul className="small">{MODULES.map((m) => <li key={m.name}><strong>{m.name}</strong>: {m.description} Regulators: {m.links.map(([s, w]) => `${s} ${w > 0 ? '+' : ''}${w}`).join(', ')}.</li>)}</ul>
      </details>
    </div>
  );
}
