/**
 * Angiosperm starter: a self-compatible, insect-pollinated annual herb with mixed mating (test
 * organism; generic eudicot herb, not a species).
 *
 * Life cycle [E]: seed -> seedling -> vegetative sporophyte (P) -> flowering (long days) -> stamens
 * make pollen (P/2, after meiosis), carpels enclose ovules whose embryo sac (female gametophyte,
 * P/2) is retained -> pollination by insects (pollinator field) or autonomous selfing -> pollen tube
 * -> double fertilization: egg + sperm -> zygote (P); two polar nuclei + sperm -> endosperm (3P/2)
 * -> fruit with seeds -> dormancy broken by winter chilling -> germination. Annual and semelparous:
 * the plant dies after releasing its seeds.
 * Heritable life-history switches (stage 5) [E mechanism, A implementation]: the VRN1-like
 * 'vernalization' trait sets the chance that a seedling defers flowering until it has passed a
 * winter as a frost-hardy rosette (biennial habit; cf. FRIGIDA/FLC, Michaels & Amasino 1999), and
 * the PEP1-like 'perennation' trait sets the chance that a plant survives seed release, returns to
 * vegetative growth and flowers again after another winter (iteroparous perennial; cf. PEP1 in
 * Arabis alpina, Wang et al. 2009). Annual, biennial and perennial habits are therefore outcomes
 * that selection can shift, not fixed template settings.
 * Simplified [A]: pollen grains are realized at each pollinator visit rather than as cohorts;
 * one seed per ovule; self-compatible (the perennial herb template carries gametophytic SI).
 */
import type { LifeCycleTemplate } from './types';
import { phys, reproMultiplier, moisture, isSoil, founderGenome, maturity, chillNeed, germinates, seedReserve, dispersalFactor, cellTemp } from './common';
import { seedPlantTemplate } from './seedPlant';
import { createIndividual, daysInStage, kill, setStage, freeSlots } from '../organisms/individual';
import { switchProbability } from '../ecology/lifeHistory';
import { count } from '../core/events';
import { initiateOvules, animalPollination, autonomousSelfing, fertilizeOvules, matureSeeds } from '../reproduction/seedPlants';

const P = {
  vegetativeAfter_activeDays: 21,
  floweringDayLength_h: 14.5,
  floweringLatestDay: 170,
  floweringMinBiomass_gC: 0.4,
  flowering_d: 25,
  ovulesPerGramBiomass: 5,
  maxOvules: 16,
  pollinatorVisitRate_d: 3,
  pollinatorRadius_cells: 3,
  geitonogamyShare: 0.2,
  ovulesPerVisit: 2,
  autonomousSelfing: 0.35,
  pollenTube_d: 1,
  seedMaturation_d: 30,
  seedKernelMean_m: 1.5,
  seedReserve_gC: 0.02,
  chillDaysRequired: 20,
  germinationFirstDay: 5,
  germinationLastDay: 120,
  endOfSeasonDay: 300,
  /** Cold days (< 5 degC) a deferred rosette needs before it can flower (vernalization). */
  vernalizationDays: 40,
  rosetteBreakDay: 60,
  /** Day of year from which deferred plants harden into frost-tolerant rosettes (late summer). */
  rosetteDay: 240,
};

const herb = (maxB: number, h: number, hazard: number) => phys({
  maxGain_gC_m2_d: 6, sla_m2_gC: 0.025, maxBiomass_gC: maxB, resp_d: 0.01, hMax_m: h, tBase_C: 5, tOpt_C: 22,
  wilt: 0.2, frostKill_C: -4, baseHazard_d: hazard, maxAge_d: 300,
});

export const annualHerb: LifeCycleTemplate = {
  id: 'annualHerb',
  clade: 'angiosperm',
  label: 'Annual herb (angiosperm)',
  modeledOn: 'a self-compatible, insect-pollinated annual eudicot herb; test organism, not a species',
  color: '#e8590c',
  dominantPhase: 'sporophyte',
  sporeSystem: 'heterosporous',
  seedHabit: true,
  maleGameteDelivery: 'pollenTubeSiphonogamy',
  fertilization: 'double',
  sexSystem: 'hermaphrodite flowers, self-compatible, mixed mating',
  pollinationVector: 'animal',
  cohortKinds: [],
  founderStage: 'seed',
  defaultParams: P,
  notes: [
    '[E] Flowers: stamens (microsporangia) and carpels enclosing ovules.',
    '[E] Double fertilization: zygote (P) plus endosperm (3P/2, 3x in a diploid).',
    '[E] Selfing is sexual reproduction, not asexual; mixed mating combines outcross and self pollen.',
    '[A] Insects are a pollinator-activity field (warm, dry, open cells), not agents yet.',
    '[E] Winter-annual, biennial and perennial habits in Brassicaceae differ largely at a few flowering-time loci: FRI/FLC set a vernalization requirement (Michaels & Amasino 1999) and PEP1 (an FLC orthologue) keeps some meristems vegetative so Arabis alpina is perennial (Wang et al. 2009).',
    '[A] Annual habit is the default outcome; heritable vernalization and perennation switches let individuals become biennial or iteroparous perennials. Strategy shares are measured per lineage (Ecology tab).',
  ],
  stages: [
    { id: 'seed', label: 'Seed (dormant)', phase: 'sporophyte', ploidy: 'P', lifestyle: 'seed', photosynthetic: false, poikilohydric: false, slot: 'seed', glyph: 'dot',
      description: 'Embryo (P) with triploid endosperm, inside the seed coat; dormant until chilled.',
      physiology: phys({ maxBiomass_gC: 0.02, resp_d: 0.0005, frostKill_C: -60, baseHazard_d: 0.0006, maxAge_d: 1825 }) },
    { id: 'seedling', label: 'Seedling', phase: 'sporophyte', ploidy: 'P', lifestyle: 'freeLiving', photosynthetic: true, poikilohydric: false, slot: 'large', glyph: 'triangle',
      description: 'Cotyledons and first leaves.',
      physiology: herb(0.3, 0.05, 0.004) },
    { id: 'vegetative', label: 'Vegetative rosette', phase: 'sporophyte', ploidy: 'P', lifestyle: 'freeLiving', photosynthetic: true, poikilohydric: false, slot: 'large', glyph: 'triangle',
      description: 'Leafy plant building biomass before flowering.',
      physiology: herb(4, 0.3, 0.001) },
    { id: 'flowering', label: 'Flowering', phase: 'sporophyte', ploidy: 'P', lifestyle: 'freeLiving', photosynthetic: true, poikilohydric: false, slot: 'large', glyph: 'star',
      description: 'Open flowers: pollen released, stigmas receptive.',
      physiology: herb(6, 0.4, 0.001) },
    { id: 'fruiting', label: 'Fruiting', phase: 'sporophyte', ploidy: 'P', lifestyle: 'freeLiving', photosynthetic: true, poikilohydric: false, slot: 'large', glyph: 'square',
      description: 'Ovaries ripening into fruits; seeds maturing.',
      physiology: herb(6, 0.4, 0.001) },
    { id: 'rosette', label: 'Overwintering rosette', phase: 'sporophyte', ploidy: 'P', lifestyle: 'freeLiving', photosynthetic: true, poikilohydric: false, slot: 'large', glyph: 'triangle',
      description: 'Frost-hardy leaf rosette passing the winter; flowers after vernalization (biennial habit) or regrows after fruiting (perennial habit).',
      physiology: phys({ maxGain_gC_m2_d: 4, sla_m2_gC: 0.02, maxBiomass_gC: 4, resp_d: 0.002, hMax_m: 0.05, tBase_C: 3, tOpt_C: 18,
        wilt: 0.2, frostKill_C: -20, baseHazard_d: 0.0008, maxAge_d: 250 }) },
  ],
  transitions: [
    { from: 'seed', to: 'seedling', action: 'germinate', note: 'After winter chilling, in spring, on moist soil.' },
    { from: 'seedling', to: 'vegetative', action: 'grow', note: 'After three weeks of active growth.' },
    { from: 'vegetative', to: 'flowering', action: 'grow', note: 'Long-day floral induction once large enough.' },
    { from: 'flowering', to: 'pollen', action: 'meiosis', note: 'Anthers: meiosis then pollen (realized at each pollinator visit).' },
    { from: 'flowering', to: 'ovule:embryoSac', action: 'meiosis', note: 'Megaspore forms the embryo sac inside the ovule.' },
    { from: 'ovule:embryoSac', to: 'ovule:embryo+endosperm', action: 'syngamy', note: 'Double fertilization.' },
    { from: 'flowering', to: 'fruiting', action: 'grow', note: 'Flowering ends; unpollinated ovules may self autonomously.' },
    { from: 'fruiting', to: 'seed', action: 'seedMaturation', note: 'Seeds released from ripe fruits.' },
    { from: 'fruiting', to: 'dead', action: 'die', note: 'Annual or biennial: the plant dies after seed release.' },
    { from: 'vegetative', to: 'rosette', action: 'grow', note: 'Plants that defer flowering (heritable vernalization switch) overwinter as rosettes.' },
    { from: 'rosette', to: 'vegetative', action: 'grow', note: 'Spring regrowth; flowering follows once vernalized.' },
    { from: 'fruiting', to: 'vegetative', action: 'grow', note: 'Heritable perennation switch: the plant survives seed release and must pass another winter before flowering again.' },
  ],

  makeFounder(ctx, cell, lineage) {
    const s = createIndividual(ctx, {
      templateId: 'annualHerb', lineageId: lineage.id, stage: 'seed',
      genome: founderGenome(ctx, lineage, 'sporophyte'), cell, motherId: null, fatherId: null, originEvent: 'founder', carbon_gC: P.seedReserve_gC, biomass_gC: 0.01,
      generationIndex: 0, lineageZygoteTick: null, via: 'founder',
    });
    s.reproduction.seedTissue = { nutritive: 'endosperm', nutritivePloidy: (3 * lineage.sporophytePloidy) / 2 };
    s.reproduction.chillDays = 60; // founders are sown as already-chilled seed
  },

  develop(ctx, ind) {
    const tp = ctx.tp('annualHerb');
    const w = ctx.state.weather;
    const d = ctx.cal.dayOfYear;
    if (ind.stage === 'seed') {
      if (cellTemp(ctx, ind.cell) < 5) ind.reproduction.chillDays++;
      if (ind.reproduction.chillDays >= chillNeed(ind, tp.chillDaysRequired) && d >= tp.germinationFirstDay && d < tp.germinationLastDay
        && cellTemp(ctx, ind.cell) > 8 && isSoil(ctx, ind.cell) && moisture(ctx, ind.cell) > 0.35 && freeSlots(ctx, ind.cell, 'large') > 0 && germinates(ctx, ind)) {
        ind.resources.carbon_gC = Math.max(0, ind.resources.carbon_gC);
        ind.size.biomass_gC = 0.01;
        setStage(ctx, ind, 'seedling', 'germinate');
        ind.reproduction.deferFlowering = ctx.rng('development').chance(switchProbability(ind.traits.vernalization ?? 0));
        if (ind.reproduction.deferFlowering) count(ctx.state, 'lifeHistory:annualHerb:deferFlowering');
      }
      return;
    }
    const r = ind.reproduction;
    const vernalized = !r.deferFlowering || r.vernalDays >= (tp.vernalizationDays ?? 40);
    if (ind.stage === 'rosette' || (ind.stage === 'vegetative' && r.deferFlowering)) {
      if (cellTemp(ctx, ind.cell) < 5) r.vernalDays++;
    }
    if (ind.stage === 'rosette') {
      if (d >= (tp.rosetteBreakDay ?? 60) && d < (tp.rosetteDay ?? 240) && cellTemp(ctx, ind.cell) > 8) setStage(ctx, ind, 'vegetative', 'grow');
      return;
    }
    // Plants that defer flowering harden into rosettes in late summer (before autumn frosts).
    if (ind.stage === 'vegetative' && r.deferFlowering && !vernalized && d >= (tp.rosetteDay ?? 240)) { setStage(ctx, ind, 'rosette', 'grow'); return; }
    if (d >= tp.endOfSeasonDay) { kill(ctx, ind, 'annualSenescence'); return; }
    if (ind.stage === 'seedling') {
      if (ind.activeDays >= tp.vegetativeAfter_activeDays * maturity(ind)) setStage(ctx, ind, 'vegetative', 'grow');
    } else if (ind.stage === 'vegetative') {
      const longDay = w.dayLength_h >= tp.floweringDayLength_h || d >= tp.floweringLatestDay;
      if (longDay && vernalized && ind.size.biomass_gC >= tp.floweringMinBiomass_gC * maturity(ind)) {
        setStage(ctx, ind, 'flowering', 'grow');
        const n = Math.max(2, Math.min(tp.maxOvules, Math.round(ind.size.biomass_gC * tp.ovulesPerGramBiomass * reproMultiplier(ind))));
        initiateOvules(ctx, ind, n);
      }
    } else if (ind.stage === 'flowering') {
      if (daysInStage(ctx, ind) >= tp.flowering_d) {
        autonomousSelfing(ctx, ind, Math.min(1, tp.autonomousSelfing * Math.exp(0.4 * (ind.traits.selfing ?? 0))));
        setStage(ctx, ind, 'fruiting', 'grow');
      }
    }
  },

  reproduce() {
    // Pollen is produced in the flowering stage and realized per pollinator visit (see pollinate).
  },

  pollinate(ctx, ind) {
    if (ind.stage !== 'flowering') return;
    const tp = ctx.tp('annualHerb');
    animalPollination(ctx, ind, (m) => m.stage === 'flowering', tp.pollinatorVisitRate_d, tp.pollinatorRadius_cells, tp.geitonogamyShare, tp.ovulesPerVisit);
  },

  fertilize(ctx, ind) {
    if (ind.stage !== 'flowering' && ind.stage !== 'fruiting') return;
    const tp = ctx.tp('annualHerb');
    fertilizeOvules(ctx, ind, tp.pollenTube_d);
    if (ind.stage !== 'fruiting') return;
    matureSeeds(ctx, ind, tp.seedMaturation_d, tp.flowering_d + 1, (ov, gen) => {
      const reserve = seedReserve(ind, tp.seedReserve_gC);
      ind.resources.carbon_gC -= reserve;
      const seed = createIndividual(ctx, {
        templateId: 'annualHerb', lineageId: ind.lineageId, stage: 'seed', genome: ov.embryo!, cell: ind.cell,
        motherId: ind.id, fatherId: ov.pollenParentId, originEvent: ov.selfed ? 'selfing' : 'syngamy',
        carbon_gC: reserve, biomass_gC: 0.01, generationIndex: gen.generationIndex, lineageZygoteTick: gen.lineageZygoteTick,
        via: 'seedMaturation',
      });
      seed.reproduction.seedTissue = { nutritive: 'endosperm', nutritivePloidy: ov.nutritivePloidy ?? (3 * ind.ploidy) / 2 };
      seed.dispersing = { kernelMean_m: tp.seedKernelMean_m * dispersalFactor(ind), windBiased: false };
    });
    if (ind.reproduction.ovules.length === 0) {
      if (ctx.cal.dayOfYear < tp.endOfSeasonDay - 30 && ctx.rng('development').chance(switchProbability(ind.traits.perennation ?? 0))) {
        // Perennation: return to vegetative growth; the next flowering needs another winter.
        ind.reproduction.deferFlowering = true;
        ind.reproduction.vernalDays = 0;
        setStage(ctx, ind, 'vegetative', 'grow');
        count(ctx.state, 'lifeHistory:annualHerb:perennation');
      } else kill(ctx, ind, 'senescenceAfterSeedRelease');
    }
  },
};

const herbSeed = phys({ maxBiomass_gC: 0.02, resp_d: 0.0005, frostKill_C: -60, baseHazard_d: 0.0006, maxAge_d: 1825 });

/** Self-incompatible, insect-pollinated, iteroparous perennial herb with fleshy, bird-dispersed fruits. */
export const perennialHerb = seedPlantTemplate({
  id: 'perennialHerb', clade: 'angiosperm', label: 'Perennial herb (angiosperm, self-incompatible)', color: '#d6336c',
  modeledOn: 'a self-incompatible, insect-pollinated perennial herb with berries (Solanaceae/Rosaceae-like GSI); test organism, not a species',
  sexSystem: 'hermaphrodite', sexSystemLabel: 'hermaphrodite flowers, gametophytic self-incompatibility (S-locus)',
  vector: 'animal', delivery: 'pollenTubeSiphonogamy', fertilization: 'double', selfIncompatibility: 'gametophytic', nutritive: 'endosperm',
  organs: 'hermaphrodite flowers', seedDescription: 'Seed in a fleshy berry, dispersed by birds.',
  juvenileLabel: 'Juvenile rosette', adultLabel: 'Flowering perennial', adultDescription: 'Iteroparous perennial: flowers every summer, dies back to a rootstock in winter (not drawn).',
  founderBiomass_gC: 8,
  clonalOrgan: 'Stolons (runners)',
  physiology: {
    seed: herbSeed,
    seedling: phys({ maxGain_gC_m2_d: 6, sla_m2_gC: 0.025, maxBiomass_gC: 0.5, resp_d: 0.008, hMax_m: 0.05, tBase_C: 5, tOpt_C: 22, wilt: 0.2, frostKill_C: -8, baseHazard_d: 0.003, maxAge_d: 730 }),
    juvenile: phys({ maxGain_gC_m2_d: 6, sla_m2_gC: 0.02, maxBiomass_gC: 4, resp_d: 0.005, hMax_m: 0.25, tBase_C: 5, tOpt_C: 22, wilt: 0.18, frostKill_C: -25, baseHazard_d: 0.0006, maxAge_d: 3650 }),
    adult: phys({ maxGain_gC_m2_d: 6, sla_m2_gC: 0.012, maxBiomass_gC: 15, resp_d: 0.004, hMax_m: 0.5, tBase_C: 5, tOpt_C: 22, wilt: 0.16, frostKill_C: -30, baseHazard_d: 0.0006, maxAge_d: 5475 }),
  },
  params: {
    seedlingAge_d: 120, juvenilePeriod_d: 730, reproductiveMinBiomass_gC: 4, coneDay: 75, pollinationWindow_d: 25,
    maxOvulesPerYear: 8, biomassPerOvule_gC: 0.8, ovuleCost_gC: 0.03,
    pollinatorVisitRate_d: 3, pollinatorRadius_cells: 4, geitonogamyShare: 0.2, ovulesPerVisit: 2,
    pollinationToFertilization_d: 1, seedMaturation_d: 30, seedKernelMean_m: 15, seedWindBiased: 0, seedReserve_gC: 0.01,
    chillDaysRequired: 30, germinationLastDay: 130, germinationMinMoisture: 0.35,
    runnerRate_d: 0.01, runnerMinBiomass_gC: 6, runnerCost_gC: 1.5,
  },
  notes: [
    '[E] Many perennial herbs spread clonally by stolons (runners) that root at nodes, producing ramets of one genet (e.g. Fragaria; Harper 1977, Population Biology of Plants).',
    '[A] Runners: after flowering (days 150-270), an adult above 6 gC roots a ramet in a free neighbouring soil cell with daily chance 0.01 x 2 x clonal module, costing 1.5 gC; ramets are physiologically independent at once (no clonal integration).',
    '[E] Flowers with stamens and carpels; ovules enclosed in the ovary; double fertilization gives a zygote (P) and endosperm (3P/2).',
    '[E] Gametophytic self-incompatibility (GSI): a pollen tube is arrested in the style when its own haploid S allele matches either S allele of the pistil, so self pollen and pollen sharing an S allele fail (Takayama & Isogai 2005).',
    '[E] GSI often breaks down in polyploids because diploid pollen carrying two different S alleles is accepted (competitive interaction; Mable 2004).',
    '[A] 24 S alleles at one locus; S-allele dominance, pseudo-self-compatibility and mutation to new S alleles are not modeled.',
    '[A] Iteroparous: survives winter as a rootstock that the model treats as a frost-hardy adult; flowers once a year.',
  ],
});

/** Dioecious, wind-pollinated shrub with tiny, short-lived, wind-dispersed seeds. */
export const windShrub = seedPlantTemplate({
  id: 'windShrub', clade: 'angiosperm', label: 'Wind-pollinated shrub (angiosperm, dioecious)', color: '#748ffc',
  modeledOn: 'a dioecious, wind-pollinated catkin shrub of wet ground with plumed, short-lived seeds (Populus/Salix-like seeds, Myrica-like pollination); test organism, not a species',
  sexSystem: 'dioecious', sexSystemLabel: 'dioecious (staminate and pistillate plants, XY)',
  vector: 'wind', delivery: 'pollenTubeSiphonogamy', fertilization: 'double', nutritive: 'endosperm',
  organs: 'catkins of reduced unisexual flowers', seedDescription: 'Tiny plumed seed released from a capsule; short-lived, germinates at once on wet ground.',
  juvenileLabel: 'Juvenile shrub', adultLabel: 'Flowering shrub', adultDescription: 'Shrub bearing either staminate or pistillate catkins in early spring.', adultGlyph: 'square',
  founderBiomass_gC: 150,
  physiology: {
    seed: phys({ maxBiomass_gC: 0.005, resp_d: 0.002, frostKill_C: -60, baseHazard_d: 0.01, maxAge_d: 60 }),
    seedling: phys({ maxGain_gC_m2_d: 5, sla_m2_gC: 0.02, maxBiomass_gC: 2, resp_d: 0.006, hMax_m: 0.1, tBase_C: 5, tOpt_C: 20, wilt: 0.3, frostKill_C: -15, baseHazard_d: 0.003, maxAge_d: 1095 }),
    juvenile: phys({ maxGain_gC_m2_d: 5, sla_m2_gC: 0.01, maxBiomass_gC: 80, resp_d: 0.003, hMax_m: 1.2, tBase_C: 5, tOpt_C: 20, wilt: 0.25, frostKill_C: -35, baseHazard_d: 0.0005, maxAge_d: 7300 }),
    adult: phys({ maxGain_gC_m2_d: 5, sla_m2_gC: 0.005, maxBiomass_gC: 400, resp_d: 0.002, hMax_m: 3, tBase_C: 5, tOpt_C: 20, wilt: 0.22, frostKill_C: -40, baseHazard_d: 0.0002, maxAge_d: 18250 }),
  },
  params: {
    seedlingAge_d: 200, juvenilePeriod_d: 730, reproductiveMinBiomass_gC: 20, coneDay: 10, pollinationWindow_d: 20,
    maxOvulesPerYear: 60, biomassPerOvule_gC: 4, ovuleCost_gC: 0.005,
    pollenUnitsPerYear: 300000, pollenKernelMean_m: 15, pollenCaptureRate: 1.5e-4, pollenCloudRadius_cells: 4,
    pollinationToFertilization_d: 2, seedMaturation_d: 45, seedKernelMean_m: 25, seedWindBiased: 1, seedReserve_gC: 0.002,
    chillDaysRequired: 0, germinationLastDay: 200, germinationMinMoisture: 0.55,
  },
  notes: [
    '[E] Dioecy (separate staminate and pistillate plants) occurs in about 6% of angiosperm species (Renner 2014); it enforces outcrossing.',
    '[E] Wind pollination has evolved repeatedly in angiosperms, usually with reduced, unisexual flowers in catkins and abundant pollen.',
    '[E] Plumed willow and poplar seeds are short-lived and germinate within days on wet ground; they form no persistent seed bank.',
    '[A] XY sex determination at one locus; double fertilization as in other angiosperms.',
  ],
});
