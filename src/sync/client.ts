/**
 * Engine clients for the page. `WorkerClient` runs the engine in a Web Worker (the default);
 * `MainThreadClient` runs it on the page's own thread, as in stages 1 to 4, and is the fallback when
 * a worker cannot start (some hosts block workers) or when the player chooses it.
 *
 * Both expose the same operations; the page only ever reads `view` and asks for details.
 */
import { step, queueCommand, applyPendingCommands, nextSeasonStartTick, nextYearStartTick, type CommandInput, type SimState } from '../engine';
import { cellDetail, mergeCensus, traitSummaryData, type CellDetail, type SimView, type TraitQuery, type TraitSummaryData } from './view';
import type { FromWorker, RunTarget, ToWorker, ViewReason } from './protocol';

export type EngineKind = 'worker' | 'main';

export interface EngineClient {
  readonly kind: EngineKind;
  view: SimView;
  msPerTick: number;
  /** Called whenever a new view is available. */
  onView: ((reason: ViewReason) => void) | null;
  run(speed: number): void;
  pause(): void;
  setSpeed(speed: number): void;
  step(): void;
  runTo(target: RunTarget): void;
  commands(cmds: CommandInput[], apply: boolean): void;
  setState(state: SimState): void;
  getState(): Promise<SimState>;
  queryCell(cell: number): Promise<CellDetail>;
  queryTraits(q: TraitQuery): Promise<TraitSummaryData>;
  dispose(): void;
}

const FRAME_BUDGET_MS = 28;

/** The engine on the page's main thread, driven by animation frames inside a time budget. */
export class MainThreadClient implements EngineClient {
  readonly kind = 'main' as const;
  view: SimView;
  msPerTick = 0;
  onView: EngineClient['onView'] = null;
  private running = false;
  private speed = 15;
  private target: number | null = null;
  private raf = 0;
  private last = 0;
  private acc = 0;
  private lastUi = 0;

  constructor(private state: SimState) {
    this.view = state;
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.loop);
  }

  private loop = (now: number) => {
    this.raf = requestAnimationFrame(this.loop);
    const dt = Math.min(0.25, (now - this.last) / 1000);
    this.last = now;
    if (!this.running && this.target === null) { this.acc = 0; return; }
    const s = this.state;
    const start = performance.now();
    let ran = 0;
    let reached = false;
    if (this.target !== null) {
      while (s.tick < this.target && performance.now() - start < FRAME_BUDGET_MS) { step(s); ran++; }
      if (s.tick >= this.target) { this.target = null; reached = true; }
    } else if (this.speed === 0) {
      while (performance.now() - start < FRAME_BUDGET_MS) { step(s); ran++; }
    } else {
      this.acc += dt * this.speed;
      while (this.acc >= 1 && performance.now() - start < FRAME_BUDGET_MS) { step(s); this.acc -= 1; ran++; }
      if (this.acc > 3) this.acc = 3;
    }
    if (ran > 0) this.msPerTick = (performance.now() - start) / ran;
    if (reached) { this.lastUi = now; this.emit('target'); }
    else if (ran > 0 && now - this.lastUi > 100) { this.lastUi = now; this.emit('tick'); }
  };

  private emit(r: ViewReason) { this.view = this.state; this.onView?.(r); }
  run(speed: number) { this.running = true; this.speed = speed; }
  pause() { this.running = false; this.target = null; this.emit('paused'); }
  setSpeed(speed: number) { this.speed = speed; }
  step() { this.running = false; this.target = null; step(this.state); this.emit('step'); }
  runTo(target: RunTarget) { this.target = typeof target === 'number' ? Math.max(this.state.tick, target) : target === 'season' ? nextSeasonStartTick(this.state.tick) : nextYearStartTick(this.state.tick); }
  commands(cmds: CommandInput[], apply: boolean) {
    for (const c of cmds) queueCommand(this.state, c);
    if (apply) applyPendingCommands(this.state);
    this.emit('edit');
  }
  setState(state: SimState) { this.state = state; this.running = false; this.target = null; this.emit('init'); }
  getState() { return Promise.resolve(this.state); }
  queryCell(cell: number) { return Promise.resolve(cellDetail(this.state, cell)); }
  queryTraits(q: TraitQuery) { return Promise.resolve(traitSummaryData(this.state, q)); }
  dispose() { cancelAnimationFrame(this.raf); }
}

/** The engine in a Web Worker. The page keeps the latest view and fetches details on request. */
export class WorkerClient implements EngineClient {
  readonly kind = 'worker' as const;
  view: SimView;
  msPerTick = 0;
  onView: EngineClient['onView'] = null;
  private nextId = 1;
  private waiting = new Map<number, (v: unknown) => void>();
  private failed: ((e: Error) => void) | null = null;

  private constructor(private worker: Worker, initial: SimView) {
    this.view = initial;
    worker.onmessage = (e: MessageEvent<FromWorker>) => this.receive(e.data);
  }

  /**
   * Starts a worker and hands it the state. Resolves once the worker has answered with its first
   * view; rejects if the worker cannot be created, reports an error, or stays silent for `timeoutMs`.
   */
  static start(makeWorker: () => Worker, state: SimState, timeoutMs = 5000): Promise<WorkerClient> {
    return new Promise((resolve, reject) => {
      let worker: Worker;
      try { worker = makeWorker(); } catch (e) { reject(e instanceof Error ? e : new Error(String(e))); return; }
      const client = new WorkerClient(worker, state);
      let done = false;
      const fail = (e: Error) => { if (done) return; done = true; clearTimeout(timer); worker.terminate(); reject(e); };
      const timer = setTimeout(() => fail(new Error(`the worker did not answer within ${timeoutMs / 1000} s`)), timeoutMs);
      worker.onerror = (e) => { e.preventDefault?.(); fail(new Error(e.message || 'the worker failed to load')); };
      client.failed = fail;
      client.onView = () => {
        if (done) return;
        done = true; clearTimeout(timer); client.onView = null; client.failed = null;
        worker.onerror = (e) => { console.error('Engine worker error', e.message); };
        resolve(client);
      };
      client.send({ type: 'setState', state });
    });
  }

  private send(m: ToWorker) { this.worker.postMessage(m); }

  private receive(m: FromWorker) {
    switch (m.type) {
      case 'ready': return;
      case 'view': {
        const census = mergeCensus(this.view.census, m.view.census, m.censusReplace, m.view.params.censusLength);
        this.view = { ...m.view, census };
        this.msPerTick = m.msPerTick;
        this.send({ type: 'ack' });
        this.onView?.(m.reason);
        return;
      }
      case 'state': case 'cell': case 'traits': {
        const r = this.waiting.get(m.id);
        this.waiting.delete(m.id);
        r?.(m.type === 'state' ? m.state : m.type === 'cell' ? m.detail : m.data);
        return;
      }
      case 'error':
        console.error('Engine worker:', m.message);
        this.failed?.(new Error(m.message));
        return;
    }
  }

  private request<T>(make: (id: number) => ToWorker): Promise<T> {
    const id = this.nextId++;
    return new Promise<T>((resolve) => { this.waiting.set(id, resolve as (v: unknown) => void); this.send(make(id)); });
  }

  run(speed: number) { this.send({ type: 'run', speed }); }
  pause() { this.send({ type: 'pause' }); }
  setSpeed(speed: number) { this.send({ type: 'speed', speed }); }
  step() { this.send({ type: 'step' }); }
  runTo(target: RunTarget) { this.send({ type: 'runTo', target }); }
  commands(cmds: CommandInput[], apply: boolean) { this.send({ type: 'commands', cmds, apply }); }
  setState(state: SimState) { this.send({ type: 'setState', state }); }
  getState() { return this.request<SimState>((id) => ({ type: 'getState', id })); }
  queryCell(cell: number) { return this.request<CellDetail>((id) => ({ type: 'queryCell', id, cell })); }
  queryTraits(q: TraitQuery) { return this.request<TraitSummaryData>((id) => ({ type: 'queryTraits', id, q })); }
  dispose() { this.worker.terminate(); }
}

