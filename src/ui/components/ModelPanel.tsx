import { PIPELINE, TEMPLATES, TEMPLATE_ORDER } from '../../engine';
import { ParamInput } from './ParamInput';
import type { SimView } from '../../sync/view';

/** Environment notes (stage 4); details and full references in docs/biological-model.md section 4. */
const ENV_NOTES: string[] = [
  '[E method, A values] Terrain: slope and aspect by finite differences; water flows to the steepest downhill neighbour (D8; O\'Callaghan and Mark 1984); wetness uses the topographic wetness index (Beven and Kirkby 1979).',
  '[E lapse rate, A slope term] Microclimate: temperature falls 0.0065 °C per m of elevation; equator-facing slopes get more radiation and are warmer (Barry 2008).',
  '[E method] Weather is drawn daily from the climate: wet/dry Markov chain with gamma rainfall (Richardson 1981), seasonal temperature with persistent anomalies. Climate (normals, trends, extreme-event frequencies) is kept separate from weather.',
  '[E direction, A rates, S acceleration] Soils follow parent material, relief, climate, organisms and time (Jenny 1941; Brady and Weil 2017): weathering, leaching and acidification, decomposition and mineralization, erosion and deposition. Soil processes run 10 times faster than real time by default.',
  '[E direction] Serpentine soils: low Ca:Mg and toxic metals (Brady, Kruckeberg and Bradshaw 2005). Acid soils: aluminium toxicity (Kochian et al. 2015). Salinity tolerance (Munns and Tester 2008). Flooding tolerance (Voesenek and Bailey-Serres 2015).',
  '[A] Hydrology: interception, infiltration, routed runoff, interflow, drainage, groundwater seepage, ponding and flooding. Soil moisture and the free-water film for swimming sperm are separate variables.',
  '[E concepts, A rates] Disturbance kills and opens space: fire (Bond and Keeley 2005), grazing limited by costly defense (Coley, Bryant and Chapin 1985), trampling, flooding, erosion (Pickett and White 1985).',
  '[A] Performance is the product of light, temperature, water, nutrient, pH, salinity, metal, flood and heat factors. Each tolerance is heritable and each has a cost, so specialization involves trade-offs.',
];

export function ModelPanel({ sim, onSetParam }: { sim: SimView; onSetParam(path: string, value: number): void }) {
  return (
    <div className="panel model">
      <h3>Update pipeline (one tick = one day)</h3>
      <ol className="pipeline">
        {PIPELINE.map((p) => <li key={p.id}><strong>{p.label}</strong> <span className="muted small">spec: {p.spec}</span></li>)}
      </ol>
      <p className="small muted">A census runs every {sim.params.censusInterval} ticks. Births are added and deaths removed at the end of each phase, so each phase reads the state as it stood when the phase began.</p>
      <h3>Biological reference notes</h3>
      <p className="small muted">[E] established biology · [A] model abstraction · [S] speculative or playability choice. Sources are listed in docs/biological-model.md.</p>
      <section>
        <h4>Environment and niches</h4>
        <ul className="small">{ENV_NOTES.map((n, i) => <li key={i}>{n}</li>)}</ul>
      </section>
      {TEMPLATE_ORDER.map((id) => (
        <section key={id}>
          <h4><span className="swatch" style={{ background: TEMPLATES[id].color }} />{TEMPLATES[id].label}</h4>
          <ul className="small">{TEMPLATES[id].notes.map((n, i) => <li key={i}>{n}</li>)}</ul>
          <details className="small"><summary>Lineage parameters</summary>
            <table className="grid small"><tbody>{Object.entries(sim.templateParams[id]).map(([k, v]) => <tr key={k}><td><code>{k}</code></td><td className="num"><ParamInput value={v} onCommit={(x) => onSetParam(`tp.${id}.${k}`, x)} /></td></tr>)}</tbody></table>
          </details>
        </section>
      ))}
      <h3>Global parameters</h3>
      <p className="small muted">Every value is editable: type a number and press Enter. Each change is applied from the next day and recorded in the experiment's command log.</p>
      <table className="grid small"><tbody>
        {Object.entries(sim.params).filter(([, v]) => typeof v === 'number').map(([k, v]) => <tr key={k}><td><code>{k}</code></td><td className="num"><ParamInput value={v as number} onCommit={(x) => onSetParam(k, x)} /></td></tr>)}
        {Object.entries(sim.params.climate).map(([k, v]) => <tr key={k}><td><code>climate.{k}</code></td><td className="num">{typeof v === 'number' ? <ParamInput value={v} onCommit={(x) => onSetParam(`climate.${k}`, x)} /> : String(v)}</td></tr>)}
      </tbody></table>
    </div>
  );
}
