/**
 * Gymnosperms: four distinct seed-plant lineages (conifers, cycads, Ginkgo, gnetophytes), all
 * heterosporous with naked seeds whose food is the haploid female gametophyte. They differ in
 * sexual system, pollination vector, sperm delivery and fertilization, which is what these
 * templates vary. Test organisms, not species.
 */
import { phys } from './common';
import { seedPlantTemplate } from './seedPlant';

const seedPhys = (maxAge_d: number, frost = -60) => phys({ maxBiomass_gC: 0.02, resp_d: 0.0005, frostKill_C: frost, baseHazard_d: 0.0008, maxAge_d });

const GYMNO_SHARED = [
  '[E] All gymnosperms are heterosporous seed plants; megaspore and female gametophyte are retained in the ovule.',
  '[E] Naked seeds: the embryo is fed by the haploid female gametophyte, not by endosperm.',
];

/** Monoecious, wind-pollinated conifer with siphonogamy (Cupressaceae-like timing). */
export const conifer = seedPlantTemplate({
  id: 'conifer', clade: 'gymnosperm', label: 'Conifer (gymnosperm)', color: '#5c940d',
  modeledOn: 'a monoecious wind-pollinated conifer (Cupressaceae-like timing); test organism, not a species',
  sexSystem: 'monoecious', sexSystemLabel: 'monoecious (pollen and seed cones on one tree)',
  vector: 'wind', delivery: 'pollenTubeSiphonogamy', fertilization: 'single', nutritive: 'femaleGametophyte',
  organs: 'pollen cones and seed cones', seedDescription: 'Naked, winged seed shed from the seed cone.',
  juvenileLabel: 'Sapling (juvenile)', adultLabel: 'Coning tree', adultDescription: 'Reproductive tree with pollen cones and seed cones.',
  founderBiomass_gC: 800,
  physiology: {
    seed: seedPhys(2190),
    seedling: phys({ maxGain_gC_m2_d: 4, sla_m2_gC: 0.012, maxBiomass_gC: 5, resp_d: 0.004, hMax_m: 0.15, tBase_C: 4, tOpt_C: 18, wilt: 0.2, frostKill_C: -25, baseHazard_d: 0.002, maxAge_d: 1095 }),
    juvenile: phys({ maxGain_gC_m2_d: 4, sla_m2_gC: 0.008, maxBiomass_gC: 300, resp_d: 0.0025, hMax_m: 2, tBase_C: 4, tOpt_C: 18, wilt: 0.12, frostKill_C: -35, baseHazard_d: 0.0004, maxAge_d: 7300 }),
    adult: phys({ maxGain_gC_m2_d: 4, sla_m2_gC: 0.0025, maxBiomass_gC: 2000, resp_d: 0.0012, hMax_m: 6, tBase_C: 4, tOpt_C: 18, wilt: 0.1, frostKill_C: -40, baseHazard_d: 0.0001, maxAge_d: 109500 }),
  },
  params: {
    juvenilePeriod_d: 1460, reproductiveMinBiomass_gC: 40, coneDay: 15, pollinationWindow_d: 30,
    pollenUnitsPerYear: 200000, pollenKernelMean_m: 20, pollenCaptureRate: 1e-4,
    pollinationToFertilization_d: 30, seedMaturation_d: 100, seedKernelMean_m: 12, seedWindBiased: 1, seedReserve_gC: 0.05,
    chillDaysRequired: 30, germinationLastDay: 80,
  },
  notes: [
    ...GYMNO_SHARED,
    '[E] Wind pollination is prevalent in conifers; many use a pollination drop to capture pollen.',
    '[E] Conifers deliver non-motile sperm through a pollen tube (siphonogamy); single fertilization.',
    '[A] Pollination drops and pollen-cone versus seed-cone position on the tree are not modeled.',
    '[S] Juvenile period of 4 years and a 30-day pollination-to-fertilization interval (Cupressaceae-like; about a year in Pinus) chosen for playability.',
  ],
});

/** Dioecious, beetle-pollinated cycad with motile sperm released inside the ovule. */
export const cycad = seedPlantTemplate({
  id: 'cycad', clade: 'gymnosperm', label: 'Cycad (gymnosperm)', color: '#2b8a3e',
  modeledOn: 'a dioecious, beetle-pollinated cycad (Zamia/Macrozamia-like); test organism, not a species',
  sexSystem: 'dioecious', sexSystemLabel: 'dioecious (separate pollen-cone and seed-cone plants)',
  vector: 'animal', delivery: 'pollenTubeMotileSperm', fertilization: 'single', nutritive: 'femaleGametophyte',
  organs: 'pollen cones (male plants) and seed cones (female plants)', seedDescription: 'Large naked seed with a fleshy outer coat (sarcotesta), dispersed by animals.',
  juvenileLabel: 'Juvenile cycad', adultLabel: 'Coning cycad', adultDescription: 'Reproductive cycad bearing either pollen cones or seed cones.', adultGlyph: 'star',
  founderBiomass_gC: 300,
  physiology: {
    seed: seedPhys(1095, -15),
    seedling: phys({ maxGain_gC_m2_d: 3, sla_m2_gC: 0.01, maxBiomass_gC: 4, resp_d: 0.003, hMax_m: 0.1, tBase_C: 8, tOpt_C: 24, wilt: 0.12, frostKill_C: -8, baseHazard_d: 0.0015, maxAge_d: 1095 }),
    juvenile: phys({ maxGain_gC_m2_d: 3, sla_m2_gC: 0.006, maxBiomass_gC: 200, resp_d: 0.0018, hMax_m: 0.6, tBase_C: 8, tOpt_C: 24, wilt: 0.08, frostKill_C: -12, baseHazard_d: 0.0003, maxAge_d: 9125 }),
    adult: phys({ maxGain_gC_m2_d: 3, sla_m2_gC: 0.003, maxBiomass_gC: 900, resp_d: 0.001, hMax_m: 1.5, tBase_C: 8, tOpt_C: 24, wilt: 0.06, frostKill_C: -14, baseHazard_d: 0.0001, maxAge_d: 182500 }),
  },
  params: {
    juvenilePeriod_d: 1825, reproductiveMinBiomass_gC: 30, coneDay: 60, pollinationWindow_d: 40,
    maxOvulesPerYear: 20, biomassPerOvule_gC: 15, ovuleCost_gC: 0.15,
    pollinatorVisitRate_d: 2.5, pollinatorRadius_cells: 5, geitonogamyShare: 0, ovulesPerVisit: 3,
    pollinationToFertilization_d: 120, seedMaturation_d: 90, seedKernelMean_m: 6, seedWindBiased: 0, seedReserve_gC: 0.4,
    chillDaysRequired: 0, germinationLastDay: 150, germinationMinMoisture: 0.25,
  },
  notes: [
    ...GYMNO_SHARED,
    '[E] Cycads are dioecious: individual plants bear either pollen cones or seed cones (Norstog & Nicholls 1997).',
    '[E] Insect pollination is documented in cycads, mainly by specialist beetles and thrips attracted by cone volatiles and heat (Terry et al. 2007).',
    '[E] The pollen tube is haustorial: it grows in the nucellus for months, then releases large multiflagellate motile sperm into fluid in the archegonial chamber, produced by the ovule, so no external water is needed (Ikeno 1896; Norstog & Nicholls 1997).',
    '[E] Seeds have a fleshy sarcotesta and are dispersed by animals.',
    '[A] Sex is set by an XY locus (male XY); in real cycads the sex-determination mechanism is debated. Specialist pollinators are the generic pollinator field, not beetle agents.',
    '[S] Juvenile period of 5 years and a 120-day pollination-to-fertilization interval chosen for playability; cycads take many years to cone.',
  ],
});

/** Dioecious, wind-pollinated Ginkgo with motile sperm and a fleshy seed coat. */
export const ginkgo = seedPlantTemplate({
  id: 'ginkgo', clade: 'gymnosperm', label: 'Ginkgo (gymnosperm)', color: '#f08c00',
  modeledOn: 'Ginkgo biloba-like dioecious tree (the only living ginkgophyte); test organism, not the species',
  sexSystem: 'dioecious', sexSystemLabel: 'dioecious (pollen-strobilus trees and ovule-bearing trees)',
  vector: 'wind', delivery: 'pollenTubeMotileSperm', fertilization: 'single', nutritive: 'femaleGametophyte',
  organs: 'pollen strobili (male trees) and paired ovules on stalks (female trees)', seedDescription: 'Naked seed with a fleshy, foul-smelling outer seed coat.',
  juvenileLabel: 'Juvenile tree', adultLabel: 'Reproductive tree', adultDescription: 'Reproductive tree bearing either pollen strobili or ovules.',
  founderBiomass_gC: 800,
  physiology: {
    seed: seedPhys(730, -20),
    seedling: phys({ maxGain_gC_m2_d: 4.5, sla_m2_gC: 0.014, maxBiomass_gC: 5, resp_d: 0.004, hMax_m: 0.2, tBase_C: 5, tOpt_C: 20, wilt: 0.2, frostKill_C: -20, baseHazard_d: 0.002, maxAge_d: 1095 }),
    juvenile: phys({ maxGain_gC_m2_d: 4.5, sla_m2_gC: 0.009, maxBiomass_gC: 300, resp_d: 0.0025, hMax_m: 2.5, tBase_C: 5, tOpt_C: 20, wilt: 0.12, frostKill_C: -30, baseHazard_d: 0.0004, maxAge_d: 9125 }),
    adult: phys({ maxGain_gC_m2_d: 4.5, sla_m2_gC: 0.003, maxBiomass_gC: 2000, resp_d: 0.0012, hMax_m: 7, tBase_C: 5, tOpt_C: 20, wilt: 0.1, frostKill_C: -35, baseHazard_d: 0.0001, maxAge_d: 182500 }),
  },
  params: {
    juvenilePeriod_d: 2190, reproductiveMinBiomass_gC: 40, coneDay: 20, pollinationWindow_d: 25,
    maxOvulesPerYear: 30, biomassPerOvule_gC: 30, ovuleCost_gC: 0.1,
    pollenUnitsPerYear: 600000, pollenKernelMean_m: 25, pollenCaptureRate: 1e-4, pollenCloudRadius_cells: 4,
    pollinationToFertilization_d: 120, seedMaturation_d: 50, seedKernelMean_m: 4, seedWindBiased: 0, seedReserve_gC: 0.3,
    chillDaysRequired: 40, germinationLastDay: 120,
  },
  notes: [
    ...GYMNO_SHARED,
    '[E] Ginkgo is dioecious and wind-pollinated; a pollination drop captures pollen.',
    '[E] Like cycads, Ginkgo has a haustorial pollen tube that releases motile multiflagellate sperm inside the ovule, discovered by Hirase (1896); fertilization follows pollination by about four months.',
    '[E] The outer seed coat is fleshy; seeds fall near the tree.',
    '[A] Sex is set by an XY locus (male XY); molecular work suggests XY in Ginkgo, simplified here to one locus.',
    '[S] Juvenile period of 6 years for playability (decades in nature).',
  ],
});

/** Dioecious, wind-pollinated Ephedra with gnetalean second fertilization. */
export const ephedra = seedPlantTemplate({
  id: 'ephedra', clade: 'gymnosperm', label: 'Joint-fir (Ephedra, gnetophyte)', color: '#a61e4d',
  modeledOn: 'a dioecious Ephedra shrub of dry open ground; test organism, not a species',
  sexSystem: 'dioecious', sexSystemLabel: 'dioecious (pollen-cone and seed-cone shrubs)',
  vector: 'wind', delivery: 'pollenTubeSiphonogamy', fertilization: 'single', gnetalean: true, nutritive: 'femaleGametophyte',
  organs: 'compound pollen cones and seed cones with fleshy bracts', seedDescription: 'Seed enclosed by fleshy bracts, eaten and dispersed by birds.',
  juvenileLabel: 'Juvenile shrub', adultLabel: 'Coning shrub', adultDescription: 'Green-stemmed shrub with tiny scale leaves, bearing pollen or seed cones.', adultGlyph: 'square',
  founderBiomass_gC: 120,
  physiology: {
    seed: seedPhys(1095),
    seedling: phys({ maxGain_gC_m2_d: 4, sla_m2_gC: 0.012, maxBiomass_gC: 2, resp_d: 0.004, hMax_m: 0.1, tBase_C: 5, tOpt_C: 24, wilt: 0.08, frostKill_C: -18, baseHazard_d: 0.002, maxAge_d: 1095 }),
    juvenile: phys({ maxGain_gC_m2_d: 4, sla_m2_gC: 0.008, maxBiomass_gC: 60, resp_d: 0.003, hMax_m: 0.5, tBase_C: 5, tOpt_C: 24, wilt: 0.05, frostKill_C: -25, baseHazard_d: 0.0005, maxAge_d: 5475 }),
    adult: phys({ maxGain_gC_m2_d: 4, sla_m2_gC: 0.005, maxBiomass_gC: 250, resp_d: 0.0018, hMax_m: 1, tBase_C: 5, tOpt_C: 24, wilt: 0.04, frostKill_C: -30, baseHazard_d: 0.0002, maxAge_d: 18250 }),
  },
  params: {
    juvenilePeriod_d: 1095, reproductiveMinBiomass_gC: 15, coneDay: 40, pollinationWindow_d: 25,
    maxOvulesPerYear: 16, biomassPerOvule_gC: 6, ovuleCost_gC: 0.04,
    pollenUnitsPerYear: 300000, pollenKernelMean_m: 15, pollenCaptureRate: 1.5e-4, pollenCloudRadius_cells: 4,
    pollinationToFertilization_d: 10, seedMaturation_d: 70, seedKernelMean_m: 10, seedWindBiased: 0, seedReserve_gC: 0.03,
    chillDaysRequired: 20, germinationLastDay: 110, germinationMinMoisture: 0.2,
    secondFertilizationProb: 0.9,
  },
  notes: [
    ...GYMNO_SHARED,
    '[E] Gnetophytes (Ephedra, Gnetum, Welwitschia) are a distinct gymnosperm lineage; Ephedra is mostly dioecious.',
    '[E] Ephedra pollination is mainly by wind with a pollination drop; insect visits are recorded in some species (Bolinder et al. 2016).',
    '[E] In Ephedra the second sperm of the pollen tube regularly fuses with the ventral canal nucleus, forming a second diploid zygote that usually aborts: a double fertilization that makes no endosperm (Friedman 1990).',
    '[A] The extra zygote is counted on the ovule and seed (extraEmbryos) but never develops; nutritive tissue stays the haploid female gametophyte.',
    '[S] Pollination-to-fertilization interval of 10 days and a 3-year juvenile period chosen for playability.',
  ],
});

export const GYMNOSPERMS = [conifer, cycad, ginkgo, ephedra];
