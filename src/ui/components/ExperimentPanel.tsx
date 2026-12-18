import { useEffect, useRef, useState } from 'react';
import { createSimulation, TEMPLATES, TEMPLATE_ORDER, TRAITS, type ScenarioSettings, type SimState, type TemplateId } from '../../engine';
import { MainThreadClient, WorkerClient, type EngineClient } from '../../sync/client';
import type { SimView } from '../../sync/view';
import EngineWorker from '../../sync/engine.worker.ts?worker&inline';

/** How the next map click introduces founders (stage 5 sandbox). */
export interface IntroduceSettings {
  count: number;
  /** Non-empty: found a new, separately tracked lineage with this name. */
  newLineage: string;
  traitShift: Record<string, number>;
}

export function defaultIntroduceSettings(): IntroduceSettings {
  return { count: 3, newLineage: '', traitShift: {} };
}

interface Outcome {
  tick: number;
  rows: Record<string, { lineages: number; n: number; seeds: number; patches: number; He: number | null }>;
  plantC: number;
  soilC: number;
  events: Record<string, number>;
}

/** Summary of a run by organism, for the comparison table: live counts now, diversity from the last census. */
function outcome(v: SimView): Outcome {
  const c = v.census[v.census.length - 1];
  const rows: Outcome['rows'] = {};
  for (const id of TEMPLATE_ORDER) rows[id] = { lineages: 0, n: 0, seeds: 0, patches: 0, He: null };
  const patches: Record<string, Set<number>> = {};
  const L = v.world.layers;
  for (const ind of v.individuals) {
    const sd = TEMPLATES[ind.templateId].stages.find((x) => x.id === ind.stage);
    const r = rows[ind.templateId];
    if (sd?.lifestyle === 'seed') r.seeds++;
    else if (sd?.lifestyle === 'freeLiving') r.n++;
    else continue;
    (patches[ind.templateId] ??= new Set()).add(L.patchId[ind.cell]);
  }
  for (const l of v.lineages) {
    if (l.extinctTick === null) rows[l.templateId].lineages++;
    const g = c?.genetics?.[l.id];
    const r = rows[l.templateId];
    if (g && (r.He === null || g.He > r.He)) r.He = g.He;
  }
  for (const id of TEMPLATE_ORDER) rows[id].patches = patches[id]?.size ?? 0;
  const events: Record<string, number> = {};
  for (const k of ['colonizations', 'localExtinctions', 'fires']) events[k] = v.counters[k] ?? 0;
  const y = v.ledger[v.ledger.length - 1];
  return { tick: v.tick, rows, plantC: y?.pools.plantC ?? 0, soilC: y?.pools.soilOrganicC ?? 0, events };
}

interface Props {
  sim: SimView;
  settings: IntroduceSettings;
  onSettings(s: IntroduceSettings): void;
  introduce: TemplateId | null;
  onIntroduce(id: TemplateId | null): void;
  /** Builds a new world from a seed and scenario (and optionally exact parameters). */
  onRebuild(seed: string, scenario: ScenarioSettings, params?: SimState['params'], templateParams?: SimState['templateParams']): void;
  onMessage(m: string): void;
}

export function ExperimentPanel({ sim, settings, onSettings, introduce, onIntroduce, onRebuild, onMessage }: Props) {
  const [trait, setTrait] = useState(TRAITS[0].name);
  const [founders, setFounders] = useState<Record<string, number>>(() => Object.fromEntries(sim.baseline.scenario.founders.map((f) => [f.templateId, f.count])));
  const [seed, setSeed] = useState(sim.seed);
  const [cmp, setCmp] = useState<{ base: Outcome; cur: Outcome } | null>(null);
  const [running, setRunning] = useState<string | null>(null);
  const clientRef = useRef<EngineClient | null>(null);
  useEffect(() => () => clientRef.current?.dispose(), []);
  useEffect(() => { setFounders(Object.fromEntries(sim.baseline.scenario.founders.map((f) => [f.templateId, f.count]))); setSeed(sim.seed); }, [sim.baseline, sim.seed]);

  const b = sim.baseline;
  const edits = sim.events.filter((e) => e.type === 'edit' || e.type === 'introduction' || e.type === 'disturbance').length;

  const runBaseline = async () => {
    const target = sim.tick;
    const current = outcome(sim);
    setRunning(`Building the baseline world…`);
    const state = createSimulation({ seed: b.seed, scenario: b.scenario, params: b.params, templateParams: b.templateParams });
    let client: EngineClient;
    try { client = await WorkerClient.start(() => new EngineWorker(), state); } catch { client = new MainThreadClient(state); }
    clientRef.current?.dispose();
    clientRef.current = client;
    client.onView = (reason) => {
      if (reason === 'target' || client.view.tick >= target) {
        setCmp({ base: outcome(client.view), cur: current });
        setRunning(null);
        client.onView = null;
        client.dispose();
        if (clientRef.current === client) clientRef.current = null;
      } else setRunning(`Running the baseline: day ${client.view.tick} of ${target}`);
    };
    client.runTo(target);
    if (target === 0) { setCmp({ base: outcome(client.view), cur: current }); setRunning(null); }
  };

  return (
    <div className="panel experiment">
      <h3>Introduce founders</h3>
      <p className="small muted">Choose the settings, pick an organism, then tap a map cell. A named new lineage is tracked separately from the resident one, so you can compare an edited form with the original in the same world.</p>
      <div className="row small">
        <label>Founders <input type="number" min={1} max={200} value={settings.count} onChange={(e) => onSettings({ ...settings, count: Math.max(1, Math.min(200, Number(e.target.value) || 1)) })} style={{ width: '5em' }} /></label>
        <label>New lineage name <input value={settings.newLineage} placeholder="(join resident lineage)" onChange={(e) => onSettings({ ...settings, newLineage: e.target.value })} /></label>
      </div>
      <div className="row small">
        <label>Edit genome: trait <select value={trait} onChange={(e) => setTrait(e.target.value)}>{TRAITS.map((t) => <option key={t.name} value={t.name}>{t.name}</option>)}</select></label>
        <label>shift <input type="number" step={0.5} min={-4} max={4} value={settings.traitShift[trait] ?? 0} style={{ width: '5em' }}
          onChange={(e) => { const v = Number(e.target.value) || 0; const ts = { ...settings.traitShift }; if (v) ts[trait] = v; else delete ts[trait]; onSettings({ ...settings, traitShift: ts }); }} /></label>
        {Object.keys(settings.traitShift).length > 0 && <button className="small" onClick={() => onSettings({ ...settings, traitShift: {} })}>Clear edits</button>}
      </div>
      <p className="small muted">{TRAITS.find((t) => t.name === trait)?.effect} Shifts are in standardized units (founder spread is about 0.3 to 0.6). Alleles at every QTL for the trait move, so pleiotropic traits move too. {Object.keys(settings.traitShift).length ? `Current edits: ${Object.entries(settings.traitShift).map(([k, v]) => `${k} ${v > 0 ? '+' : ''}${v}`).join(', ')}.` : 'No edits: founders are drawn from the normal founder pool.'}</p>
      <div className="row small">
        {TEMPLATE_ORDER.map((id) => (
          <button key={id} className={introduce === id ? 'small active' : 'small'} onClick={() => onIntroduce(introduce === id ? null : id)}>
            <span className="swatch" style={{ background: TEMPLATES[id].color }} />{TEMPLATES[id].label.replace(/ \(.*\)/, '')}
          </button>
        ))}
      </div>

      <h3>Protected baseline</h3>
      <p className="small muted">The world's starting point (seed "{b.seed}", scenario "{b.scenario.name}", parameters as built) is stored with the run and never changed by edits, introductions or disturbances. This run has {edits} logged change(s) since then.</p>
      <div className="row">
        <button onClick={runBaseline} disabled={!!running}>Compare with the baseline at day {sim.tick}</button>
        <button onClick={() => { onRebuild(b.seed, b.scenario, b.params, b.templateParams); onMessage('Restarted from the unmodified baseline.'); setCmp(null); }}>Restart from baseline</button>
      </div>
      {running && <p className="small">{running}</p>}
      {cmp && (
        <div className="scroll-x">
          <p className="small muted">Same seed and version, so any difference comes from your changes (and the chance events they set off). Day {cmp.base.tick}.</p>
          <table className="grid small">
            <thead><tr><th>Organism</th><th>Baseline N (seeds)</th><th>This run N (seeds)</th><th>Patches base / run</th><th>Max He base / run (last census)</th></tr></thead>
            <tbody>
              {TEMPLATE_ORDER.filter((id) => cmp.base.rows[id].n + cmp.cur.rows[id].n + cmp.base.rows[id].seeds + cmp.cur.rows[id].seeds > 0).map((id) => {
                const x = cmp.base.rows[id], y = cmp.cur.rows[id];
                return (
                  <tr key={id}>
                    <td><span className="swatch" style={{ background: TEMPLATES[id].color }} />{TEMPLATES[id].label.replace(/ \(.*\)/, '')}{y.lineages > 1 ? ` (${y.lineages} lineages)` : ''}</td>
                    <td className="num">{x.n} ({x.seeds})</td>
                    <td className="num">{y.n} ({y.seeds})</td>
                    <td className="num">{x.patches} / {y.patches}</td>
                    <td className="num">{x.He === null ? '–' : x.He.toFixed(2)} / {y.He === null ? '–' : y.He.toFixed(2)}</td>
                  </tr>
                );
              })}
              <tr><td>Plant carbon (gC m⁻²)</td><td className="num">{cmp.base.plantC.toFixed(1)}</td><td className="num">{cmp.cur.plantC.toFixed(1)}</td><td /><td /></tr>
              <tr><td>Soil organic carbon (gC m⁻²)</td><td className="num">{cmp.base.soilC.toFixed(0)}</td><td className="num">{cmp.cur.soilC.toFixed(0)}</td><td /><td /></tr>
              {Object.keys(cmp.base.events).map((k) => <tr key={k}><td>{k} (cumulative)</td><td className="num">{cmp.base.events[k]}</td><td className="num">{cmp.cur.events[k]}</td><td /><td /></tr>)}
            </tbody>
          </table>
        </div>
      )}

      <h3>Starting populations for a new world</h3>
      <p className="small muted">Founders per organism when the world is rebuilt (0 leaves it out). Rebuilding makes a new baseline with these numbers, the current scenario and the current parameters.</p>
      <table className="grid small"><tbody>
        {TEMPLATE_ORDER.map((id) => (
          <tr key={id}><td><span className="swatch" style={{ background: TEMPLATES[id].color }} />{TEMPLATES[id].label}</td>
            <td className="num"><input type="number" min={0} max={2000} value={founders[id] ?? 0} style={{ width: '5em' }} onChange={(e) => setFounders({ ...founders, [id]: Math.max(0, Math.min(2000, Number(e.target.value) || 0)) })} /></td></tr>
        ))}
      </tbody></table>
      <div className="row">
        <label className="small">Seed <input value={seed} onChange={(e) => setSeed(e.target.value)} /></label>
        <button onClick={() => {
          const old = sim.scenario.founders;
          const list = TEMPLATE_ORDER.filter((id) => (founders[id] ?? 0) > 0).map((id) => {
            const prev = old.find((f) => f.templateId === id);
            return { ...(prev ?? { templateId: id }), templateId: id, count: founders[id] };
          });
          onRebuild(seed, { ...sim.scenario, founders: list }, sim.params, sim.templateParams);
          setCmp(null);
          onMessage(`New world from seed "${seed}" with ${list.reduce((a, f) => a + f.count, 0)} founders.`);
        }}>Rebuild world</button>
      </div>
    </div>
  );
}
