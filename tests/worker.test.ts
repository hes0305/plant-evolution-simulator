/**
 * Stage 4.1: engine in a Web Worker. The worker's logic (EngineHost) is plain TypeScript with an
 * injected clock and posting function, so it is tested here in Node with a manual timer queue.
 * The browser worker itself, the main-thread fallback and the offline cache are checked in
 * headless Chrome (docs/test-report.md).
 */
import { describe, it, expect } from 'vitest';
import { EngineHost, type HostTimers } from '../src/sync/host';
import type { FromWorker } from '../src/sync/protocol';
import { makeView, mergeCensus, cellDetail, traitSummaryData } from '../src/sync/view';
import { swSource } from '../build/offlineCache';
import { createSimulation, runUntil, runTicks, queueCommand, applyPendingCommands, stateHash, nextYearStartTick, type SimState } from '../src/engine';
import { world } from './helpers';

/** A host driven by a fake clock: every call to now() advances 1 ms; timers run in order. */
function harness(state: SimState) {
  let clock = 0;
  const queue: { at: number; fn: () => void; id: number }[] = [];
  let nextId = 1;
  const t: HostTimers = {
    now: () => ++clock,
    setTimeout: (fn, ms) => { const id = nextId++; queue.push({ at: clock + ms, fn, id }); return id; },
    clearTimeout: (h) => { const i = queue.findIndex((q) => q.id === h); if (i >= 0) queue.splice(i, 1); },
  };
  const out: FromWorker[] = [];
  const host = new EngineHost((m) => out.push(structuredClone(m)), t);
  host.handle({ type: 'setState', state });
  /** Runs timers until none are left or `until` says stop. */
  const pump = (until: () => boolean = () => false, max = 1e6) => {
    for (let n = 0; n < max && queue.length && !until(); n++) {
      queue.sort((a, b) => a.at - b.at || a.id - b.id);
      const q = queue.shift()!;
      if (q.at > clock) clock = q.at;
      q.fn();
      // The page acknowledges every view at once.
      if (out.length && out[out.length - 1].type === 'view') host.handle({ type: 'ack' });
    }
  };
  return { host, out, pump, views: () => out.filter((m) => m.type === 'view') as Extract<FromWorker, { type: 'view' }>[] };
}

const founders = [
  { templateId: 'moss' as const, count: 20, region: { x0: 0, y0: 8, x1: 27, y1: 17 } },
  { templateId: 'fern' as const, count: 10, region: { x0: 0, y0: 8, x1: 14, y1: 17 } },
  { templateId: 'annualHerb' as const, count: 20, region: { x0: 8, y0: 0, x1: 27, y1: 11 } },
];

describe('engine host (worker logic)', () => {
  it('running to the next year in the host gives the same state as running directly', () => {
    const a = world('host', founders), b = world('host', founders);
    const h = harness(a);
    h.host.handle({ type: 'runTo', target: 'year' });
    h.pump();
    runUntil(b, nextYearStartTick(0));
    expect(a.tick).toBe(365);
    expect(stateHash(a)).toBe(stateHash(b));
    const last = h.views().at(-1)!;
    expect(last.reason).toBe('target');
    expect(last.view.tick).toBe(365);
  });

  it('runs at a set speed, pauses, steps, and applies edits exactly like the main-thread engine', () => {
    const a = world('host2', founders), b = world('host2', founders);
    const h = harness(a);
    h.host.handle({ type: 'run', speed: 60 });
    h.pump(() => a.tick >= 40);
    h.host.handle({ type: 'pause' });
    h.pump();
    const t = a.tick;
    expect(t).toBeGreaterThanOrEqual(40);
    runTicks(b, t);
    const edits = [
      { type: 'editCells' as const, cells: [5, 6, 7], layer: 'pH' as const, mode: 'set' as const, value: 4.5 },
      { type: 'disturb' as const, cells: [200, 201, 202, 228], kind: 'fire' as const },
    ];
    h.host.handle({ type: 'commands', cmds: edits, apply: true });
    for (const e of edits) queueCommand(b, e);
    applyPendingCommands(b);
    h.host.handle({ type: 'commands', cmds: [{ type: 'introduce', templateId: 'conifer', cell: 100, count: 2 }], apply: false });
    queueCommand(b, { type: 'introduce', templateId: 'conifer', cell: 100, count: 2 });
    h.host.flushView();
    h.host.handle({ type: 'step' });
    runTicks(b, 1);
    expect(a.tick).toBe(t + 1);
    expect(stateHash(a)).toBe(stateHash(b));
    expect(h.views().some((v) => v.reason === 'edit')).toBe(true);
  });

  it('answers state, cell and trait queries', () => {
    const s = world('host3', founders);
    runTicks(s, 60);
    const h = harness(s);
    h.host.handle({ type: 'getState', id: 7 });
    const st = h.out.find((m) => m.type === 'state') as Extract<FromWorker, { type: 'state' }>;
    expect(st.id).toBe(7);
    expect(stateHash(st.state)).toBe(stateHash(s));
    const cell = s.individuals.find((i) => i.alive && i.stage !== 'seed')!.cell;
    h.host.handle({ type: 'queryCell', id: 8, cell });
    const c = h.out.find((m) => m.type === 'cell') as Extract<FromWorker, { type: 'cell' }>;
    expect(c.detail.individuals.length).toBe(s.individuals.filter((i) => i.alive && i.cell === cell).length);
    expect(Object.keys(c.detail.perf).length).toBeGreaterThan(0);
    h.host.handle({ type: 'queryTraits', id: 9, q: { lineageId: s.lineages[0].id, names: ['photosynthesis', 'defense'], phase: 'gametophyte', corrNames: ['photosynthesis', 'defense'] } });
    const tr = h.out.find((m) => m.type === 'traits') as Extract<FromWorker, { type: 'traits' }>;
    expect(tr.data.n).toBeGreaterThan(0);
    expect(tr.data.corr.photosynthesis.photosynthesis).toBe(1);
  });

  it('reports an engine error as a message instead of dying silently', () => {
    const s = world('host4', founders);
    const h = harness(s);
    h.host.handle({ type: 'commands', cmds: [{ type: 'introduce', templateId: 'notATemplate' as never, cell: 0, count: 1 }], apply: true });
    expect(h.out.some((m) => m.type === 'error')).toBe(true);
  });
});

describe('views', () => {
  it('a view holds every living individual and cohort in light form and can be posted', () => {
    const s = world('view', founders);
    runTicks(s, 90);
    const v = makeView(s);
    expect(v.individuals.length).toBe(s.individuals.filter((i) => i.alive).length);
    expect(v.cohorts.length).toBe(s.cohorts.length);
    expect(Object.keys(v.individuals[0]).sort()).toEqual(['alive', 'cell', 'id', 'phase', 'ploidy', 'pos', 'reproduction', 'size', 'stage', 'templateId']);
    expect(() => structuredClone(v)).not.toThrow();
    expect(() => structuredClone(cellDetail(s, v.individuals[0].cell))).not.toThrow();
    expect(() => structuredClone(traitSummaryData(s, { lineageId: s.lineages[0].id, names: ['defense'], corrNames: [] }))).not.toThrow();
  });

  it('census records sent incrementally rebuild the full census', () => {
    const s = world('census', founders, (p) => { p.censusLength = 5; });
    const h = harness(s);
    h.host.handle({ type: 'run', speed: 0 });
    h.pump(() => s.tick >= 300);
    h.host.handle({ type: 'pause' });
    h.pump();
    let held = [] as SimState['census'];
    for (const m of h.views()) held = mergeCensus(held, m.view.census, m.censusReplace, m.view.params.censusLength);
    expect(held.map((c) => c.tick)).toEqual(s.census.map((c) => c.tick));
    expect(held.length).toBe(5);
  });

  it('the default world view is much smaller to copy than the full state', () => {
    const s = createSimulation({ seed: 'size' });
    runTicks(s, 120);
    const full = JSON.stringify(s).length;
    const view = JSON.stringify({ ...makeView(s), world: null }).length + JSON.stringify(s.world).length;
    expect(view).toBeLessThan(full / 3);
  }, 120_000);
});

describe('offline cache', () => {
  it('the generated service worker caches every listed file and falls back to the cached page offline', () => {
    const src = swSource('plant-sim-test', ['./', './index.html', './assets/a.js']);
    expect(src).toContain('"./assets/a.js"');
    expect(src).toContain("c.addAll(FILES)");
    expect(src).toContain("caches.match('./index.html'");
    expect(src).toContain("k.startsWith('plant-sim-') && k !== CACHE");
    expect(() => new Function(src)).not.toThrow();
  });
});
