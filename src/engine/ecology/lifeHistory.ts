/**
 * Realized life histories (stage 5).
 *
 * Life-history strategies are measured from what individuals actually do, not assigned to
 * lineages: each individual records the calendar years in which it reproduced sexually, its first
 * reproduction and its clonal offspring; when an individual of its lineage's dominant phase dies,
 * the outcome is added to the lineage's record. A lineage is then "annual", "biennial",
 * "perennial", "semelparous", "iteroparous" or "clonal" to the degree its individuals behave so,
 * and those shares can change under selection (for example on the vernalization and perennation
 * QTLs of the annual herb).
 *
 * The same module counts births, recruits and deaths per lineage between censuses (demography).
 */
import type { Ctx } from '../core/context';
import type { Individual, LifeHistoryStats, LineageRecord, SimState } from '../core/types';
import { DAYS_PER_YEAR } from '../core/clock';

export function emptyLifeHistory(): LifeHistoryStats {
  return {
    reproducerDeaths: 0, semelparous: 0, iteroparous: 0, annual: 0, biennial: 0,
    reproSeasonsSum: 0, ageAtFirstReproSum_d: 0, lifespanSum_d: 0, nonReproducerDeaths: 0, sexualBirths: 0, clonalBirths: 0,
  };
}

function lineage(state: SimState, id: number): LineageRecord | undefined {
  // Lineage lists are short (one per template plus introductions), so a scan is cheap.
  for (const l of state.lineages) if (l.id === id) return l;
  return undefined;
}

function demo(state: SimState, lineageId: number) {
  return (state.demoCounts[lineageId] ??= { births: 0, recruits: 0, deaths: 0, reproducers: 0 });
}

/** A sexual reproductive event of `parent`: spore, pollen or seed release, or bearing a zygote. */
export function noteSexualReproduction(ctx: Ctx, parent: Individual): void {
  const r = parent.reproduction;
  const year = Math.floor(ctx.state.tick / DAYS_PER_YEAR);
  if (r.lastReproYear !== year) { r.seasonsReproduced++; r.lastReproYear = year; demo(ctx.state, parent.lineageId).reproducers++; }
  if (r.firstReproTick < 0) r.firstReproTick = ctx.state.tick;
  r.sexualEvents++;
}

/** Called for every non-founder birth. */
export function noteBirth(ctx: Ctx, ind: Individual, freeLiving: boolean): void {
  const s = ctx.state;
  const d = demo(s, ind.lineageId);
  d.births++;
  if (freeLiving && (ind.originEvent === 'spore' || ind.originEvent === 'clonal')) d.recruits++;
  const lh = lineage(s, ind.lineageId)?.lifeHistory;
  if (!lh) return;
  if (ind.originEvent === 'clonal') lh.clonalBirths++;
  else if (ind.originEvent === 'syngamy' || ind.originEvent === 'selfing') lh.sexualBirths++;
  // Parents: the mother (and father) of a zygote reproduce sexually; the parent of a ramet clonally.
  if (ind.originEvent === 'syngamy' || ind.originEvent === 'selfing') {
    const m = ind.motherId !== null ? ctx.byId.get(ind.motherId) : undefined;
    if (m) noteSexualReproduction(ctx, m);
    const f = ind.fatherId !== null && ind.fatherId !== ind.motherId ? ctx.byId.get(ind.fatherId) : undefined;
    if (f) noteSexualReproduction(ctx, f);
  } else if (ind.originEvent === 'clonal' && ind.motherId !== null) {
    const m = ctx.byId.get(ind.motherId);
    if (m) m.reproduction.clonalOffspring++;
  }
}

/** A seed or dormant propagule became a free-living plant. */
export function noteRecruit(ctx: Ctx, ind: Individual): void {
  demo(ctx.state, ind.lineageId).recruits++;
  ind.reproduction.establishedTick = ctx.state.tick;
}

/** Called at every death; `dominant` is true for free-living individuals of the template's dominant phase. */
export function noteDeath(ctx: Ctx, ind: Individual, freeLiving: boolean, dominant: boolean): void {
  const s = ctx.state;
  if (freeLiving) demo(s, ind.lineageId).deaths++;
  if (!dominant) return;
  const lh = lineage(s, ind.lineageId)?.lifeHistory;
  if (!lh) return;
  const r = ind.reproduction;
  if (r.seasonsReproduced === 0) { lh.nonReproducerDeaths++; return; }
  // Ages count from establishment (germination) for plants that started as seeds, else from birth.
  const start = r.establishedTick >= 0 ? r.establishedTick : ind.bornTick;
  const life = s.tick - start;
  const firstAge = r.firstReproTick - start;
  lh.reproducerDeaths++;
  lh.reproSeasonsSum += r.seasonsReproduced;
  lh.ageAtFirstReproSum_d += firstAge;
  lh.lifespanSum_d += life;
  if (r.seasonsReproduced === 1) lh.semelparous++; else lh.iteroparous++;
  // Annual: established and reproduced in the same calendar year, lived at most a year.
  // Biennial: reproduced once, in the calendar year after establishment.
  const estYear = Math.floor(start / DAYS_PER_YEAR);
  const reproYear = Math.floor(r.firstReproTick / DAYS_PER_YEAR);
  if (r.seasonsReproduced === 1 && reproYear === estYear && life <= DAYS_PER_YEAR) lh.annual++;
  else if (r.seasonsReproduced === 1 && reproYear === estYear + 1) lh.biennial++;
}

/** Readable summary of a lineage's realized life history; null until 5 reproducers have died. */
export interface LifeHistorySummary {
  reproducers: number;
  semelparousShare: number;
  annualShare: number;
  biennialShare: number;
  meanReproSeasons: number;
  meanAgeAtFirstRepro_d: number;
  meanLifespan_d: number;
  /** Share of reproducing deaths among all dominant-phase deaths (most plants die before reproducing). */
  reachReproduction: number;
  clonalShareOfBirths: number;
  label: string;
}

export function summarizeLifeHistory(lh: LifeHistoryStats): LifeHistorySummary | null {
  const n = lh.reproducerDeaths;
  const births = lh.sexualBirths + lh.clonalBirths;
  if (n < 5) return null;
  const sem = lh.semelparous / n, ann = lh.annual / n, bie = lh.biennial / n;
  const clonal = births ? lh.clonalBirths / births : 0;
  const parts: string[] = [];
  parts.push(ann >= 0.5 ? 'mostly annual' : bie >= 0.3 ? 'often biennial' : 'perennial');
  parts.push(sem >= 0.7 ? 'semelparous' : sem <= 0.3 ? 'iteroparous' : 'mixed semel- and iteroparity');
  if (clonal >= 0.2) parts.push(`clonal (${Math.round(clonal * 100)}% of births)`);
  return {
    reproducers: n, semelparousShare: sem, annualShare: ann, biennialShare: bie,
    meanReproSeasons: lh.reproSeasonsSum / n, meanAgeAtFirstRepro_d: lh.ageAtFirstReproSum_d / n, meanLifespan_d: lh.lifespanSum_d / n,
    reachReproduction: n / Math.max(1, n + lh.nonReproducerDeaths), clonalShareOfBirths: clonal, label: parts.join(', '),
  };
}

/** Logistic liability used by the heritable life-history switches (2 x (value - 1.5)). */
export function switchProbability(value: number): number {
  return 1 / (1 + Math.exp(-2 * (value - 1.5)));
}
