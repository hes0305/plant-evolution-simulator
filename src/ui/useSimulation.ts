/**
 * React binding for the engine. The engine runs in a Web Worker when the browser allows it (the
 * default), otherwise on the page's main thread; see src/sync/client.ts. The page holds only the
 * latest view of the state and re-renders when a new one arrives (at most about 10 times a second).
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { createSimulation, type SimState, type ScenarioSettings, type SimParams, type CommandInput } from '../engine';
import { MainThreadClient, WorkerClient, type EngineClient, type EngineKind } from '../sync/client';
import type { SimView, TraitQuery } from '../sync/view';
import EngineWorker from '../sync/engine.worker.ts?worker&inline';

export type RunMode = 'idle' | 'running' | 'paused';

/** Ticks (days) per second; 0 = as fast as the engine allows. */
export const SPEEDS = [1, 4, 15, 60, 180, 0] as const;

const PREF_KEY = 'plant-sim-engine';

/** The player's engine choice: ?engine=main in the address, else the saved choice, else the worker. */
function preferredEngine(): EngineKind {
  try {
    const q = new URLSearchParams(location.search).get('engine');
    if (q === 'main' || q === 'worker') return q;
    const v = localStorage.getItem(PREF_KEY);
    if (v === 'main' || v === 'worker') return v;
  } catch { /* storage can be blocked in sandboxed frames */ }
  return 'worker';
}

export interface EngineStatus {
  kind: EngineKind;
  /** Why the main thread is in use when a worker was wanted, if it is. */
  note: string | null;
  switching: boolean;
}

export function useSimulation(initialSeed: string) {
  const clientRef = useRef<EngineClient | null>(null);
  if (!clientRef.current) clientRef.current = new MainThreadClient(createSimulation({ seed: initialSeed }));
  const [mode, setMode] = useState<RunMode>('idle');
  const [speed, setSpeedState] = useState<number>(15);
  const [version, setVersion] = useState(0);
  const [busy, setBusy] = useState(false);
  const [engine, setEngine] = useState<EngineStatus>({ kind: 'main', note: null, switching: true });
  const modeRef = useRef(mode);
  const speedRef = useRef(speed);
  modeRef.current = mode;
  speedRef.current = speed;

  const bump = useCallback(() => setVersion((v) => v + 1), []);

  const attach = useCallback((c: EngineClient) => {
    c.onView = (reason) => {
      if (reason === 'target') {
        setBusy(false);
        setMode((m) => (m === 'running' ? 'running' : 'paused'));
      }
      bump();
    };
  }, [bump]);

  /** Moves the simulation to the other engine, keeping the exact state and the run mode. */
  const switchingRef = useRef(false);
  const switchTo = useCallback(async (kind: EngineKind, remember: boolean) => {
    if (switchingRef.current) return;
    switchingRef.current = true;
    try { await doSwitch(kind, remember); } finally { switchingRef.current = false; }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const doSwitch = async (kind: EngineKind, remember: boolean) => {
    const old = clientRef.current!;
    if (remember) { try { localStorage.setItem(PREF_KEY, kind); } catch { /* ignore */ } }
    if (old.kind === kind) { setEngine({ kind, note: null, switching: false }); return; }
    setEngine((e) => ({ ...e, switching: true }));
    const wasRunning = modeRef.current === 'running';
    old.pause();
    setBusy(false);
    const state = await old.getState();
    let next: EngineClient;
    let note: string | null = null;
    if (kind === 'worker') {
      try {
        next = await WorkerClient.start(() => new EngineWorker(), state);
      } catch (e) {
        note = `The background worker could not start here (${(e as Error).message}), so the simulation runs on the page.`;
        setEngine({ kind: 'main', note, switching: false });
        if (wasRunning) old.run(speedRef.current);
        return;
      }
    } else {
      next = new MainThreadClient(state);
    }
    old.onView = null;
    old.dispose();
    attach(next);
    clientRef.current = next;
    if (wasRunning) next.run(speedRef.current);
    setEngine({ kind: next.kind, note, switching: false });
    bump();
  };

  useEffect(() => {
    attach(clientRef.current!);
    const want = preferredEngine();
    if (want === 'worker') void switchTo('worker', false);
    else setEngine({ kind: 'main', note: null, switching: false });
  }, [attach, switchTo]);


  const c = () => clientRef.current!;
  const start = useCallback(() => { c().run(speedRef.current); setMode('running'); }, []);
  const pause = useCallback(() => { c().pause(); setBusy(false); setMode('paused'); }, []);
  const setSpeed = useCallback((sp: number) => { setSpeedState(sp); c().setSpeed(sp); }, []);
  const stepOnce = useCallback(() => { setBusy(false); setMode('paused'); c().step(); }, []);
  const advanceSeason = useCallback(() => { setBusy(true); c().runTo('season'); if (modeRef.current === 'idle') setMode('paused'); }, []);
  const advanceYear = useCallback(() => { setBusy(true); c().runTo('year'); if (modeRef.current === 'idle') setMode('paused'); }, []);
  const reset = useCallback((seed: string, scenario?: ScenarioSettings, params?: SimParams, templateParams?: SimState['templateParams']) => {
    // Reset keeps the current world's scenario and parameters unless new ones are given (presets).
    const cur = c().view;
    c().pause();
    setBusy(false);
    c().setState(createSimulation({ seed, scenario: scenario ?? cur.scenario, params: params ?? (scenario ? undefined : cur.params), templateParams: templateParams ?? (scenario ? undefined : cur.templateParams) }));
    setMode('idle');
  }, []);
  const replaceState = useCallback((st: SimState) => {
    c().pause();
    setBusy(false);
    c().setState(st);
    setMode('paused');
  }, []);
  /** Map and parameter edits: applied at once, between ticks, and logged for replay. */
  const edit = useCallback((cmd: CommandInput) => c().commands([cmd], true), []);
  /** Introductions: queued for the start of the next tick. */
  const enqueue = useCallback((cmd: CommandInput) => c().commands([cmd], false), []);

  const getState = useCallback(() => c().getState(), []);
  const queryCell = useCallback((cell: number) => c().queryCell(cell), []);
  const queryTraits = useCallback((q: TraitQuery) => c().queryTraits(q), []);
  const client = clientRef.current;
  return {
    sim: client.view as SimView, mode, speed, setSpeed, version, lastTickMs: client.msPerTick, busy, engine,
    start, pause, stepOnce, advanceSeason, advanceYear, reset, replaceState, edit, enqueue,
    getState, queryCell, queryTraits,
    switchEngine: (kind: EngineKind) => void switchTo(kind, true),
  };
}
