/**
 * Gymnosperm starter: a monoecious, wind-pollinated conifer (test organism loosely modeled on
 * Cupressaceae, chosen because its pollination-to-fertilization interval is weeks rather than the
 * year seen in Pinus; Breygina et al. 2021).
 *
 * Life cycle [E]: the sporophyte (P) is dominant; pollen cones release pollen (reduced male
 * gametophytes, P/2) after meiosis; in each ovule one megaspore forms the female gametophyte (P/2),
 * retained on the parent; wind carries pollen to ovules; a pollen tube delivers non-motile sperm
 * (siphonogamy); single fertilization gives the embryo (P); the seed is naked (not enclosed in an
 * ovary) and its nutritive tissue is the haploid female gametophyte.
 * Simplified [A]: one cone crop per year in spring; ovule count scales with tree biomass; juvenile
 * period shortened to 4 years for playability; a tree fits in a 1 m cell and shades only its cell.
 */
import type { LifeCycleTemplate } from './types';
import { phys, shiftedDay, reproMultiplier, moisture, isSoil } from './common';
import { createIndividual, daysInStage, setStage, freeSlots, ageDays } from '../organisms/individual';
import { randomGenome } from '../genetics/genome';
import { releaseCohort } from '../reproduction/propagules';
import { initiateOvules, windPollination, fertilizeOvules, matureSeeds } from '../reproduction/seedPlants';
import { count } from '../core/events';

const P = {
  juvenilePeriod_d: 1460,
  reproductiveMinBiomass_gC: 40,
  coneDay: 15,
  pollinationWindow_d: 30,
  maxOvulesPerYear: 24,
  ovuleCost_gC: 0.05,
  biomassPerOvule_gC: 40,
  pollenUnitsPerYear: 200000,
  pollenKernelMean_m: 20,
  pollenViability_d: 10,
  pollenCaptureRate: 1e-4,
  pollinationToFertilization_d: 30,
  seedMaturation_d: 100,
  seedKernelMean_m: 12,
  seedReserve_gC: 0.05,
  chillDaysRequired: 30,
  germinationLastDay: 80,
  saplingAge_d: 365,
};

export const conifer: LifeCycleTemplate = {
  id: 'conifer',
  clade: 'gymnosperm',
  label: 'Conifer (gymnosperm)',
  modeledOn: 'a monoecious wind-pollinated conifer (Cupressaceae-like timing); test organism, not a species',
  color: '#5c940d',
  dominantPhase: 'sporophyte',
  sporeSystem: 'heterosporous',
  seedHabit: true,
  maleGameteDelivery: 'pollenTubeSiphonogamy',
  fertilization: 'single',
  sexSystem: 'monoecious (pollen and seed cones on one tree)',
  pollinationVector: 'wind',
  cohortKinds: ['pollen'],
  defaultParams: P,
  notes: [
    '[E] All gymnosperms are heterosporous seed plants; the megaspore and female gametophyte are retained in the ovule.',
    '[E] Wind pollination is prevalent in conifers; cycads and some gnetophytes are insect-pollinated (not modeled yet).',
    '[E] Conifers deliver non-motile sperm through a pollen tube; cycads and Ginkgo release motile sperm inside the ovule.',
    '[E] Naked seeds: the embryo is fed by the haploid female gametophyte, not by endosperm.',
    '[S] Juvenile period of 4 years and a 30-day pollination-to-fertilization interval chosen for playability.',
  ],
  stages: [
    { id: 'seed', label: 'Seed (dormant embryo)', phase: 'sporophyte', ploidy: 'P', lifestyle: 'seed', photosynthetic: false, poikilohydric: false, slot: 'seed', glyph: 'dot',
      description: 'Naked seed: dormant embryo (P) with haploid female-gametophyte tissue.',
      physiology: phys({ maxBiomass_gC: 0.02, resp_d: 0.0005, frostKill_C: -60, baseHazard_d: 0.0008, maxAge_d: 2190 }) },
    { id: 'seedling', label: 'Seedling', phase: 'sporophyte', ploidy: 'P', lifestyle: 'freeLiving', photosynthetic: true, poikilohydric: false, slot: 'large', glyph: 'triangle',
      description: 'First-year seedling, sensitive to shade and drought.',
      physiology: phys({ maxGain_gC_m2_d: 4, sla_m2_gC: 0.012, maxBiomass_gC: 5, resp_d: 0.004, hMax_m: 0.15, tBase_C: 4, tOpt_C: 18, wilt: 0.2, frostKill_C: -25, baseHazard_d: 0.002, maxAge_d: 1095 }) },
    { id: 'sapling', label: 'Sapling (juvenile)', phase: 'sporophyte', ploidy: 'P', lifestyle: 'freeLiving', photosynthetic: true, poikilohydric: false, slot: 'large', glyph: 'triangle',
      description: 'Juvenile tree, not yet coning.',
      physiology: phys({ maxGain_gC_m2_d: 4, sla_m2_gC: 0.008, maxBiomass_gC: 300, resp_d: 0.0025, hMax_m: 2, tBase_C: 4, tOpt_C: 18, wilt: 0.12, frostKill_C: -35, baseHazard_d: 0.0004, maxAge_d: 7300 }) },
    { id: 'tree', label: 'Coning tree', phase: 'sporophyte', ploidy: 'P', lifestyle: 'freeLiving', photosynthetic: true, poikilohydric: false, slot: 'large', glyph: 'star',
      description: 'Reproductive tree with pollen cones and seed cones.',
      physiology: phys({ maxGain_gC_m2_d: 4, sla_m2_gC: 0.0025, maxBiomass_gC: 2000, resp_d: 0.0012, hMax_m: 6, tBase_C: 4, tOpt_C: 18, wilt: 0.1, frostKill_C: -40, baseHazard_d: 0.0001, maxAge_d: 109500 }) },
  ],
  transitions: [
    { from: 'seed', to: 'seedling', action: 'germinate', note: 'After winter chilling, in spring, on moist soil.' },
    { from: 'seedling', to: 'sapling', action: 'grow', note: 'Survives its first year.' },
    { from: 'sapling', to: 'tree', action: 'grow', note: 'Juvenile period passed and size reached.' },
    { from: 'tree', to: 'cohort:pollen', action: 'meiosis', note: 'Microsporangia in pollen cones: meiosis, then pollen (reduced male gametophytes).' },
    { from: 'tree', to: 'ovule:femaleGametophyte', action: 'meiosis', note: 'Megasporangium: one megaspore survives and forms the retained female gametophyte.' },
    { from: 'ovule:femaleGametophyte', to: 'ovule:embryo', action: 'syngamy', note: 'Pollen tube delivers a non-motile sperm to the egg (single fertilization).' },
    { from: 'tree', to: 'seed', action: 'seedMaturation', note: 'Fertilized ovule matures into a naked seed; dispersed by wind.' },
  ],

  makeFounder(ctx, cell) {
    const rng = ctx.rng('founders');
    createIndividual(ctx, {
      templateId: 'conifer', lineageId: ctx.state.lineages.find((l) => l.templateId === 'conifer')!.id, stage: 'tree',
      genome: randomGenome(rng, 2), cell, motherId: null, fatherId: null, originEvent: 'founder', carbon_gC: 60, biomass_gC: 800,
      generationIndex: 0, lineageZygoteTick: null, via: 'founder',
    });
  },

  develop(ctx, ind) {
    const tp = ctx.tp('conifer');
    const w = ctx.state.weather;
    if (ind.stage === 'seed') {
      if (w.tmean_C < 5) ind.reproduction.chillDays++;
      const d = ctx.cal.dayOfYear;
      if (ind.reproduction.chillDays >= tp.chillDaysRequired && d < tp.germinationLastDay && w.tmean_C > 6
        && isSoil(ctx, ind.cell) && moisture(ctx, ind.cell) > 0.3 && freeSlots(ctx, ind.cell, 'large') > 0) {
        ind.resources.carbon_gC = tp.seedReserve_gC;
        ind.size.biomass_gC = 0.03;
        setStage(ctx, ind, 'seedling', 'germinate');
      }
    } else if (ind.stage === 'seedling') {
      if (daysInStage(ctx, ind) >= tp.saplingAge_d) setStage(ctx, ind, 'sapling', 'grow');
    } else if (ind.stage === 'sapling') {
      if (ageDays(ctx, ind) >= tp.juvenilePeriod_d && ind.size.biomass_gC >= tp.reproductiveMinBiomass_gC) setStage(ctx, ind, 'tree', 'grow');
    }
  },

  reproduce(ctx, ind) {
    if (ind.stage !== 'tree') return;
    const tp = ctx.tp('conifer');
    if (ctx.cal.dayOfYear === 0) ind.reproduction.organsInitiated = false;
    if (!ind.reproduction.organsInitiated && shiftedDay(ctx, ind) >= tp.coneDay && ctx.cal.dayOfYear < 120) {
      ind.reproduction.organsInitiated = true;
      const m = reproMultiplier(ind);
      // Ovule number scales with tree size [A]; the carbon cost is paid from reserves or tissue.
      const n = Math.max(0, Math.min(Math.round(tp.maxOvulesPerYear * m), Math.floor(ind.size.biomass_gC / tp.biomassPerOvule_gC)));
      if (n > 0) { initiateOvules(ctx, ind, n); ind.resources.carbon_gC -= n * tp.ovuleCost_gC; }
      releaseCohort(ctx, ind, 'pollen', tp.pollenUnitsPerYear * m * Math.min(1, ind.size.biomass_gC / 200), tp.pollenKernelMean_m, true);
      count(ctx.state, 'cones:conifer');
    }
  },

  pollinate(ctx, ind) {
    if (ind.stage !== 'tree') return;
    const tp = ctx.tp('conifer');
    // Ovules accept pollen only during the receptive window after cone initiation.
    if (ind.reproduction.ovules.some((o) => o.pollinatedTick === null && ctx.state.tick - o.initiatedTick <= tp.pollinationWindow_d)) {
      windPollination(ctx, ind, tp.pollenCaptureRate);
    }
  },

  fertilize(ctx, ind) {
    if (ind.stage !== 'tree' || ind.reproduction.ovules.length === 0) return;
    const tp = ctx.tp('conifer');
    fertilizeOvules(ctx, ind, tp.pollinationToFertilization_d);
    matureSeeds(ctx, ind, tp.seedMaturation_d, tp.pollinationWindow_d + 1, (ov, gen) => {
      const seed = createIndividual(ctx, {
        templateId: 'conifer', lineageId: ind.lineageId, stage: 'seed', genome: ov.embryo!, cell: ind.cell,
        motherId: ind.id, fatherId: ov.pollenParentId, originEvent: ov.selfed ? 'selfing' : 'syngamy',
        carbon_gC: tp.seedReserve_gC, biomass_gC: 0.01, generationIndex: gen.generationIndex, lineageZygoteTick: gen.lineageZygoteTick,
        via: 'seedMaturation',
      });
      seed.reproduction.seedTissue = { nutritive: 'femaleGametophyte', nutritivePloidy: ov.nutritivePloidy ?? ov.femaleGametophyte.sets.length };
      seed.dispersing = { kernelMean_m: tp.seedKernelMean_m, windBiased: true };
    });
  },
};
