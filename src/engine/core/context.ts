/**
 * Per-phase context. Built by the pipeline at the start of every phase so that each phase reads
 * the state as it stood when the phase began (snapshot semantics): births are buffered in
 * `births`, deaths are flagged and swept at the end of the phase.
 */
import type { CalendarView } from './clock';
import { Rng, type StreamName } from './rng';
import type { Id, Individual, PropaguleCohort, SimState, TemplateId } from './types';
import type { LifeCycleTemplate } from '../lifecycles/types';

export interface CellCounts { small: number; large: number; seed: number }

export interface Ctx {
  state: SimState;
  cal: CalendarView;
  templates: Record<TemplateId, LifeCycleTemplate>;
  /** Living individuals per cell at the start of the phase, in id order. */
  byCell: Map<number, Individual[]>;
  byId: Map<Id, Individual>;
  /** Slot occupancy per cell, kept current as births are added within the phase. */
  counts: Map<number, CellCounts>;
  births: Individual[];
  /** Deaths flagged during the current phase (dead individuals are swept when > 0). */
  deaths: number;
  /** Set when an individual changed cell (seed dispersal), so the indexes must be rebuilt. */
  moved: boolean;
  newCohorts: PropaguleCohort[];
  rng(name: StreamName): Rng;
  tp(templateId: TemplateId): Record<string, number>;
}

export function makeRngAccessor(state: SimState): (name: StreamName) => Rng {
  const cache = new Map<string, Rng>();
  return (name: StreamName) => {
    let r = cache.get(name);
    if (!r) {
      const s = state.rng[name];
      if (!s) throw new Error(`unknown RNG stream ${name}`);
      r = new Rng(s);
      cache.set(name, r);
    }
    return r;
  };
}
