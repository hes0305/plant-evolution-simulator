/**
 * Perennial seed plants (gymnosperms and iteroparous angiosperms), built from one factory because
 * the seed habit is shared; the lineage-specific parts are options, not a common sequence:
 *
 *  - sexual system: monoecious (both cone or flower types on one plant), dioecious (separate male and
 *    female plants, XY sex determination), or hermaphrodite flowers;
 *  - pollination vector: wind (pollen cohorts dispersed through the world) or animals (the
 *    pollinator activity field; beetles for cycads, insects for herbs);
 *  - male gamete delivery: siphonogamy (non-motile sperm carried by the pollen tube; conifers,
 *    gnetophytes, angiosperms) or a haustorial pollen tube that releases motile, multiflagellate
 *    sperm inside the ovule (cycads, Ginkgo), which needs no external water;
 *  - fertilization: single (gymnosperms), gnetalean (Ephedra: the second sperm fuses with the
 *    ventral canal nucleus, giving a supernumerary zygote), or double (angiosperms: endosperm);
 *  - self-incompatibility (gametophytic S-locus) for angiosperm templates that declare it.
 *
 * Shared [E]: dominant sporophyte (P); heterospory; microspores give pollen (reduced male
 * gametophytes, P/2); one megaspore per ovule gives the retained female gametophyte (P/2);
 * fertilized ovules mature into seeds with a dormant embryo (P).
 * Simplified [A]: one reproductive episode per year; ovule number scales with plant biomass;
 * seed-cone and flower anatomy is reduced to ovule records; juvenile periods are shortened.
 */
import type { Clade, Individual, TemplateId } from '../core/types';
import type { Glyph, LifeCycleTemplate, StageDef, StagePhysiology, TransitionDef } from './types';
import { shiftedDay, reproMultiplier, moisture, isSoil, founderGenome, maturity, chillNeed, germinates, seedReserve, dispersalFactor, cellTemp, clonalRate } from './common';
import { mitoticCopy } from '../genetics/genome';
import { ledgerNow, mapArea } from '../ecology/ledger';
import { neighbourhood } from '../environment/world';
import { createIndividual, daysInStage, setStage, freeSlots, ageDays } from '../organisms/individual';
import { yCount } from '../genetics/genome';
import { releaseCohort } from '../reproduction/propagules';
import { initiateOvules, windPollination, animalPollination, fertilizeOvules, matureSeeds } from '../reproduction/seedPlants';
import { count } from '../core/events';

export type SeedSexSystem = 'monoecious' | 'dioecious' | 'hermaphrodite';

export interface SeedPlantOptions {
  id: TemplateId;
  clade: Extract<Clade, 'gymnosperm' | 'angiosperm'>;
  label: string;
  modeledOn: string;
  color: string;
  sexSystem: SeedSexSystem;
  sexSystemLabel: string;
  vector: 'wind' | 'animal';
  delivery: 'pollenTubeSiphonogamy' | 'pollenTubeMotileSperm';
  fertilization: 'single' | 'double';
  gnetalean?: boolean;
  selfIncompatibility?: 'gametophytic';
  nutritive: 'femaleGametophyte' | 'endosperm';
  /** Plain-language name of the reproductive structures ("pollen and seed cones", "flowers"). */
  organs: string;
  seedDescription: string;
  juvenileLabel: string;
  adultLabel: string;
  adultDescription: string;
  adultGlyph?: Glyph;
  physiology: { seed: StagePhysiology; seedling: StagePhysiology; juvenile: StagePhysiology; adult: StagePhysiology };
  founderBiomass_gC: number;
  /** Clonal spread by runners (stolons) or rhizomes: plain-language name; rates in params (runnerRate_d etc.). */
  clonalOrgan?: string;
  params: Record<string, number>;
  notes: string[];
}

/** Defaults every perennial seed plant reads; a template overrides any of them. Units in names. */
export const SEED_PLANT_DEFAULTS: Record<string, number> = {
  juvenilePeriod_d: 1460,
  reproductiveMinBiomass_gC: 40,
  /** Day of year (after the phenology shift) on which cones or flowers open. */
  coneDay: 15,
  /** Days an ovule stays receptive after initiation; unpollinated ovules abort afterwards. */
  pollinationWindow_d: 30,
  maxOvulesPerYear: 24,
  ovuleCost_gC: 0.05,
  biomassPerOvule_gC: 40,
  pollenUnitsPerYear: 200000,
  pollenKernelMean_m: 20,
  pollenCaptureRate: 1e-4,
  /** Radius (cells) over which the airborne pollen cloud is averaged; 0 = own cell only. */
  pollenCloudRadius_cells: 0,
  pollinatorVisitRate_d: 2,
  pollinatorRadius_cells: 4,
  geitonogamyShare: 0.2,
  ovulesPerVisit: 2,
  pollinationToFertilization_d: 30,
  seedMaturation_d: 100,
  seedKernelMean_m: 12,
  seedWindBiased: 1,
  seedReserve_gC: 0.05,
  chillDaysRequired: 30,
  germinationLastDay: 80,
  germinationMinMoisture: 0.3,
  seedlingAge_d: 365,
  /** Ephedra-type second fertilization: chance that the second sperm fuses with the ventral canal nucleus. */
  secondFertilizationProb: 0,
  /** Clonal spread (stage 5): daily chance an adult above the minimum biomass roots a runner ramet in a free neighbouring cell (x clonal module). 0 = none. */
  runnerRate_d: 0,
  runnerMinBiomass_gC: 6,
  runnerCost_gC: 1.5,
  /** Days of the year in which runners grow (after flowering). */
  runnerFirstDay: 150,
  runnerLastDay: 270,
};

/** Dioecious seed plants: XY sex determination at the sexUV locus [A: the mechanism varies by lineage]. */
export function seedPlantSex(sys: SeedSexSystem, g: Individual['genome']): Individual['reproduction']['sex'] {
  if (sys !== 'dioecious') return 'bisexual';
  return yCount(g) > 0 ? 'male' : 'female';
}

export function seedPlantTemplate(o: SeedPlantOptions): LifeCycleTemplate {
  const P = { ...SEED_PLANT_DEFAULTS, ...o.params };
  const makesOvules = (i: Individual) => i.reproduction.sex !== 'male';
  const makesPollen = (i: Individual) => i.reproduction.sex !== 'female';
  const nutritiveLabel = o.nutritive === 'endosperm' ? 'endosperm (3P/2)' : 'haploid female-gametophyte tissue (P/2)';

  const stages: StageDef[] = [
    { id: 'seed', label: 'Seed (dormant embryo)', phase: 'sporophyte', ploidy: 'P', lifestyle: 'seed', photosynthetic: false, poikilohydric: false, slot: 'seed', glyph: 'dot',
      description: `${o.seedDescription} Embryo (P) with ${nutritiveLabel}.`, physiology: o.physiology.seed },
    { id: 'seedling', label: 'Seedling', phase: 'sporophyte', ploidy: 'P', lifestyle: 'freeLiving', photosynthetic: true, poikilohydric: false, slot: 'large', glyph: 'triangle',
      description: 'First-year seedling, sensitive to shade, frost and drought.', physiology: o.physiology.seedling },
    { id: 'juvenile', label: o.juvenileLabel, phase: 'sporophyte', ploidy: 'P', lifestyle: 'freeLiving', photosynthetic: true, poikilohydric: false, slot: 'large', glyph: 'triangle',
      description: 'Juvenile sporophyte, not yet reproductive.', physiology: o.physiology.juvenile },
    { id: 'adult', label: o.adultLabel, phase: 'sporophyte', ploidy: 'P', lifestyle: 'freeLiving', photosynthetic: true, poikilohydric: false, slot: 'large', glyph: o.adultGlyph ?? 'star',
      description: o.adultDescription, physiology: o.physiology.adult },
  ];

  const deliveryNote = o.delivery === 'pollenTubeMotileSperm'
    ? 'Haustorial pollen tube grows in the nucellus for months, then bursts and releases motile multiflagellate sperm into the archegonial chamber (fluid supplied by the ovule, no external water).'
    : 'Pollen tube carries non-motile sperm to the egg (siphonogamy).';
  const fertNote = o.fertilization === 'double'
    ? 'Double fertilization: egg + sperm -> zygote (P); central cell (2 polar nuclei) + sperm -> endosperm (3P/2).'
    : o.gnetalean
      ? 'Egg + sperm -> zygote (P); the second sperm may fuse with the ventral canal nucleus, giving a supernumerary zygote that normally aborts (no endosperm).'
      : 'Single fertilization: egg + sperm -> zygote (P); the female gametophyte becomes the seed\'s food.';
  const transitions: TransitionDef[] = [
    { from: 'seed', to: 'seedling', action: 'germinate', note: 'After winter chilling, in spring, on moist soil.' },
    { from: 'seedling', to: 'juvenile', action: 'grow', note: 'Survives its first year.' },
    { from: 'juvenile', to: 'adult', action: 'grow', note: 'Juvenile period passed and size reached.' },
    ...(o.vector === 'wind'
      ? [{ from: 'adult', to: 'cohort:pollen', action: 'meiosis' as const, note: 'Microsporangia: meiosis, then pollen (reduced male gametophytes) released to the wind.' }]
      : [{ from: 'adult', to: 'pollen', action: 'meiosis' as const, note: 'Microsporangia: meiosis, then pollen carried by animal visitors (realized at each visit).' }]),
    { from: 'adult', to: 'ovule:femaleGametophyte', action: 'meiosis', note: 'Megasporangium (nucellus): one megaspore survives and forms the retained female gametophyte.' },
    { from: 'ovule:femaleGametophyte', to: 'ovule:embryo', action: 'syngamy', note: `${deliveryNote} ${fertNote}` },
    { from: 'adult', to: 'seed', action: 'seedMaturation', note: `Fertilized ovule matures into a ${o.clade === 'angiosperm' ? 'seed inside a fruit' : 'naked seed'}.` },
    ...(o.clonalOrgan ? [{ from: 'adult', to: 'juvenile', action: 'clonal' as const, note: `${o.clonalOrgan}: a rooted ramet of the same genet (mitotic copy) in a neighbouring cell.` }] : []),
  ];

  const tpl: LifeCycleTemplate = {
    id: o.id, clade: o.clade, label: o.label, modeledOn: o.modeledOn, color: o.color,
    dominantPhase: 'sporophyte', sporeSystem: 'heterosporous', seedHabit: true,
    maleGameteDelivery: o.delivery, fertilization: o.fertilization, gnetaleanSecondFertilization: o.gnetalean,
    selfIncompatibility: o.selfIncompatibility,
    sexSystem: o.sexSystemLabel, pollinationVector: o.vector,
    cohortKinds: o.vector === 'wind' ? ['pollen'] : [],
    founderStage: 'adult', defaultParams: P, notes: o.notes, stages, transitions,

    makeFounder(ctx, cell, lineage) {
      // Dioecious founders alternate XX (female) and XY (male); others carry X only.
      const rng = ctx.rng('founders');
      const sexAlleles = o.sexSystem === 'dioecious' ? (rng.chance(0.5) ? [0, 1] : [0, 0]) : [0];
      const genome = founderGenome(ctx, lineage, 'sporophyte', sexAlleles);
      createIndividual(ctx, {
        templateId: o.id, lineageId: lineage.id, stage: 'adult', genome, cell, motherId: null, fatherId: null,
        originEvent: 'founder', carbon_gC: o.founderBiomass_gC * 0.08, biomass_gC: o.founderBiomass_gC,
        generationIndex: 0, lineageZygoteTick: null, sex: seedPlantSex(o.sexSystem, genome), via: 'founder',
      });
    },

    develop(ctx, ind) {
      const tp = ctx.tp(o.id);
      if (ind.stage === 'seed') {
        if (cellTemp(ctx, ind.cell) < 5) ind.reproduction.chillDays++;
        if (ind.reproduction.chillDays >= chillNeed(ind, tp.chillDaysRequired) && ctx.cal.dayOfYear < tp.germinationLastDay && cellTemp(ctx, ind.cell) > 6
          && isSoil(ctx, ind.cell) && moisture(ctx, ind.cell) > tp.germinationMinMoisture && freeSlots(ctx, ind.cell, 'large') > 0 && germinates(ctx, ind)) {
          const reserve = Math.max(ind.resources.carbon_gC, 0);
          ind.resources.carbon_gC = reserve;
          ind.size.biomass_gC = Math.max(0.02, reserve * 0.6);
          setStage(ctx, ind, 'seedling', 'germinate');
        }
      } else if (ind.stage === 'seedling') {
        if (daysInStage(ctx, ind) >= tp.seedlingAge_d * maturity(ind)) setStage(ctx, ind, 'juvenile', 'grow');
      } else if (ind.stage === 'juvenile') {
        if (ageDays(ctx, ind) >= tp.juvenilePeriod_d * maturity(ind) && ind.size.biomass_gC >= tp.reproductiveMinBiomass_gC * maturity(ind)) setStage(ctx, ind, 'adult', 'grow');
      }
    },

    reproduce(ctx, ind) {
      if (ind.stage !== 'adult') return;
      runners(ctx, ind);
      const tp = ctx.tp(o.id);
      if (ctx.cal.dayOfYear === 0) ind.reproduction.organsInitiated = false;
      if (ind.reproduction.organsInitiated || shiftedDay(ctx, ind) < tp.coneDay || ctx.cal.dayOfYear >= 200) return;
      ind.reproduction.organsInitiated = true;
      ind.reproduction.lastReleaseTick = ctx.state.tick; // marks the flowering/coning window for animal visitors
      const m = reproMultiplier(ind);
      if (makesOvules(ind)) {
        const n = Math.max(0, Math.min(Math.round(tp.maxOvulesPerYear * m), Math.floor(ind.size.biomass_gC / tp.biomassPerOvule_gC)));
        if (n > 0) { initiateOvules(ctx, ind, n); ind.resources.carbon_gC -= n * tp.ovuleCost_gC; ledgerNow(ctx.state).carbon.propagules += (n * tp.ovuleCost_gC) / mapArea(ctx.state); }
      }
      if (makesPollen(ind) && o.vector === 'wind') {
        releaseCohort(ctx, ind, 'pollen', tp.pollenUnitsPerYear * m * Math.min(1, ind.size.biomass_gC / (5 * tp.reproductiveMinBiomass_gC)), tp.pollenKernelMean_m, true);
      }
      count(ctx.state, `${o.clade === 'angiosperm' ? 'flowering' : 'cones'}:${o.id}:${ind.reproduction.sex}`);
    },


    pollinate(ctx, ind) {
      if (ind.stage !== 'adult' || !makesOvules(ind)) return;
      const tp = ctx.tp(o.id);
      if (!ind.reproduction.ovules.some((ov) => ov.pollinatedTick === null && ctx.state.tick - ov.initiatedTick <= tp.pollinationWindow_d)) return;
      if (o.vector === 'wind') windPollination(ctx, ind, tp.pollenCaptureRate, tp.pollenCloudRadius_cells);
      else {
        const inBloom = (m: Individual) => m.stage === 'adult' && makesPollen(m) && m.reproduction.organsInitiated
          && ctx.state.tick - m.reproduction.lastReleaseTick <= tp.pollinationWindow_d;
        animalPollination(ctx, ind, inBloom, tp.pollinatorVisitRate_d, tp.pollinatorRadius_cells, tp.geitonogamyShare, tp.ovulesPerVisit);
      }
    },

    fertilize(ctx, ind) {
      if (ind.stage !== 'adult' || ind.reproduction.ovules.length === 0) return;
      const tp = ctx.tp(o.id);
      fertilizeOvules(ctx, ind, tp.pollinationToFertilization_d, tp.secondFertilizationProb);
      matureSeeds(ctx, ind, tp.seedMaturation_d, tp.pollinationWindow_d + 1, (ov, gen) => {
        const reserve = seedReserve(ind, tp.seedReserve_gC);
        ind.resources.carbon_gC -= reserve;
        const seed = createIndividual(ctx, {
          templateId: o.id, lineageId: ind.lineageId, stage: 'seed', genome: ov.embryo!, cell: ind.cell,
          motherId: ind.id, fatherId: ov.pollenParentId, originEvent: ov.selfed ? 'selfing' : 'syngamy',
          carbon_gC: reserve, biomass_gC: Math.min(0.02, tp.seedReserve_gC), generationIndex: gen.generationIndex, lineageZygoteTick: gen.lineageZygoteTick,
          sex: seedPlantSex(o.sexSystem, ov.embryo!), via: 'seedMaturation',
        });
        const nutritivePloidy = ov.nutritivePloidy ?? ov.femaleGametophyte.sets.length;
        seed.reproduction.seedTissue = o.gnetalean
          ? { nutritive: o.nutritive, nutritivePloidy, extraEmbryos: ov.extraEmbryos }
          : { nutritive: o.nutritive, nutritivePloidy };
        seed.dispersing = { kernelMean_m: tp.seedKernelMean_m * dispersalFactor(ind), windBiased: tp.seedWindBiased > 0 };
      });
    },
  };

  function runners(ctx: Parameters<LifeCycleTemplate['reproduce']>[0], ind: Individual): void {
    if (!o.clonalOrgan || ind.stage !== 'adult') return;
    const tp = ctx.tp(o.id);
    const d = ctx.cal.dayOfYear;
    if (!(tp.runnerRate_d > 0) || d < tp.runnerFirstDay || d > tp.runnerLastDay || ind.size.biomass_gC < tp.runnerMinBiomass_gC) return;
    const rng = ctx.rng('clonal');
    if (!rng.chance(clonalRate(ind, tp.runnerRate_d))) return;
    const cells = neighbourhood(ctx.state.world, ind.cell).filter((c) => isSoil(ctx, c) && freeSlots(ctx, c, 'large') > 0);
    if (cells.length === 0) return;
    const p = ctx.state.params;
    ind.size.biomass_gC -= tp.runnerCost_gC;
    createIndividual(ctx, {
      templateId: o.id, lineageId: ind.lineageId, genetId: ind.genetId, stage: 'juvenile',
      genome: mitoticCopy(ind.genome, rng, p.mutationRatePerLocus / 100, p.mutationEffectSD), cell: rng.pick(cells),
      motherId: ind.id, fatherId: null, originEvent: 'clonal', carbon_gC: tp.runnerCost_gC / 4, biomass_gC: tp.runnerCost_gC,
      generationIndex: ind.generationIndex, lineageZygoteTick: ind.lineageZygoteTick, sex: ind.reproduction.sex, via: 'clonal',
    });
    count(ctx.state, `runner:${o.id}`);
  }
  return tpl;
}
