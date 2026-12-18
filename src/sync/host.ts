/**
 * The engine side of the worker: owns the full simulation state, runs ticks in time slices,
 * applies commands and answers queries. It is plain TypeScript with the posting function and the
 * clock injected, so the same code runs in the browser worker and in Node tests.
 *
 * Determinism: the host calls the same `step`, `queueCommand` and `applyPendingCommands` as the
 * main-thread engine, in the same order, so a run in the worker reaches the same state hash.
 */
import { step, queueCommand, applyPendingCommands, nextSeasonStartTick, nextYearStartTick, type SimState } from '../engine';
import { makeView, cellDetail, traitSummaryData } from './view';
import type { FromWorker, ToWorker, ViewReason } from './protocol';

export interface HostTimers {
  now(): number;
  setTimeout(fn: () => void, ms: number): unknown;
  clearTimeout(handle: unknown): void;
}

/** Milliseconds of simulation per slice before the worker checks its messages again. */
const SLICE_MS = 40;

export class EngineHost {
  state: SimState | null = null;
  private running = false;
  private speed = 15;
  private target: number | null = null;
  private acc = 0;
  private last = 0;
  private timer: unknown = null;
  private lastView = -1e9;
  private awaitingAck = false;
  private viewCost = 10;
  private censusSent = -1;
  private msPerTick = 0;
  private pendingView: ViewReason | null = null;
  private viewTimer: unknown = null;

  constructor(private post: (m: FromWorker) => void, private t: HostTimers) {}

  handle(m: ToWorker): void {
    try {
      this.dispatch(m);
    } catch (e) {
      this.post({ type: 'error', message: e instanceof Error ? `${e.message}\n${e.stack ?? ''}` : String(e) });
    }
  }

  private dispatch(m: ToWorker): void {
    switch (m.type) {
      case 'setState':
        this.state = m.state;
        this.running = false; this.target = null; this.acc = 0; this.censusSent = -1;
        this.postView('init');
        return;
      case 'run':
        this.running = true; this.speed = m.speed; this.last = this.t.now(); this.acc = 0;
        this.schedule(0);
        return;
      case 'pause':
        this.running = false; this.target = null;
        this.postView('paused');
        return;
      case 'speed':
        this.speed = m.speed;
        return;
      case 'step':
        if (!this.state) return;
        this.running = false; this.target = null;
        step(this.state);
        this.postView('step');
        return;
      case 'runTo':
        if (!this.state) return;
        this.target = typeof m.target === 'number' ? Math.max(this.state.tick, m.target) : m.target === 'season' ? nextSeasonStartTick(this.state.tick) : nextYearStartTick(this.state.tick);
        this.last = this.t.now();
        this.schedule(0);
        return;
      case 'commands':
        if (!this.state) return;
        for (const c of m.cmds) queueCommand(this.state, c);
        if (m.apply) applyPendingCommands(this.state);
        this.requestView('edit');
        return;
      case 'getState':
        if (this.state) this.post({ type: 'state', id: m.id, state: this.state });
        return;
      case 'queryCell':
        if (this.state) this.post({ type: 'cell', id: m.id, detail: cellDetail(this.state, m.cell) });
        return;
      case 'queryTraits':
        if (this.state) this.post({ type: 'traits', id: m.id, data: traitSummaryData(this.state, m.q) });
        return;
      case 'ack':
        this.awaitingAck = false;
        return;
    }
  }

  /** Coalesces views requested by bursts of edits (painting) into one about every 40 ms. */
  private requestView(reason: ViewReason): void {
    this.pendingView = reason;
    if (this.viewTimer !== null) return;
    this.viewTimer = this.t.setTimeout(() => {
      this.viewTimer = null;
      if (this.pendingView) { const r = this.pendingView; this.pendingView = null; this.postView(r); }
    }, 40);
  }

  /** Sends the view now (used by tests to flush coalesced views). */
  flushView(): void {
    if (this.viewTimer !== null) { this.t.clearTimeout(this.viewTimer); this.viewTimer = null; }
    if (this.pendingView) { const r = this.pendingView; this.pendingView = null; this.postView(r); }
  }

  private postView(reason: ViewReason): void {
    if (!this.state) return;
    const t0 = this.t.now();
    const replace = this.censusSent < 0;
    const view = makeView(this.state, this.censusSent);
    const c = this.state.census;
    this.censusSent = c.length ? c[c.length - 1].tick : 0;
    this.post({ type: 'view', view, censusReplace: replace, reason, msPerTick: this.msPerTick });
    this.viewCost = 0.8 * this.viewCost + 0.2 * (this.t.now() - t0);
    this.lastView = this.t.now();
    this.awaitingAck = true;
  }

  private schedule(ms: number): void {
    if (this.timer !== null) return;
    this.timer = this.t.setTimeout(() => { this.timer = null; this.loop(); }, ms);
  }

  private loop(): void {
    const s = this.state;
    if (!s || (!this.running && this.target === null)) return;
    const t0 = this.t.now();
    const dt = Math.min(0.25, (t0 - this.last) / 1000);
    this.last = t0;
    let ran = 0;
    if (this.target !== null) {
      while (s.tick < this.target && this.t.now() - t0 < SLICE_MS) { step(s); ran++; }
      if (s.tick >= this.target) {
        this.target = null;
        if (ran) this.msPerTick = (this.t.now() - t0) / ran;
        this.postView('target');
        if (!this.running) return;
        ran = 0;
      }
    } else if (this.speed === 0) {
      while (this.t.now() - t0 < SLICE_MS) { step(s); ran++; }
    } else {
      this.acc += dt * this.speed;
      while (this.acc >= 1 && this.t.now() - t0 < SLICE_MS) { step(s); this.acc -= 1; ran++; }
      if (this.acc > 3) this.acc = 3; // no backlog when the engine cannot keep up
    }
    if (ran) {
      this.msPerTick = (this.t.now() - t0) / ran;
      // Views at most every 150 ms, slower when building them is costly, and only after the page has taken the last one.
      const interval = Math.max(150, 4 * this.viewCost);
      if (!this.awaitingAck && this.t.now() - this.lastView >= interval) this.postView('tick');
    }
    const wait = this.target === null && this.speed > 0 ? Math.min(100, Math.max(0, ((1 - this.acc) / this.speed) * 1000)) : 0;
    this.schedule(wait);
  }
}
