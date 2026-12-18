import { useState } from 'react';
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
import { queueCommand, type TemplateId, TEMPLATES } from '../engine';
import type { MapLayer } from '../rendering/worldRenderer';

type Tab = 'status' | 'lifecycles' | 'genetics' | 'inspector' | 'saves' | 'model';
const TABS: [Tab, string][] = [['status', 'Status'], ['lifecycles', 'Life cycles'], ['genetics', 'Genetics'], ['inspector', 'Inspector'], ['saves', 'Save / load'], ['model', 'Model']];

export function App() {
  const s = useSimulation('demo-1');
  const [tab, setTab] = useState<Tab>('status');
  const [layer, setLayer] = useState<MapLayer>('habitat');
  const [showInd, setShowInd] = useState(true);
  const [hidden, setHidden] = useState<Set<TemplateId>>(new Set());
  const [cell, setCell] = useState<number | null>(null);
  const [introduce, setIntroduce] = useState<TemplateId | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  return (
    <div className="app">
      <header>
        <h1>Plant Evolution Simulator <span className="muted small">stage 3: genetics and development</span></h1>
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
            hidden={hidden} selectedCell={cell} introduce={introduce}
            onSelectCell={(c) => {
              if (introduce) {
                const n = TEMPLATES[introduce].clade === 'bryophyte' ? 1 : 3;
                queueCommand(s.simRef.current, { type: 'introduce', templateId: introduce, cell: c, count: n });
                setMessage(`Queued ${n} ${TEMPLATES[introduce].label} founder(s) for the next tick.`);
                setIntroduce(null);
                s.refresh();
              } else { setCell(c); setTab('inspector'); }
            }}
          />
          <EventLog sim={s.sim} />
        </div>
        <div className="right">
          <nav className="tabs">{TABS.map(([id, label]) => <button key={id} className={tab === id ? 'active' : ''} onClick={() => setTab(id)}>{label}</button>)}</nav>
          {tab === 'status' && <StatusPanel sim={s.sim} mode={s.mode} lastTickMs={s.lastTickMs} />}
          {tab === 'lifecycles' && (
            <LifeCyclePanel sim={s.sim} hidden={hidden} introduce={introduce}
              onIntroduce={setIntroduce}
              onToggleHidden={(id) => setHidden((h) => { const n = new Set(h); if (n.has(id)) n.delete(id); else n.add(id); return n; })} />
          )}
          {tab === 'genetics' && <GeneticsPanel sim={s.sim} />}
          {tab === 'inspector' && <Inspector sim={s.sim} cell={cell} />}
          {tab === 'saves' && <SavePanel sim={s.sim} onLoad={(st) => { s.replaceState(st); setCell(null); }} onMessage={setMessage} />}
          {tab === 'model' && <ModelPanel sim={s.sim} />}
        </div>
      </main>
    </div>
  );
}
