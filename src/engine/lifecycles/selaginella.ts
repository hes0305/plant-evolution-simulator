/**
 * Lycophyte starter: a heterosporous spikemoss (test organism loosely modeled on Selaginella).
 *
 * Life cycle [E]: the vascular sporophyte (P) is dominant; strobili bear microsporangia and
 * megasporangia; meiosis gives microspores (P/2) and megaspores (P/2). Both develop into endosporic
 * gametophytes that stay inside the spore wall and live on stored reserves: the male makes sperm,
 * the female exposes archegonia when the wall cracks. Sperm swim through a water film. The young
 * sporophyte grows from the female gametophyte, then becomes free-living.
 * Simplified [A]: megaspores disperse about 0.5 m (mostly within the parent's cell), microspores
 * about 1.5 m; one young sporophyte per megagametophyte; the megagametophyte dies once its sporophyte
 * is independent; one spore release per year in summer.
 */
import type { LifeCycleTemplate } from './types';
import { phys, shiftedDay, reproMultiplier, germinateGametophytes, moisture } from './common';
import { createIndividual, daysInStage, kill, setStage, freeSlots, ageDays } from '../organisms/individual';
import { randomGenome, mitoticCopy } from '../genetics/genome';
import { releaseCohort } from '../reproduction/propagules';
import { recordZygote } from '../speciation/lineages';
import { neighbourhood } from '../environment/world';
import { count } from '../core/events';

const P = {
  microGametophyteMaturation_d: 14,
  megaGametophyteMaturation_d: 21,
  youngSporophyteIndependence_d: 30,
  maturityMinAge_d: 300,
  maturityMinBiomass_gC: 1.2,
  releaseStartDay: 140,
  releaseEndDay: 210,
  microsporesPerYear: 4000,
  megasporesPerYear: 80,
  microsporeKernelMean_m: 1.5,
  megasporeKernelMean_m: 0.5,
  microsporeGermination_d: 0.0002,
  megasporeGermination_d: 0.02,
  megasporeReserve_gC: 0.01,
  rhizomeRate_d: 0.001,
};

const sporoPhys = (maxB: number, h: number, hazard: number, maxAge: number) => phys({
  maxGain_gC_m2_d: 3, sla_m2_gC: 0.04, maxBiomass_gC: maxB, resp_d: 0.008, hMax_m: h, tBase_C: 4, tOpt_C: 20,
  wilt: 0.25, frostKill_C: -18, baseHazard_d: hazard, maxAge_d: maxAge,
});

export const selaginella: LifeCycleTemplate = {
  id: 'selaginella',
  clade: 'lycophyte',
  label: 'Spikemoss (lycophyte)',
  modeledOn: 'a heterosporous spikemoss (Selaginellaceae); test organism, not a species',
  color: '#1c7ed6',
  dominantPhase: 'sporophyte',
  sporeSystem: 'heterosporous',
  seedHabit: false,
  maleGameteDelivery: 'waterFilmSperm',
  fertilization: 'single',
  sexSystem: 'gametophyte sex set by spore size (microspore male, megaspore female)',
  cohortKinds: ['microspore', 'megaspore'],
  defaultParams: P,
  notes: [
    '[E] Heterospory: microspores give male and megaspores give female gametophytes (Selaginellaceae, Isoetaceae; PPG I 2016).',
    '[E] Gametophytes are endosporic: they develop inside the spore wall on stored reserves, not by photosynthesis.',
    '[E] Fertilization needs free water for flagellated sperm.',
    '[A] Megaspores fall within about 0.5 m of the parent; microspores travel about 1.5 m.',
    'Not modeled yet: homosporous Lycopodiaceae with subterranean mycorrhizal gametophytes (Prompt 3).',
  ],
  stages: [
    { id: 'microgametophyte', label: 'Male gametophyte (endosporic)', phase: 'gametophyte', ploidy: 'P/2', lifestyle: 'endosporic', photosynthetic: false, poikilohydric: false, slot: 'small', glyph: 'cross',
      description: 'Develops inside the microspore wall; makes flagellated sperm.',
      physiology: phys({ maxBiomass_gC: 0.001, resp_d: 0.01, tBase_C: 4, frostKill_C: -20, baseHazard_d: 0.002, maxAge_d: 120 }) },
    { id: 'megagametophyte', label: 'Female gametophyte (endosporic)', phase: 'gametophyte', ploidy: 'P/2', lifestyle: 'endosporic', photosynthetic: false, poikilohydric: false, slot: 'small', glyph: 'ring',
      description: 'Develops inside the megaspore on its reserves; archegonia exposed when the wall cracks.',
      physiology: phys({ maxBiomass_gC: 0.002, resp_d: 0.01, tBase_C: 4, frostKill_C: -20, baseHazard_d: 0.002, maxAge_d: 240 }) },
    { id: 'youngSporophyte', label: 'Young sporophyte (attached)', phase: 'sporophyte', ploidy: 'P', lifestyle: 'attached', photosynthetic: true, poikilohydric: false, slot: 'none', glyph: 'stalk',
      description: 'Embryo and first shoot, still fed by the megagametophyte.',
      physiology: phys({ maxGain_gC_m2_d: 2, sla_m2_gC: 0.02, maxBiomass_gC: 0.05, resp_d: 0.01, hMax_m: 0.01, tBase_C: 4, frostKill_C: -10, baseHazard_d: 0.002, maxAge_d: 200 }) },
    { id: 'juvenileSporophyte', label: 'Juvenile sporophyte', phase: 'sporophyte', ploidy: 'P', lifestyle: 'freeLiving', photosynthetic: true, poikilohydric: false, slot: 'large', glyph: 'triangle',
      description: 'Free-living vascular sporophyte with microphylls and roots, not yet fertile.',
      physiology: sporoPhys(3, 0.05, 0.001, 3650) },
    { id: 'sporophyte', label: 'Fertile sporophyte (strobili)', phase: 'sporophyte', ploidy: 'P', lifestyle: 'freeLiving', photosynthetic: true, poikilohydric: false, slot: 'large', glyph: 'star',
      description: 'Mature sporophyte bearing strobili with micro- and megasporangia.',
      physiology: sporoPhys(8, 0.1, 0.0004, 5475) },
  ],
  transitions: [
    { from: 'cohort:microspore', to: 'microgametophyte', action: 'germinate', note: 'Microspore develops a male gametophyte inside its wall.' },
    { from: 'cohort:megaspore', to: 'megagametophyte', action: 'germinate', note: 'Megaspore develops a female gametophyte on its reserves.' },
    { from: 'microgametophyte', to: 'gametes', action: 'mitoticGametogenesis', note: 'Antheridium makes sperm by mitosis.' },
    { from: 'megagametophyte', to: 'gametes', action: 'mitoticGametogenesis', note: 'Archegonia make eggs by mitosis.' },
    { from: 'megagametophyte', to: 'youngSporophyte', action: 'syngamy', note: 'Sperm swims to the archegonium in a water film.' },
    { from: 'youngSporophyte', to: 'juvenileSporophyte', action: 'independence', note: 'Roots and microphylls established; the megagametophyte is spent.' },
    { from: 'juvenileSporophyte', to: 'sporophyte', action: 'grow', note: 'Reaches reproductive size and age.' },
    { from: 'sporophyte', to: 'cohort:microspore', action: 'meiosis', note: 'Meiosis in microsporangia.' },
    { from: 'sporophyte', to: 'cohort:megaspore', action: 'meiosis', note: 'Meiosis in megasporangia; usually one functional tetrad per sporangium.' },
    { from: 'sporophyte', to: 'juvenileSporophyte', action: 'clonal', note: 'Rhizome or rooting stem makes a ramet.' },
  ],

  makeFounder(ctx, cell) {
    const rng = ctx.rng('founders');
    createIndividual(ctx, {
      templateId: 'selaginella', lineageId: ctx.state.lineages.find((l) => l.templateId === 'selaginella')!.id, stage: 'sporophyte',
      genome: randomGenome(rng, 2), cell, motherId: null, fatherId: null, originEvent: 'founder', carbon_gC: 1, biomass_gC: 3,
      generationIndex: 0, lineageZygoteTick: null, via: 'founder',
    });
  },

  develop(ctx, ind) {
    const tp = ctx.tp('selaginella');
    if (ind.stage === 'microgametophyte') {
      if (!ind.reproduction.gametangiaMature && ind.activeDays >= tp.microGametophyteMaturation_d) { ind.reproduction.gametangiaMature = true; count(ctx.state, 'gametangia:selaginella:male'); }
    } else if (ind.stage === 'megagametophyte') {
      if (!ind.reproduction.gametangiaMature && ind.activeDays >= tp.megaGametophyteMaturation_d) { ind.reproduction.gametangiaMature = true; count(ctx.state, 'gametangia:selaginella:female'); }
    } else if (ind.stage === 'youngSporophyte') {
      if (daysInStage(ctx, ind) < tp.youngSporophyteIndependence_d) return;
      if (freeSlots(ctx, ind.cell, 'large') <= 0) { if (daysInStage(ctx, ind) > 90) kill(ctx, ind, 'noEstablishmentSpace'); return; }
      const host = ind.hostId !== null ? ctx.byId.get(ind.hostId) : undefined;
      ind.hostId = null;
      if (host) { host.reproduction.attachedCount = Math.max(0, host.reproduction.attachedCount - 1); kill(ctx, host, 'spentAfterSporophyteIndependence'); }
      ind.size.biomass_gC = Math.max(ind.size.biomass_gC, 0.03);
      ind.resources.carbon_gC = Math.max(ind.resources.carbon_gC, 0.01);
      setStage(ctx, ind, 'juvenileSporophyte', 'independence');
    } else if (ind.stage === 'juvenileSporophyte') {
      if (ageDays(ctx, ind) >= tp.maturityMinAge_d && ind.size.biomass_gC >= tp.maturityMinBiomass_gC) setStage(ctx, ind, 'sporophyte', 'grow');
    }
  },

  reproduce(ctx, ind) {
    if (ind.stage !== 'sporophyte') return;
    const tp = ctx.tp('selaginella');
    const d = shiftedDay(ctx, ind);
    const releasedThisYear = ind.reproduction.lastReleaseTick >= 0 && ctx.state.tick - ind.reproduction.lastReleaseTick < 300;
    if (d >= tp.releaseStartDay && d < tp.releaseEndDay && !releasedThisYear && ind.resources.carbon_gC >= 0.15) {
      const m = reproMultiplier(ind) * Math.min(1, ind.size.biomass_gC / 4);
      releaseCohort(ctx, ind, 'microspore', tp.microsporesPerYear * m, tp.microsporeKernelMean_m, true);
      releaseCohort(ctx, ind, 'megaspore', tp.megasporesPerYear * m, tp.megasporeKernelMean_m, false);
      ind.resources.carbon_gC -= 0.1;
      ind.reproduction.lastReleaseTick = ctx.state.tick;
    }
    const rng = ctx.rng('clonal');
    if (ind.size.biomass_gC > 4 && rng.chance(tp.rhizomeRate_d)) {
      const cells = neighbourhood(ctx.state.world, ind.cell).filter((c) => freeSlots(ctx, c, 'large') > 0);
      if (cells.length === 0) return;
      const p = ctx.state.params;
      ind.size.biomass_gC -= 0.5;
      createIndividual(ctx, {
        templateId: 'selaginella', lineageId: ind.lineageId, genetId: ind.genetId, stage: 'juvenileSporophyte',
        genome: mitoticCopy(ind.genome, rng, p.mutationRatePerLocus / 100, p.mutationEffectSD), cell: rng.pick(cells),
        motherId: ind.id, fatherId: null, originEvent: 'clonal', carbon_gC: 0.1, biomass_gC: 0.5,
        generationIndex: ind.generationIndex, lineageZygoteTick: ind.lineageZygoteTick, via: 'clonal',
      });
    }
  },

  establish(ctx, cohort) {
    const tp = ctx.tp('selaginella');
    const L = ctx.state.world.layers;
    const moist = L.film[cohort.cell] > 0.15 || moisture(ctx, cohort.cell) > 0.35;
    if (!moist || ctx.state.weather.tmean_C < 6) return;
    if (cohort.kind === 'microspore') {
      germinateGametophytes(ctx, cohort, cohort.count * tp.microsporeGermination_d, 2, () => ({ stage: 'microgametophyte', carbon_gC: 0.0015, biomass_gC: 0.001, sex: 'male' }));
    } else if (cohort.kind === 'megaspore') {
      germinateGametophytes(ctx, cohort, cohort.count * tp.megasporeGermination_d, 2, () => ({ stage: 'megagametophyte', carbon_gC: tp.megasporeReserve_gC, biomass_gC: 0.002, sex: 'female' }));
    }
  },

  isReceptiveFemale(_ctx, ind) {
    return ind.stage === 'megagametophyte' && ind.reproduction.gametangiaMature && ind.reproduction.attachedCount === 0;
  },
  isSpermSource(_ctx, ind) {
    return ind.stage === 'microgametophyte' && ind.reproduction.gametangiaMature;
  },
  onSyngamy(ctx, mother, father, zygote) {
    const gen = recordZygote(ctx.state, mother, ctx.state.tick);
    createIndividual(ctx, {
      templateId: 'selaginella', lineageId: mother.lineageId, stage: 'youngSporophyte', genome: zygote, cell: mother.cell,
      motherId: mother.id, fatherId: father.id, originEvent: 'syngamy', hostId: mother.id, carbon_gC: 0.002, biomass_gC: 0.003,
      generationIndex: gen.generationIndex, lineageZygoteTick: gen.lineageZygoteTick, pos: [mother.pos[0], mother.pos[1]], via: 'syngamy',
    });
  },
};
