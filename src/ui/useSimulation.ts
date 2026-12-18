/**
 * React binding for the engine. The simulation state lives in a ref (it is mutated in place by the
 * engine); React re-renders panels at most ~10 times per second. Ticks run inside a per-frame time
 * budget so the page stays responsive at high speeds.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { createSimulation, step, type SimState, type ScenarioSettings, type SimParams, nextSeasonStartTick, nextYearStartTick } from '../engine';

export type RunMode = 'idle' | 'running' | 'paused';

/** Ticks (days) per second; 0 = as fast as the frame budget allows. */
export const SPEEDS = [1, 4, 15, 60, 180, 0] as const;

const FRAME_BUDGET_MS = 28;

export function useSimulation(initialSeed: string) {
  const simRef = useRef<SimState>(createSimulation({ seed: initialSeed }));
  const [mode, setMode] = useState<RunMode>('idle');
  const [speed, setSpeed] = useState<number>(15);
  const [version, setVersion] = useState(0);
  const [lastTickMs, setLastTickMs] = useState(0);
  const targetRef = useRef<number | null>(null);
  const modeRef = useRef(mode);
  const speedRef = useRef(speed);
  modeRef.current = mode;
  speedRef.current = speed;

  const bump = useCallback(() => setVersion((v) => v + 1), []);

  useEffect(() => {
    let raf = 0;
    let last = performance.now();
    let acc = 0;
    let lastUi = 0;
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      const dt = Math.min(0.25, (now - last) / 1000);
      last = now;
      const target = targetRef.current;
      if (modeRef.current !== 'running' && target === null) { acc = 0; return; }
      const sim = simRef.current;
      const start = performance.now();
      let ran = 0;
      if (target !== null) {
        while (sim.tick < target && performance.now() - start < FRAME_BUDGET_MS) { step(sim); ran++; }
        if (sim.tick >= target) { targetRef.current = null; setMode((m) => (m === 'running' ? 'running' : 'paused')); }
      } else {
        const sp = speedRef.current;
        if (sp === 0) {
          while (performance.now() - start < FRAME_BUDGET_MS) { step(sim); ran++; }
        } else {
          acc += dt * sp;
          while (acc >= 1 && performance.now() - start < FRAME_BUDGET_MS) { step(sim); acc -= 1; ran++; }
          if (acc > 3) acc = 3; // do not build up a backlog when the engine cannot keep up
        }
      }
      if (ran > 0) {
        setLastTickMs((performance.now() - start) / ran);
        if (now - lastUi > 100 || targetRef.current === null) { lastUi = now; bump(); }
      }
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [bump]);

  const start = useCallback(() => setMode('running'), []);
  const pause = useCallback(() => { setMode('paused'); targetRef.current = null; }, []);
  const stepOnce = useCallback(() => { targetRef.current = null; setMode((m) => (m === 'running' ? 'paused' : m === 'idle' ? 'paused' : m)); step(simRef.current); bump(); }, [bump]);
  const advanceSeason = useCallback(() => { targetRef.current = nextSeasonStartTick(simRef.current.tick); if (modeRef.current === 'idle') setMode('paused'); }, []);
  const advanceYear = useCallback(() => { targetRef.current = nextYearStartTick(simRef.current.tick); if (modeRef.current === 'idle') setMode('paused'); }, []);
  const reset = useCallback((seed: string, scenario?: ScenarioSettings, params?: SimParams) => {
    targetRef.current = null;
    // Reset keeps the current world's scenario and parameters unless new ones are given (presets).
    const cur = simRef.current;
    simRef.current = createSimulation({ seed, scenario: scenario ?? cur.scenario, params: params ?? (scenario ? undefined : cur.params) });
    setMode('idle');
    bump();
  }, [bump]);
  const replaceState = useCallback((s: SimState) => {
    targetRef.current = null;
    simRef.current = s;
    setMode('paused');
    bump();
  }, [bump]);

  return {
    sim: simRef.current, simRef, mode, speed, setSpeed, version, lastTickMs, busy: targetRef.current !== null,
    start, pause, stepOnce, advanceSeason, advanceYear, reset, replaceState, refresh: bump,
  };
}
