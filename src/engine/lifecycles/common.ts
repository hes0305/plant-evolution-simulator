/** Small helpers shared by life-cycle templates. */
import type { Ctx } from '../core/context';
import type { Individual, PropaguleCohort } from '../core/types';
import type { StagePhysiology } from './types';
import { realizeMeioticUnit, takeUnits } from '../reproduction/propagules';
import { mitoticCopy, randomGenome } from '../genetics/genome';
import { createIndividual, freeSlots, type NewIndividual } from '../organisms/individual';
import { soilMoistureFraction } from '../environment/world';
import { SUBSTRATE } from '../core/types';
import { mod } from '../ecology/development';

export function phys(p: Partial<StagePhysiology>): StagePhysiology {
  return {
    maxGain_gC_m2_d: 0, sla_m2_gC: 0, maxBiomass_gC: 0, resp_d: 0.01, hMax_m: 0, tBase_C: 3, tOpt_C: 20,
    wilt: 0.15, desiccationTolerance_d: 30, frostKill_C: -30, baseHazard_d: 0.0005, maxAge_d: 3650, ...p,
  };
}

/** Day-of-year with the individual's heritable timing shift (activityTiming: 5 d per trait unit, later if positive). */
export function shiftedDay(ctx: Ctx, ind: Individual): number {
  return ctx.cal.dayOfYear - Math.round(5 * (ind.traits.activityTiming ?? 0));
}

/** Propagule output multiplier: reproduction module (0.5 + value) x reproductive-organ number. */
export function reproMultiplier(ind: Individual): number {
  return Math.max(0.2, (0.5 + mod(ind, 'reproduction')) * Math.exp(0.1 * (ind.traits.reproductiveOrgans ?? 0)));
}

/** Multiplier on maturation thresholds (age, active days, size): maturation module, 1.5 - value (0.5..1.5). */
export function maturity(ind: Individual): number {
  return 1.5 - mod(ind, 'maturation');
}

/** Chilling a seed needs before it can germinate: dormancy module, x (0.5 + value). */
export function chillNeed(ind: Individual, base_d: number): number {
  return base_d * (0.5 + mod(ind, 'dormancy'));
}

/** Germination draw once the template's cues pass: daily chance min(1, 2 x germination module). */
export function germinates(ctx: Ctx, ind: Individual): boolean {
  return ctx.rng('development').chance(Math.min(1, 2 * mod(ind, 'germination')));
}

/** Clonal growth rate: clonal module, x 2 x value. */
export function clonalRate(ind: Individual, base: number): number {
  return base * 2 * mod(ind, 'clonal');
}

/** Dispersal-kernel multiplier from the dispersal trait of the parent. */
export function dispersalFactor(ind: Individual): number {
  return Math.exp(0.2 * (ind.traits.dispersal ?? 0));
}

/** Seed reserve provided by the mother: base x exp(0.2 x propaguleSize). */
export function seedReserve(ind: Individual, base_gC: number): number {
  return (Math.round(base_gC * Math.exp(0.2 * (ind.traits.propaguleSize ?? 0)) * 1e6) / 1e6 || 0);
}

export function moisture(ctx: Ctx, cell: number): number {
  return soilMoistureFraction(ctx.state.world, cell);
}

/** Mean temperature today in a cell (station weather plus the cell's microclimate offset), degC. */
export function cellTemp(ctx: Ctx, cell: number): number {
  return ctx.state.weather.tmean_C + ctx.state.world.layers.tempOffset_C[cell];
}

export function isSoil(ctx: Ctx, cell: number): boolean {
  return ctx.state.world.layers.substrate[cell] === SUBSTRATE.soil;
}

/** Germinates up to `max` units from a meiotic cohort into new gametophyte individuals. */
export function germinateGametophytes(
  ctx: Ctx, cohort: PropaguleCohort, expected: number, max: number,
  make: (genome: ReturnType<typeof realizeMeioticUnit>) => Omit<NewIndividual, 'genome' | 'cell' | 'lineageId' | 'templateId' | 'motherId' | 'fatherId' | 'originEvent' | 'generationIndex' | 'lineageZygoteTick' | 'via'>,
): Individual[] {
  const rng = ctx.rng('establishment');
  const k = Math.min(rng.poisson(expected), max, freeSlots(ctx, cohort.cell, 'small'), Math.floor(cohort.count));
  const out: Individual[] = [];
  for (let i = 0; i < k; i++) {
    takeUnits(cohort, 1);
    const genome = realizeMeioticUnit(ctx, cohort);
    out.push(createIndividual(ctx, {
      ...make(genome),
      genome,
      cell: cohort.cell,
      lineageId: cohort.lineageId,
      templateId: cohort.templateId,
      motherId: cohort.parentId,
      fatherId: null,
      originEvent: 'spore',
      via: 'germinate',
      generationIndex: cohort.parentGenerationIndex,
      lineageZygoteTick: cohort.parentZygoteTick,
    }));
  }
  return out;
}

/** Picks a random cell for a founder inside the scenario region, or null. */
export function cellsOfMembers(ctx: Ctx, cell: number): Individual[] {
  return (ctx.byCell.get(cell) ?? []).filter((m) => m.alive);
}

/** Establishes up to `max` clonal propagules (gemmae) as new gametophytes with the parent's genome. */
export function establishClonal(
  ctx: Ctx, cohort: PropaguleCohort, expected: number, max: number, stage: string,
  extra: (genome: PropaguleCohort['parentGenome']) => Partial<NewIndividual>,
): Individual[] {
  const rng = ctx.rng('establishment');
  const k = Math.min(rng.poisson(expected), max, freeSlots(ctx, cohort.cell, 'small'), Math.floor(cohort.count));
  const out: Individual[] = [];
  const p = ctx.state.params;
  for (let i = 0; i < k; i++) {
    takeUnits(cohort, 1);
    const genome = mitoticCopy(cohort.parentGenome, ctx.rng('clonal'), p.mutationRatePerLocus / 100, p.mutationEffectSD);
    out.push(createIndividual(ctx, {
      stage, carbon_gC: 0.002, biomass_gC: 0.01, ...extra(genome),
      genome, cell: cohort.cell, lineageId: cohort.lineageId, templateId: cohort.templateId, genetId: cohort.parentGenetId,
      motherId: cohort.parentId, fatherId: null, originEvent: 'clonal', via: 'clonal',
      generationIndex: cohort.parentGenerationIndex, lineageZygoteTick: cohort.parentZygoteTick,
    }));
  }
  return out;
}

/** Number of living individuals of a template and phase in a cell. */
export function countInCell(ctx: Ctx, cell: number, templateId: string, phase?: 'gametophyte' | 'sporophyte'): number {
  let n = 0;
  for (const m of ctx.byCell.get(cell) ?? []) if (m.alive && m.templateId === templateId && (!phase || m.phase === phase)) n++;
  return n;
}

/** Founder genome of the right ploidy for a stage of a lineage. */
export function founderGenome(ctx: Ctx, lineage: { sporophytePloidy: number }, phase: 'gametophyte' | 'sporophyte', sexAlleles?: number[]) {
  const P = phase === 'sporophyte' ? lineage.sporophytePloidy : lineage.sporophytePloidy / 2;
  return randomGenome(ctx.rng('founders'), P, sexAlleles);
}
