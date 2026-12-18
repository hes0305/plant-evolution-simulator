/**
 * Seed-plant reproduction shared by gymnosperms and angiosperms: ovules with retained female
 * gametophytes, pollination (pollen reaching an ovule or stigma), a pollination-to-fertilization
 * interval for pollen-tube growth, and single or double fertilization. Refuses non-seed templates.
 *
 * Modeled [E]: pollen is a reduced male gametophyte (P/2) produced after meiosis; the female
 * gametophyte forms inside the ovule from one surviving megaspore; gymnosperm seeds carry the
 * haploid female gametophyte as nutritive tissue; angiosperm double fertilization gives a zygote
 * (P) and an endosperm (3P/2, i.e. 3x in a diploid).
 * Simplified [A]: one pollen grain wins each ovule; pollen competition, pollen-tube growth rates,
 * self-incompatibility and pollination drops come with Prompt 7.
 */
import type { Ctx } from '../core/context';
import type { Individual, Ovule } from '../core/types';
import { meiosis, mitoticCopy, syngamy, sAlleles } from '../genetics/genome';
import { count, logEvent } from '../core/events';
import { realizeMeioticUnit } from './propagules';
import { recordZygote } from '../speciation/lineages';
import { neighbourhood } from '../environment/world';

function assertSeedPlant(ctx: Ctx, ind: Individual): void {
  if (!ctx.templates[ind.templateId].seedHabit) throw new Error(`${ind.templateId} is not a seed plant: no ovules or pollination`);
}

/** Initiates ovules: meiosis in the megasporangium, one megaspore survives and forms the female gametophyte. */
export function initiateOvules(ctx: Ctx, ind: Individual, n: number): void {
  assertSeedPlant(ctx, ind);
  const p = ctx.state.params;
  for (let i = 0; i < n; i++) {
    const fg = meiosis(ind.genome, ctx.rng('meiosis'), p.mutationRatePerLocus, p.mutationEffectSD);
    ind.reproduction.ovules.push({
      femaleGametophyte: fg, initiatedTick: ctx.state.tick, pollinatedTick: null, pollenGenome: null,
      pollenParentId: null, selfed: false, fertilizedTick: null, embryo: null, nutritivePloidy: null, extraEmbryos: 0,
    });
  }
  count(ctx.state, `ovules:${ind.templateId}`, n);
}

/**
 * Gametophytic self-incompatibility [E: Solanaceae/Rosaceae/Plantaginaceae-type GSI]: the pollen
 * tube is arrested when the pollen's own (haploid) S allele matches either S allele of the pistil.
 * Diploid pollen of a polyploid carrying two different S alleles is accepted (competitive
 * interaction; the usual route by which polyploidy breaks GSI).
 */
export function siRejects(ctx: Ctx, mother: Individual, pollen: NonNullable<Ovule['pollenGenome']>): boolean {
  if (ctx.templates[mother.templateId].selfIncompatibility !== 'gametophytic') return false;
  const p = new Set(sAlleles(pollen));
  if (p.size !== 1) return false;
  const pistil = sAlleles(mother.genome);
  return pistil.includes([...p][0]);
}

/** Pollen lands on an ovule (or stigma). Returns false when self-incompatibility rejects it. */
function pollinate(ctx: Ctx, mother: Individual, ovule: Ovule, pollenGenome: NonNullable<Ovule['pollenGenome']>, fatherId: number): boolean {
  if (siRejects(ctx, mother, pollenGenome)) {
    count(ctx.state, `siRejected:${mother.templateId}`);
    if (fatherId === mother.id) count(ctx.state, `siRejectedSelf:${mother.templateId}`);
    return false;
  }
  ovule.pollinatedTick = ctx.state.tick;
  ovule.pollenGenome = pollenGenome;
  ovule.pollenParentId = fatherId;
  ovule.selfed = fatherId === mother.id;
  count(ctx.state, `pollination:${mother.templateId}`);
  if (ovule.selfed) count(ctx.state, `selfPollination:${mother.templateId}`);
  return true;
}

/**
 * Wind pollination: pollen cohorts that have settled (after the dispersal phase) form the pollen
 * cloud. With `cloudRadius_cells` = 0 only the ovule's own cell counts; with r > 0 the cloud is the
 * mean pollen load over the (2r+1)^2 cells around the ovule [A: stands in for turbulent mixing of
 * airborne pollen]. Daily capture chance per open ovule = 1 - exp(-captureRate x cloud units).
 */
export function windPollination(ctx: Ctx, mother: Individual, captureRate: number, cloudRadius_cells = 0): void {
  assertSeedPlant(ctx, mother);
  const open = mother.reproduction.ovules.filter((o) => o.pollinatedTick === null);
  if (open.length === 0) return;
  const cells = cloudRadius_cells > 0 ? new Set(neighbourhood(ctx.state.world, mother.cell, cloudRadius_cells)) : new Set([mother.cell]);
  const clouds = ctx.state.cohorts.filter((c) => c.kind === 'pollen' && cells.has(c.cell) && c.templateId === mother.templateId && !c.pendingDispersal && c.count >= 1);
  const raw = clouds.reduce((s, c) => s + c.count, 0);
  if (raw <= 0) return;
  const units = raw / cells.size;
  const rng = ctx.rng('gametes');
  const pCap = 1 - Math.exp(-captureRate * units);
  for (const ov of open) {
    if (!rng.chance(pCap)) continue;
    let r = rng.next() * raw;
    let chosen = clouds[clouds.length - 1];
    for (const c of clouds) { r -= c.count; if (r < 0) { chosen = c; break; } }
    pollinate(ctx, mother, ov, realizeMeioticUnit(ctx, chosen), chosen.parentId);
  }
}

/**
 * Animal pollination via the pollinator activity field [A]: visits per day ~ Poisson(activity x
 * visitRate); each visit brings pollen from a random flowering conspecific within `radius` cells,
 * or from the same plant (geitonogamy) with probability `selfVisitShare`.
 */
export function animalPollination(ctx: Ctx, mother: Individual, isPollenDonor: (i: Individual) => boolean, visitRate: number, radius: number, selfVisitShare: number, ovulesPerVisit: number): void {
  assertSeedPlant(ctx, mother);
  const open = mother.reproduction.ovules.filter((o) => o.pollinatedTick === null);
  if (open.length === 0) return;
  const rng = ctx.rng('gametes');
  const visits = rng.poisson(ctx.state.world.layers.pollinators[mother.cell] * visitRate);
  if (visits === 0) return;
  const donors: Individual[] = [];
  for (const c of neighbourhood(ctx.state.world, mother.cell, radius)) {
    for (const m of ctx.byCell.get(c) ?? []) if (m.alive && m.id !== mother.id && m.templateId === mother.templateId && isPollenDonor(m)) donors.push(m);
  }
  const p = ctx.state.params;
  let k = 0;
  for (let v = 0; v < visits && k < open.length; v++) {
    const self = donors.length === 0 || rng.chance(selfVisitShare);
    if (self && !isPollenDonor(mother)) continue;
    const donor = self ? mother : rng.pick(donors);
    for (let j = 0; j < ovulesPerVisit && k < open.length; j++) {
      const pollen = meiosis(donor.genome, ctx.rng('meiosis'), p.mutationRatePerLocus, p.mutationEffectSD);
      if (pollinate(ctx, mother, open[k], pollen, donor.id)) k++;
    }
  }
}

/** Autonomous self-pollination of ovules still open (mixed mating) [A]. */
export function autonomousSelfing(ctx: Ctx, mother: Individual, probability: number): void {
  assertSeedPlant(ctx, mother);
  const p = ctx.state.params;
  const rng = ctx.rng('gametes');
  for (const ov of mother.reproduction.ovules) {
    if (ov.pollinatedTick !== null || !rng.chance(probability)) continue;
    pollinate(ctx, mother, ov, meiosis(mother.genome, ctx.rng('meiosis'), p.mutationRatePerLocus, p.mutationEffectSD), mother.id);
  }
}

/**
 * Fertilization after the pollen tube has had `interval_d` days to grow. Single fertilization
 * (gymnosperms): the egg of the female gametophyte + one sperm -> zygote (P); the female
 * gametophyte becomes the nutritive tissue (P/2). Double fertilization (angiosperms): egg + sperm
 * -> zygote (P); two polar nuclei + second sperm -> endosperm (3P/2).
 */
export function fertilizeOvules(ctx: Ctx, mother: Individual, interval_d: number, secondFertilizationProb = 0): void {
  assertSeedPlant(ctx, mother);
  const tpl = ctx.templates[mother.templateId];
  const rng = ctx.rng('gametes');
  for (const ov of mother.reproduction.ovules) {
    if (ov.pollinatedTick === null || ov.fertilizedTick !== null || !ov.pollenGenome) continue;
    if (ctx.state.tick - ov.pollinatedTick < interval_d) continue;
    const egg = mitoticCopy(ov.femaleGametophyte, rng, 0, 0);
    const sperm = mitoticCopy(ov.pollenGenome, rng, 0, 0);
    ov.embryo = syngamy(egg, sperm);
    ov.fertilizedTick = ctx.state.tick;
    const fgPloidy = ov.femaleGametophyte.sets.length;
    ov.nutritivePloidy = tpl.fertilization === 'double' ? 2 * fgPloidy + sperm.sets.length : fgPloidy;
    count(ctx.state, `syngamy:${mother.templateId}`);
    if (tpl.fertilization === 'double') count(ctx.state, `doubleFertilization:${mother.templateId}`);
    if (tpl.maleGameteDelivery === 'pollenTubeMotileSperm') count(ctx.state, `motileSpermInOvule:${mother.templateId}`);
    // Gnetalean (Ephedra) second fertilization: the second sperm fuses with the ventral canal
    // nucleus, giving a supernumerary diploid zygote; no endosperm forms (Friedman 1990).
    if (tpl.gnetaleanSecondFertilization && rng.chance(secondFertilizationProb)) {
      ov.extraEmbryos++;
      count(ctx.state, `secondFertilization:${mother.templateId}`);
    }
  }
}

/**
 * Seed maturation: each fertilized ovule older than `maturation_d` becomes a dormant seed, a full
 * sporophyte individual in the 'seed' stage, created at the mother's cell and handed to the
 * dispersal phase. Ovules still unpollinated `abortAfter_d` days after initiation are aborted.
 */
export function matureSeeds(
  ctx: Ctx, mother: Individual, maturation_d: number, abortAfter_d: number,
  makeSeed: (ov: Ovule, gen: { generationIndex: number; lineageZygoteTick: number }) => void,
): number {
  assertSeedPlant(ctx, mother);
  let made = 0;
  const keep: Ovule[] = [];
  for (const ov of mother.reproduction.ovules) {
    if (ov.fertilizedTick !== null && ov.embryo && ctx.state.tick - ov.fertilizedTick >= maturation_d) {
      const gen = recordZygote(ctx.state, mother, ov.fertilizedTick);
      makeSeed(ov, gen);
      made++;
    } else if (ov.pollinatedTick === null && ctx.state.tick - ov.initiatedTick >= abortAfter_d) {
      count(ctx.state, `ovuleAborted:${mother.templateId}`);
    } else keep.push(ov);
  }
  mother.reproduction.ovules = keep;
  if (made > 0) {
    mother.reproduction.lastReleaseTick = ctx.state.tick;
    count(ctx.state, `seeds:${mother.templateId}`, made);
    if ((ctx.state.counters[`seeds:${mother.templateId}`] ?? 0) === made) {
      logEvent(ctx.state, { type: 'firstSeeds', templateId: mother.templateId, individualId: mother.id, level: 'notable', message: `${ctx.templates[mother.templateId].label}: first seeds of the run released by #${mother.id}` });
    }
  }
  return made;
}
