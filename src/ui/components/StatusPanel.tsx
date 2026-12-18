import { calendarView, type SimState, TEMPLATES, TEMPLATE_ORDER, meanGenerationTime_d } from '../../engine';
import type { RunMode } from '../useSimulation';

export function StatusPanel({ sim, mode, lastTickMs }: { sim: SimState; mode: RunMode; lastTickMs: number }) {
  const cal = calendarView(sim.tick);
  const w = sim.weather;
  const living = sim.individuals.length;
  const units = sim.cohorts.reduce((s, c) => s + c.count, 0);
  return (
    <div className="panel status">
      <div className="clock">
        <div className="big">Year {cal.year + 1} · {cal.seasonName} · day {cal.dayOfSeason + 1}</div>
        <div className="muted">Tick {sim.tick} (1 tick = 1 day) · day of year {cal.dayOfYear} · {mode === 'running' ? 'running' : mode === 'idle' ? 'not started' : 'paused'}{lastTickMs > 0 ? ` · ${lastTickMs.toFixed(1)} ms per tick` : ''}</div>
      </div>
      <table className="kv">
        <tbody>
          <tr><th>Weather</th><td>{w.wet ? `rain ${w.precip_mm} mm` : w.dew ? 'dry, dew' : 'dry'} · {w.tmin_C.toFixed(1)} to {w.tmax_C.toFixed(1)} °C · RH {w.rh_pct.toFixed(0)}%</td></tr>
          <tr><th>Light</th><td>day length {w.dayLength_h.toFixed(1)} h · PAR {w.par_mol.toFixed(1)} mol m⁻² d⁻¹</td></tr>
          <tr><th>Living individuals</th><td>{living.toLocaleString()} (all stages)</td></tr>
          <tr><th>Propagule bank</th><td>{sim.cohorts.length.toLocaleString()} cohorts, {units.toLocaleString()} units (spores, micro/megaspores, pollen)</td></tr>
          <tr><th>Seed</th><td><code>{sim.seed}</code> · simulator {sim.simVersion}</td></tr>
        </tbody>
      </table>
      <h3>Lineages: generations are measured, not assumed</h3>
      <table className="grid">
        <thead><tr><th>Lineage</th><th>Living</th><th>Zygotes</th><th>Max generation</th><th>Mean generation time</th></tr></thead>
        <tbody>
          {TEMPLATE_ORDER.map((id) => {
            const lin = sim.lineages.find((l) => l.templateId === id);
            if (!lin) return null;
            const n = sim.individuals.filter((i) => i.templateId === id).length;
            const g = meanGenerationTime_d(lin);
            return (
              <tr key={id}>
                <td><span className="swatch" style={{ background: TEMPLATES[id].color }} />{TEMPLATES[id].label}{lin.extinctTick !== null ? ' (extinct)' : ''}</td>
                <td>{n}</td>
                <td>{lin.zygotes}</td>
                <td>{lin.maxGenerationIndex}</td>
                <td>{g === null ? 'not yet measured' : `${g.toFixed(0)} d (${(g / 365).toFixed(1)} yr)`}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="muted small">Generation time is the mean zygote-to-zygote interval on the maternal line, from individual records. One year is 365 ticks; a lineage can complete several generations per year or one per many years.</p>
    </div>
  );
}
