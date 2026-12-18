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
 * Simplified [A]: pollen grains are realized at each pollinator visit rather than as cohorts;
 * one seed per ovule; no self-incompatibility (that is a trait for Prompt 7).
 */
import type { LifeCycleTemplate } from './types';
import { phys, reproMultiplier, moisture, isSoil } from './common';
import { createIndividual, daysInStage, kill, setStage, freeSlots } from '../organisms/individual';
import { randomGenome } from '../genetics/genome';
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
  defaultParams: P,
  notes: [
    '[E] Flowers: stamens (microsporangia) and carpels enclosing ovules.',
    '[E] Double fertilization: zygote (P) plus endosperm (3P/2, 3x in a diploid).',
    '[E] Selfing is sexual reproduction, not asexual; mixed mating combines outcross and self pollen.',
    '[A] Insects are a pollinator-activity field (warm, dry, open cells), not agents yet.',
    '[A] Annual life history here is a template setting; in Prompt 4 it becomes an outcome of heritable allocation and phenology.',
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
    { from: 'fruiting', to: 'dead', action: 'die', note: 'Annual: the plant dies after seed release.' },
  ],

  makeFounder(ctx, cell) {
    const rng = ctx.rng('founders');
    const s = createIndividual(ctx, {
      templateId: 'annualHerb', lineageId: ctx.state.lineages.find((l) => l.templateId === 'annualHerb')!.id, stage: 'seed',
      genome: randomGenome(rng, 2), cell, motherId: null, fatherId: null, originEvent: 'founder', carbon_gC: P.seedReserve_gC, biomass_gC: 0.01,
      generationIndex: 0, lineageZygoteTick: null, via: 'founder',
    });
    s.reproduction.seedTissue = { nutritive: 'endosperm', nutritivePloidy: 3 };
    s.reproduction.chillDays = 60; // founders are sown as already-chilled seed
  },

  develop(ctx, ind) {
    const tp = ctx.tp('annualHerb');
    const w = ctx.state.weather;
    const d = ctx.cal.dayOfYear;
    if (ind.stage === 'seed') {
      if (w.tmean_C < 5) ind.reproduction.chillDays++;
      if (ind.reproduction.chillDays >= tp.chillDaysRequired && d >= tp.germinationFirstDay && d < tp.germinationLastDay
        && w.tmean_C > 8 && isSoil(ctx, ind.cell) && moisture(ctx, ind.cell) > 0.35 && freeSlots(ctx, ind.cell, 'large') > 0) {
        ind.resources.carbon_gC = tp.seedReserve_gC;
        ind.size.biomass_gC = 0.01;
        setStage(ctx, ind, 'seedling', 'germinate');
      }
      return;
    }
    if (d >= tp.endOfSeasonDay) { kill(ctx, ind, 'annualSenescence'); return; }
    if (ind.stage === 'seedling') {
      if (ind.activeDays >= tp.vegetativeAfter_activeDays) setStage(ctx, ind, 'vegetative', 'grow');
    } else if (ind.stage === 'vegetative') {
      const longDay = w.dayLength_h >= tp.floweringDayLength_h || d >= tp.floweringLatestDay;
      if (longDay && ind.size.biomass_gC >= tp.floweringMinBiomass_gC) {
        setStage(ctx, ind, 'flowering', 'grow');
        const n = Math.max(2, Math.min(tp.maxOvules, Math.round(ind.size.biomass_gC * tp.ovulesPerGramBiomass * reproMultiplier(ind))));
        initiateOvules(ctx, ind, n);
      }
    } else if (ind.stage === 'flowering') {
      if (daysInStage(ctx, ind) >= tp.flowering_d) {
        autonomousSelfing(ctx, ind, tp.autonomousSelfing);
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
      const seed = createIndividual(ctx, {
        templateId: 'annualHerb', lineageId: ind.lineageId, stage: 'seed', genome: ov.embryo!, cell: ind.cell,
        motherId: ind.id, fatherId: ov.pollenParentId, originEvent: ov.selfed ? 'selfing' : 'syngamy',
        carbon_gC: tp.seedReserve_gC, biomass_gC: 0.01, generationIndex: gen.generationIndex, lineageZygoteTick: gen.lineageZygoteTick,
        via: 'seedMaturation',
      });
      seed.reproduction.seedTissue = { nutritive: 'endosperm', nutritivePloidy: ov.nutritivePloidy ?? 3 };
      seed.dispersing = { kernelMean_m: tp.seedKernelMean_m, windBiased: false };
    });
    if (ind.reproduction.ovules.length === 0) kill(ctx, ind, 'senescenceAfterSeedRelease');
  },
};
