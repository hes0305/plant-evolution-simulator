import { useEffect, useRef } from 'react';
import { type SimState, type TemplateId, TEMPLATES, TEMPLATE_ORDER } from '../../engine';
import { drawLegendGlyph } from '../../rendering/worldRenderer';

function Glyph({ templateId, stageId }: { templateId: TemplateId; stageId: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => { const g = ref.current?.getContext('2d'); if (g) drawLegendGlyph(g, templateId, stageId, 18); }, [templateId, stageId]);
  return <canvas ref={ref} width={18} height={18} className="glyph" />;
}

const PLOIDY_TEXT = { 'P/2': 'P/2 (haploid, n)', P: 'P (diploid, 2n)' } as const;
const DELIVERY_TEXT = {
  waterFilmSperm: 'flagellated sperm swimming in a water film',
  pollenTubeSiphonogamy: 'pollen tube carrying non-motile sperm',
  pollenTubeMotileSperm: 'pollen tube releasing motile sperm inside the ovule',
} as const;

interface Props {
  sim: SimState;
  hidden: Set<TemplateId>;
  onToggleHidden(id: TemplateId): void;
  introduce: TemplateId | null;
  onIntroduce(id: TemplateId | null): void;
}

export function LifeCyclePanel({ sim, hidden, onToggleHidden, introduce, onIntroduce }: Props) {
  const counts: Record<string, Record<string, number>> = {};
  for (const ind of sim.individuals) {
    const t = (counts[ind.templateId] ??= {});
    t[ind.stage] = (t[ind.stage] ?? 0) + 1;
  }
  const bank: Record<string, Record<string, number>> = {};
  for (const c of sim.cohorts) {
    const t = (bank[c.templateId] ??= {});
    t[c.kind] = (t[c.kind] ?? 0) + c.count;
  }
  return (
    <div className="panel lifecycles">
      <p className="muted small">Starter test organisms, one per major group. They are modern lineages, not ancestors of one another. P is the sporophyte's ploidy (2 in these diploid lineages).</p>
      {TEMPLATE_ORDER.map((id) => {
        const t = TEMPLATES[id];
        return (
          <section key={id} className="tpl">
            <div className="row">
              <h3><span className="swatch" style={{ background: t.color }} />{t.label}</h3>
              <span className="spacer" />
              <label className="small"><input type="checkbox" checked={!hidden.has(id)} onChange={() => onToggleHidden(id)} /> show</label>
              <button className={introduce === id ? 'small active' : 'small'} onClick={() => onIntroduce(introduce === id ? null : id)} title="Then click a map cell to add founders">
                {introduce === id ? 'Cancel' : 'Introduce'}
              </button>
            </div>
            <div className="muted small">{t.modeledOn}. Dominant phase: {t.dominantPhase}. {t.sporeSystem}; {t.seedHabit ? 'seed plant' : 'free-sporing'}; male gametes by {DELIVERY_TEXT[t.maleGameteDelivery]}; {t.fertilization} fertilization; {t.sexSystem}{t.pollinationVector ? `; ${t.pollinationVector} pollination` : ''}.</div>
            <table className="grid stages">
              <thead><tr><th /><th>Stage</th><th>Phase</th><th>Ploidy</th><th>Lifestyle</th><th>Now</th></tr></thead>
              <tbody>
                {t.stages.map((s) => (
                  <tr key={s.id} title={s.description}>
                    <td><Glyph templateId={id} stageId={s.id} /></td>
                    <td>{s.label}</td>
                    <td>{s.phase}</td>
                    <td>{PLOIDY_TEXT[s.ploidy]}</td>
                    <td>{s.lifestyle}</td>
                    <td className="num">{counts[id]?.[s.id] ?? 0}</td>
                  </tr>
                ))}
                {t.cohortKinds.map((k) => (
                  <tr key={k} title="Propagule units in the bank (cohorts; genotypes drawn at establishment)">
                    <td /><td>{k} bank</td><td>{k === 'pollen' ? 'gametophyte' : 'spore'}</td><td>P/2 (haploid, n)</td><td>cohort</td>
                    <td className="num">{(bank[id]?.[k] ?? 0).toLocaleString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <details>
              <summary>Life-cycle transitions</summary>
              <ol className="transitions">
                {t.transitions.map((tr, i) => <li key={i}><code>{tr.from}</code> → <code>{tr.to}</code> <em>({tr.action})</em>: {tr.note}</li>)}
              </ol>
            </details>
          </section>
        );
      })}
    </div>
  );
}
