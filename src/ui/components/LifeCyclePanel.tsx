import { useEffect, useRef } from 'react';
import { type TemplateId, TEMPLATES, TEMPLATE_ORDER, CLADE_ORDER, CLADE_LABEL } from '../../engine';
import { drawLegendGlyph } from '../../rendering/worldRenderer';
import type { SimView } from '../../sync/view';

function Glyph({ templateId, stageId }: { templateId: TemplateId; stageId: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => { const g = ref.current?.getContext('2d'); if (g) drawLegendGlyph(g, templateId, stageId, 18); }, [templateId, stageId]);
  return <canvas ref={ref} width={18} height={18} className="glyph" />;
}

const PLOIDY_TEXT = { 'P/2': 'P/2 (n)', P: 'P (2n)' } as const;
const DELIVERY_TEXT = {
  waterFilmSperm: 'flagellated sperm swimming in a water film',
  pollenTubeSiphonogamy: 'pollen tube carrying non-motile sperm',
  pollenTubeMotileSperm: 'pollen tube releasing motile sperm inside the ovule',
} as const;

interface Props {
  sim: SimView;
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
      <p className="muted small">Fourteen test organisms in five clades. They are modern lineages, not ancestors of one another, and each clade's life cycle is declared separately. P is the sporophyte's ploidy (2 unless a lineage was founded as a polyploid); gametophytes carry P/2.</p>
      {CLADE_ORDER.map((clade) => (
        <div key={clade} className="clade">
          <h2 className="clade-title">{CLADE_LABEL[clade]}</h2>
      {TEMPLATE_ORDER.filter((id) => TEMPLATES[id].clade === clade).map((id) => {
        const t = TEMPLATES[id];
        const lin = sim.lineages.filter((l) => l.templateId === id);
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
            <div className="muted small">{t.modeledOn}. Dominant phase: {t.dominantPhase}. {t.sporeSystem}; {t.seedHabit ? 'seed plant' : 'free-sporing'}; male gametes by {DELIVERY_TEXT[t.maleGameteDelivery]}; {t.fertilization} fertilization; {t.sexSystem}{t.pollinationVector ? `; ${t.pollinationVector} pollination` : ''}{t.selfIncompatibility ? '; gametophytic self-incompatibility' : ''}{t.gnetaleanSecondFertilization ? '; second fertilization makes an extra zygote' : ''}.{lin.length > 0 ? ` Lineage ploidy: ${lin.map((l) => `${l.sporophytePloidy}x`).join(', ')}.` : ''}</div>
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
                    <td /><td>{k} bank</td><td>{k === 'pollen' ? 'gametophyte' : k === 'gemma' ? 'gametophyte (clonal)' : 'spore'}</td><td>P/2 (n)</td><td>cohort</td>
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
      ))}
    </div>
  );
}
