import { useEffect, useState } from 'react';
import { useSimulation } from './useSimulation';
import { Controls } from './components/Controls';
import { WorldView } from './components/WorldView';
import { StatusPanel } from './components/StatusPanel';
import { LifeCyclePanel } from './components/LifeCyclePanel';
import { EventLog } from './components/EventLog';
import { Inspector } from './components/Inspector';
import { SavePanel } from './components/SavePanel';
import { ModelPanel } from './components/ModelPanel';
import { GeneticsPanel } from './components/GeneticsPanel';
import { EnvironmentPanel, toolCommand, type Tool } from './components/EnvironmentPanel';
import { EcologyPanel } from './components/EcologyPanel';
import { ExperimentPanel, defaultIntroduceSettings, type IntroduceSettings } from './components/ExperimentPanel';
import { brushCells, PRESETS, presetParams, type CommandInput, type TemplateId, TEMPLATES } from '../engine';
import { invalidateRenderCaches } from '../rendering/worldRenderer';
import type { MapLayer } from '../rendering/worldRenderer';

type Tab = 'status' | 'world' | 'lifecycles' | 'ecology' | 'experiment' | 'genetics' | 'inspector' | 'saves' | 'model';
const TABS: [Tab, string][] = [['status', 'Status'], ['world', 'World'], ['lifecycles', 'Life cycles'], ['ecology', 'Ecology'], ['experiment', 'Experiment'], ['genetics', 'Genetics'], ['inspector', 'Inspector'], ['saves', 'Save / load'], ['model', 'Model']];

export function App() {
  const s = useSimulation('demo-1');
  const [tab, setTab] = useState<Tab>('status');
  const [layer, setLayer] = useState<MapLayer>('habitat');
  const [showInd, setShowInd] = useState(true);
  const [hidden, setHidden] = useState<Set<TemplateId>>(new Set());
  const [cell, setCell] = useState<number | null>(null);
  const [introduce, setIntroduce] = useState<TemplateId | null>(null);
  const [intro, setIntro] = useState<IntroduceSettings>(defaultIntroduceSettings);
  const [message, setMessage] = useState<string | null>(null);
  const [tool, setTool] = useState<Tool>({ kind: 'inspect' });
  const [brush, setBrush] = useState(1);
  // Editor commands are queued and applied at once (between ticks), then logged for replay.
  const command = (cmd: CommandInput) => s.edit(cmd);
  // Each new view may carry edited terrain: let the renderer recompute its cached ranges.
  useEffect(() => { invalidateRenderCaches(); }, [s.version]);
  const painting = tool.kind !== 'inspect';

  return (
    <div className="app">
      <header>
        <h1>Plant Evolution Simulator <span className="muted small">stage 5: life histories, ecology and ecosystem cycles · runs offline</span></h1>
        <Controls
          mode={s.mode} busy={s.busy} speed={s.speed} seed={s.sim.seed}
          onStart={s.start} onPause={s.pause} onStep={s.stepOnce} onSeason={s.advanceSeason} onYear={s.advanceYear}
          onSpeed={s.setSpeed} onReset={(seed) => { s.reset(seed); setCell(null); setMessage(`World rebuilt from seed "${seed}".`); }}
        />
        {message && <div className="message" onClick={() => setMessage(null)}>{message} <span className="muted">(click to dismiss)</span></div>}
      </header>
      <main>
        <div className="left">
          <WorldView
            sim={s.sim} version={s.version} layer={layer} onLayer={setLayer} showIndividuals={showInd} onShowIndividuals={setShowInd}
            hidden={hidden} selectedCell={cell} introduce={introduce} painting={painting && tab === 'world'}
            onPaintCell={(c) => { const cmd = toolCommand(tool, brushCells(s.sim.world, c, brush)); if (cmd) command(cmd); setCell(c); }}
            onSelectCell={(c) => {
              if (introduce) {
                const n = intro.count;
                const shift = Object.keys(intro.traitShift).length ? { ...intro.traitShift } : undefined;
                s.enqueue({ type: 'introduce', templateId: introduce, cell: c, count: n, ...(shift ? { traitShift: shift } : {}), ...(intro.newLineage.trim() ? { newLineage: intro.newLineage.trim() } : {}) });
                setMessage(`Queued ${n} ${TEMPLATES[introduce].label} founder(s) for the next tick${intro.newLineage.trim() ? ` as lineage "${intro.newLineage.trim()}"` : ''}${shift ? ' with edited genomes' : ''}.`);
                setIntroduce(null);
              } else { setCell(c); setTab('inspector'); }
            }}
          />
          <EventLog sim={s.sim} />
        </div>
        <div className="right">
          <nav className="tabs">{TABS.map(([id, label]) => <button key={id} className={tab === id ? 'active' : ''} onClick={() => setTab(id)}>{label}</button>)}</nav>
          {tab === 'status' && <StatusPanel sim={s.sim} mode={s.mode} lastTickMs={s.lastTickMs} engine={s.engine} onEngine={s.switchEngine} />}
          {tab === 'lifecycles' && (
            <LifeCyclePanel sim={s.sim} hidden={hidden} introduce={introduce}
              onIntroduce={setIntroduce}
              onToggleHidden={(id) => setHidden((h) => { const n = new Set(h); if (n.has(id)) n.delete(id); else n.add(id); return n; })} />
          )}
          {tab === 'ecology' && <EcologyPanel sim={s.sim} onSetParam={(path, value) => command({ type: 'setParam', path, value })} />}
          {tab === 'experiment' && (
            <ExperimentPanel sim={s.sim} settings={intro} onSettings={setIntro} introduce={introduce} onIntroduce={setIntroduce} onMessage={setMessage}
              onRebuild={(seed, scenario, params, tp) => { s.reset(seed, scenario, params, tp); setCell(null); }} />
          )}
          {tab === 'genetics' && <GeneticsPanel sim={s.sim} version={s.version} queryTraits={s.queryTraits} />}
          {tab === 'world' && (
            <EnvironmentPanel sim={s.sim} tool={tool} onTool={setTool} brush={brush} onBrush={setBrush} onCommand={command}
              onPreset={(seed, id) => {
                const p = PRESETS.find((x) => x.id === id)!;
                s.reset(seed, p.scenario, presetParams(p));
                setCell(null);
                setMessage(`Built "${p.label}" from seed "${seed}".`);
              }} />
          )}
          {tab === 'inspector' && <Inspector sim={s.sim} cell={cell} version={s.version} queryCell={s.queryCell} />}
          {tab === 'saves' && <SavePanel getState={s.getState} onLoad={(st) => { s.replaceState(st); setCell(null); }} onMessage={setMessage} />}
          {tab === 'model' && <ModelPanel sim={s.sim} onSetParam={(path, value) => command({ type: 'setParam', path, value })} />}
        </div>
      </main>
    </div>
  );
}
