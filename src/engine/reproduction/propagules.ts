/**
 * Propagule cohorts: release (after meiosis in sporangia or microsporangia) and lazy realization of
 * genotypes at establishment. A cohort stores the parent sporophyte's genome; each unit that
 * establishes or fertilizes gets its own meiotic product at that moment, drawn from the 'meiosis'
 * stream, so the bank does not hold millions of genotypes.
 */
import type { Ctx } from '../core/context';
import type { CohortKind, Genome, Individual, PropaguleCohort } from '../core/types';
import { cloneGenome, meiosis } from '../genetics/genome';
import { count } from '../core/events';

export function releaseCohort(
  ctx: Ctx, parent: Individual, kind: CohortKind, units: number, kernelMean_m: number, windBiased: boolean,
): PropaguleCohort | null {
  const n = Math.floor(units);
  if (n < 1) return null;
  if (parent.phase !== 'sporophyte' && kind !== 'gemma') throw new Error(`${kind} must be released by a sporophyte (meiosis), not a ${parent.phase}`);
  if (kind === 'gemma' && parent.phase !== 'gametophyte') throw new Error('gemmae are made by gametophytes');
  const cohort: PropaguleCohort = {
    id: ctx.state.nextId++,
    kind,
    templateId: parent.templateId,
    lineageId: parent.lineageId,
    parentId: parent.id,
    parentGenome: cloneGenome(parent.genome),
    parentGenetId: parent.genetId,
    parentGenerationIndex: parent.generationIndex,
    parentZygoteTick: parent.lineageZygoteTick,
    ploidy: kind === 'gemma' ? parent.ploidy : parent.ploidy / 2,
    count: n,
    releasedTick: ctx.state.tick,
    cell: parent.cell,
    pendingDispersal: true,
    kernelMean_m,
    windBiased,
  };
  ctx.newCohorts.push(cohort);
  count(ctx.state, `released:${parent.templateId}:${kind}`, n);
  return cohort;
}

/** Realizes the genotype of one unit of a meiotic cohort (spore, micro/megaspore, pollen). */
export function realizeMeioticUnit(ctx: Ctx, cohort: PropaguleCohort): Genome {
  const p = ctx.state.params;
  return meiosis(cohort.parentGenome, ctx.rng('meiosis'), p.mutationRatePerLocus, p.mutationEffectSD);
}

/** Removes up to k units from a cohort and returns how many were taken. */
export function takeUnits(cohort: PropaguleCohort, k: number): number {
  const t = Math.min(Math.floor(cohort.count), Math.max(0, Math.floor(k)));
  cohort.count -= t;
  return t;
}
