import { type SimState, PIPELINE, TEMPLATES, TEMPLATE_ORDER } from '../../engine';

export function ModelPanel({ sim }: { sim: SimState }) {
  return (
    <div className="panel model">
      <h3>Update pipeline (one tick = one day)</h3>
      <ol className="pipeline">
        {PIPELINE.map((p) => <li key={p.id}><strong>{p.label}</strong> <span className="muted small">spec: {p.spec}</span></li>)}
      </ol>
      <p className="small muted">A census runs every {sim.params.censusInterval} ticks. Births are added and deaths removed at the end of each phase, so each phase reads the state as it stood when the phase began.</p>
      <h3>Biological reference notes</h3>
      <p className="small muted">[E] established biology · [A] model abstraction · [S] speculative or playability choice. Sources are listed in docs/biological-model.md.</p>
      {TEMPLATE_ORDER.map((id) => (
        <section key={id}>
          <h4><span className="swatch" style={{ background: TEMPLATES[id].color }} />{TEMPLATES[id].label}</h4>
          <ul className="small">{TEMPLATES[id].notes.map((n, i) => <li key={i}>{n}</li>)}</ul>
          <details className="small"><summary>Lineage parameters</summary>
            <table className="grid small"><tbody>{Object.entries(sim.templateParams[id]).map(([k, v]) => <tr key={k}><td><code>{k}</code></td><td className="num">{v}</td></tr>)}</tbody></table>
          </details>
        </section>
      ))}
      <h3>Global parameters</h3>
      <table className="grid small"><tbody>
        {Object.entries(sim.params).filter(([, v]) => typeof v === 'number').map(([k, v]) => <tr key={k}><td><code>{k}</code></td><td className="num">{String(v)}</td></tr>)}
        {Object.entries(sim.params.climate).map(([k, v]) => <tr key={k}><td><code>climate.{k}</code></td><td className="num">{String(v)}</td></tr>)}
      </tbody></table>
    </div>
  );
}
