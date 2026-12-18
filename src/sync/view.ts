/**
 * What the user interface sees of a simulation (stage 4.1: engine in a Web Worker).
 *
 * The full state (about 50 kB per individual once genomes, regulatory state and history are
 * counted) is too large to copy from the worker several times a second, so the worker sends a
 * view: everything in the state except the individuals and propagule cohorts, which are reduced to
 * the few fields the map and the summary panels draw. Details of one cell (every field of its
 * individuals, its propagule bank and each individual's performance factors) and the full state
 * (for saving) are fetched on request. On the main thread the full state is itself a valid view,
 * so the fallback engine needs no copying at all.
 */
import { createContext, performanceBreakdown, traitSummary, type SimState, type Individual, type PropaguleCohort, type CensusRecord } from '../engine';

/** Fields of an individual that the map and the summary panels use. */
export interface LiteIndividual {
  id: number;
  alive: boolean;
  templateId: Individual['templateId'];
  stage: string;
  phase: Individual['phase'];
  ploidy: number;
  cell: number;
  pos: [number, number];
  size: { height_m: number };
  reproduction: { gametangiaMature: boolean };
}

export interface LiteCohort {
  templateId: PropaguleCohort['templateId'];
  kind: PropaguleCohort['kind'];
  count: number;
  cell: number;
}

/** The state as the UI sees it. A full SimState is assignable to it. */
export type SimView = Omit<SimState, 'individuals' | 'cohorts' | 'rng' | 'commandQueue' | 'commandLog'> & {
  individuals: LiteIndividual[];
  cohorts: LiteCohort[];
};

export interface CellDetail {
  cell: number;
  tick: number;
  individuals: Individual[];
  cohorts: PropaguleCohort[];
  /** Performance factors (0 to 1) of each free-living individual today, by id. */
  perf: Record<number, Record<string, number>>;
}

const liteInd = (i: Individual): LiteIndividual => ({
  id: i.id, alive: i.alive, templateId: i.templateId, stage: i.stage, phase: i.phase, ploidy: i.ploidy, cell: i.cell,
  pos: i.pos, size: { height_m: i.size.height_m }, reproduction: { gametangiaMature: i.reproduction.gametangiaMature },
});

/**
 * Builds a view for posting. Census records are sent incrementally: only records after
 * `censusAfterTick` (all of them when it is -1); the receiver appends them.
 */
export function makeView(s: SimState, censusAfterTick = -1): SimView {
  const census: CensusRecord[] = censusAfterTick < 0 ? s.census : s.census.filter((c) => c.tick > censusAfterTick);
  return {
    schemaVersion: s.schemaVersion, simVersion: s.simVersion, seed: s.seed, scenario: s.scenario, params: s.params,
    templateParams: s.templateParams, tick: s.tick, nextId: s.nextId, world: s.world, weather: s.weather,
    individuals: s.individuals.filter((i) => i.alive).map(liteInd),
    cohorts: s.cohorts.map((c) => ({ templateId: c.templateId, kind: c.kind, count: c.count, cell: c.cell })),
    lineages: s.lineages, events: s.events, counters: s.counters, census, climateLog: s.climateLog,
    animals: s.animals, ledger: s.ledger, occupancy: s.occupancy, demoCounts: s.demoCounts, baseline: s.baseline,
  };
}

/** Appends incrementally sent census records to the ones already held, keeping the rolling length. */
export function mergeCensus(held: CensusRecord[], incoming: CensusRecord[], replace: boolean, maxLength: number): CensusRecord[] {
  if (replace) return incoming;
  if (!incoming.length) return held;
  const last = held.length ? held[held.length - 1].tick : -1;
  const merged = held.concat(incoming.filter((c) => c.tick > last));
  return merged.length > maxLength ? merged.slice(merged.length - maxLength) : merged;
}

/** Everything about one cell, from the full state. */
export function cellDetail(s: SimState, cell: number): CellDetail {
  const individuals = s.individuals.filter((i) => i.alive && i.cell === cell);
  const cohorts = s.cohorts.filter((c) => c.cell === cell);
  const perf: CellDetail['perf'] = {};
  if (individuals.length) {
    const ctx = createContext(s);
    for (const ind of individuals) {
      const p = performanceBreakdown(ctx, ind);
      if (p) perf[ind.id] = p as unknown as Record<string, number>;
    }
  }
  return { cell, tick: s.tick, individuals, cohorts, perf };
}

/** Heritable trait means, spread and correlations of one lineage's living individuals of one phase. */
export interface TraitSummaryData {
  n: number;
  mean: Record<string, number>;
  sd: Record<string, number>;
  /** Pearson correlation for each pair of `corrNames`, null when undefined (n < 3 or no variance). */
  corr: Record<string, Record<string, number | null>>;
}

export interface TraitQuery { lineageId: number; names: string[]; phase?: 'gametophyte' | 'sporophyte'; corrNames: string[] }

export function traitSummaryData(s: SimState, q: TraitQuery): TraitSummaryData {
  const t = traitSummary(s, q.lineageId, q.names, q.phase);
  const corr: TraitSummaryData['corr'] = {};
  for (const a of q.corrNames) { corr[a] = {}; for (const c of q.corrNames) corr[a][c] = a === c ? 1 : t.corr(a, c); }
  return { n: t.n, mean: t.mean, sd: t.sd, corr };
}
