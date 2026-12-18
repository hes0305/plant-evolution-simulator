import type { LifeEvent, SimState } from './types';

/** Appends an event to the rolling log and increments its cumulative counter. */
export function logEvent(state: SimState, ev: Omit<LifeEvent, 'tick'>): void {
  state.events.push({ tick: state.tick, ...ev });
  const over = state.events.length - state.params.eventLogLength;
  if (over > 0) state.events.splice(0, over);
}

export function count(state: SimState, key: string, by = 1): void {
  state.counters[key] = (state.counters[key] ?? 0) + by;
}
