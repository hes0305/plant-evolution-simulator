/**
 * Fern starter: a homosporous leptosporangiate fern (test organism loosely modeled on Polypodiidae).
 *
 * Life cycle [E]: the vascular sporophyte (P) is dominant and long-lived; sori of sporangia release
 * spores by meiosis; a spore grows into a free-living, photosynthetic, heart-shaped prothallus (P/2);
 * antheridia and archegonia make gametes by mitosis; flagellated sperm swim in a water film; the
 * young sporophyte grows attached to the prothallus, which then usually dies.
 * Sex expression [E, Atallah and Banks 2015]: established gametophytes secrete antheridiogen, which
 * makes younger neighbours male. Modeled [A] as: a prothallus maturing in a cell that already holds
 * a mature bisexual prothallus becomes male; otherwise it becomes bisexual (and can self-fertilize:
 * intragametophytic selfing gives a sporophyte homozygous at every locus).
 */
import type { LifeCycleTemplate } from './types';
import { phys, shiftedDay, reproMultiplier, germinateGametophytes, moisture, cellsOfMembers } from './common';
import { createIndividual, daysInStage, kill, setStage, freeSlots, ageDays } from '../organisms/individual';
import { randomGenome, mitoticCopy } from '../genetics/genome';
import { releaseCohort } from '../reproduction/propagules';
import { recordZygote } from '../speciation/lineages';
import { neighbourhood } from '../environment/world';
import { isHydrated } from '../ecology/physiology';
import { count } from '../core/events';

const P = {
  prothallusMaturation_activeDays: 35,
  youngSporophyteIndependence_d: 45,
  maturityMinAge_d: 730,
  maturityMinBiomass_gC: 6,
  releaseStartDay: 120,
  releaseEndDay: 200,
  sporesPerYear: 300000,
  sporeKernelMean_m: 15,
  sporeGermination_d: 2e-6,
  rhizomeRate_d: 0.0008,
};

const sporoPhys = (maxB: number, h: number, hazard: number, maxAge: number) => phys({
  maxGain_gC_m2_d: 4, sla_m2_gC: 0.02, maxBiomass_gC: maxB, resp_d: 0.006, hMax_m: h, tBase_C: 5, tOpt_C: 20,
  wilt: 0.22, frostKill_C: -22, baseHazard_d: hazard, maxAge_d: maxAge,
});

export const fern: LifeCycleTemplate = {
  id: 'fern',
  clade: 'fern',
  label: 'Fern (homosporous)',
  modeledOn: 'a homosporous leptosporangiate fern (Polypodiidae); test organism, not a species',
  color: '#0ca678',
  dominantPhase: 'sporophyte',
  sporeSystem: 'homosporous',
  seedHabit: false,
  maleGameteDelivery: 'waterFilmSperm',
  fertilization: 'single',
  sexSystem: 'gametophyte sex by antheridiogen response (bisexual or male)',
  cohortKinds: ['spore'],
  defaultParams: P,
  notes: [
    '[E] Dominant vascular sporophyte; free-living photosynthetic gametophyte (prothallus).',
    '[E] Antheridiogen from established gametophytes makes younger neighbours male (Atallah and Banks 2015).',
    '[E] Intragametophytic selfing yields a sporophyte homozygous at every locus in one step.',
    '[E] Fertilization needs free water for flagellated sperm; the prothallus usually dies after its sporophyte establishes.',
    '[A] Antheridiogen is a same-cell rule here; a diffusing signal field comes with Prompt 3.',
  ],
  stages: [
    { id: 'prothallus', label: 'Prothallus (gametophyte)', phase: 'gametophyte', ploidy: 'P/2', lifestyle: 'freeLiving', photosynthetic: true, poikilohydric: true, slot: 'small', glyph: 'diamond',
      description: 'Free-living heart-shaped gametophyte; bisexual or male.',
      physiology: phys({ maxGain_gC_m2_d: 1.5, sla_m2_gC: 0.04, maxBiomass_gC: 0.05, resp_d: 0.01, hMax_m: 0.003, tBase_C: 4, tOpt_C: 20, desiccationTolerance_d: 12, frostKill_C: -10, baseHazard_d: 0.003, maxAge_d: 400 }) },
    { id: 'youngSporophyte', label: 'Young sporophyte (attached)', phase: 'sporophyte', ploidy: 'P', lifestyle: 'attached', photosynthetic: true, poikilohydric: false, slot: 'none', glyph: 'stalk',
      description: 'First fronds and root, still attached to the prothallus.',
      physiology: phys({ maxGain_gC_m2_d: 2.5, sla_m2_gC: 0.02, maxBiomass_gC: 0.08, resp_d: 0.01, hMax_m: 0.02, tBase_C: 5, frostKill_C: -10, baseHazard_d: 0.002, maxAge_d: 200 }) },
    { id: 'juvenileSporophyte', label: 'Juvenile sporophyte', phase: 'sporophyte', ploidy: 'P', lifestyle: 'freeLiving', photosynthetic: true, poikilohydric: false, slot: 'large', glyph: 'triangle',
      description: 'Free-living fern, not yet fertile.',
      physiology: sporoPhys(15, 0.4, 0.0008, 7300) },
    { id: 'sporophyte', label: 'Fertile sporophyte (sori)', phase: 'sporophyte', ploidy: 'P', lifestyle: 'freeLiving', photosynthetic: true, poikilohydric: false, slot: 'large', glyph: 'star',
      description: 'Mature fern bearing sori of sporangia.',
      physiology: sporoPhys(40, 0.8, 0.0003, 10950) },
  ],
  transitions: [
    { from: 'cohort:spore', to: 'prothallus', action: 'germinate', note: 'Spore germinates on moist ground above 6 degC.' },
    { from: 'prothallus', to: 'gametes', action: 'mitoticGametogenesis', note: 'Antheridia and/or archegonia by mitosis; sex set by antheridiogen.' },
    { from: 'prothallus', to: 'youngSporophyte', action: 'syngamy', note: 'Sperm swims to an archegonium (outcrossing or intragametophytic selfing).' },
    { from: 'youngSporophyte', to: 'juvenileSporophyte', action: 'independence', note: 'Sporophyte becomes free-living; the prothallus dies.' },
    { from: 'juvenileSporophyte', to: 'sporophyte', action: 'grow', note: 'Reaches fertile size and age.' },
    { from: 'sporophyte', to: 'cohort:spore', action: 'meiosis', note: 'Meiosis in sporangia; annulus ejects spores to the wind.' },
    { from: 'sporophyte', to: 'juvenileSporophyte', action: 'clonal', note: 'Rhizome ramet.' },
  ],

  makeFounder(ctx, cell) {
    const rng = ctx.rng('founders');
    createIndividual(ctx, {
      templateId: 'fern', lineageId: ctx.state.lineages.find((l) => l.templateId === 'fern')!.id, stage: 'sporophyte',
      genome: randomGenome(rng, 2), cell, motherId: null, fatherId: null, originEvent: 'founder', carbon_gC: 3, biomass_gC: 12,
      generationIndex: 0, lineageZygoteTick: null, via: 'founder',
    });
  },

  develop(ctx, ind) {
    const tp = ctx.tp('fern');
    if (ind.stage === 'prothallus') {
      if (!ind.reproduction.gametangiaMature && ind.activeDays >= tp.prothallusMaturation_activeDays) {
        const antheridiogen = cellsOfMembers(ctx, ind.cell).some((m) => m.id !== ind.id && m.stage === 'prothallus' && m.reproduction.gametangiaMature && m.reproduction.sex === 'bisexual');
        ind.reproduction.sex = antheridiogen ? 'male' : 'bisexual';
        ind.reproduction.gametangiaMature = true;
        count(ctx.state, `gametangia:fern:${ind.reproduction.sex}`);
      }
    } else if (ind.stage === 'youngSporophyte') {
      if (daysInStage(ctx, ind) < tp.youngSporophyteIndependence_d) return;
      if (freeSlots(ctx, ind.cell, 'large') <= 0) { if (daysInStage(ctx, ind) > 120) kill(ctx, ind, 'noEstablishmentSpace'); return; }
      const host = ind.hostId !== null ? ctx.byId.get(ind.hostId) : undefined;
      ind.hostId = null;
      if (host) { host.reproduction.attachedCount = Math.max(0, host.reproduction.attachedCount - 1); kill(ctx, host, 'prothallusDiesAfterSporophyte'); }
      ind.size.biomass_gC = Math.max(ind.size.biomass_gC, 0.05);
      ind.resources.carbon_gC = Math.max(ind.resources.carbon_gC, 0.02);
      setStage(ctx, ind, 'juvenileSporophyte', 'independence');
    } else if (ind.stage === 'juvenileSporophyte') {
      if (ageDays(ctx, ind) >= tp.maturityMinAge_d && ind.size.biomass_gC >= tp.maturityMinBiomass_gC) setStage(ctx, ind, 'sporophyte', 'grow');
    }
  },

  reproduce(ctx, ind) {
    if (ind.stage !== 'sporophyte') return;
    const tp = ctx.tp('fern');
    const d = shiftedDay(ctx, ind);
    const releasedThisYear = ind.reproduction.lastReleaseTick >= 0 && ctx.state.tick - ind.reproduction.lastReleaseTick < 300;
    if (d >= tp.releaseStartDay && d < tp.releaseEndDay && !releasedThisYear && ind.resources.carbon_gC >= 0.5) {
      releaseCohort(ctx, ind, 'spore', tp.sporesPerYear * reproMultiplier(ind) * Math.min(1, ind.size.biomass_gC / 20), tp.sporeKernelMean_m, true);
      ind.resources.carbon_gC -= 0.3;
      ind.reproduction.lastReleaseTick = ctx.state.tick;
    }
    const rng = ctx.rng('clonal');
    if (ind.size.biomass_gC > 20 && rng.chance(tp.rhizomeRate_d)) {
      const cells = neighbourhood(ctx.state.world, ind.cell).filter((c) => freeSlots(ctx, c, 'large') > 0);
      if (cells.length === 0) return;
      const p = ctx.state.params;
      ind.size.biomass_gC -= 2;
      createIndividual(ctx, {
        templateId: 'fern', lineageId: ind.lineageId, genetId: ind.genetId, stage: 'juvenileSporophyte',
        genome: mitoticCopy(ind.genome, rng, p.mutationRatePerLocus / 100, p.mutationEffectSD), cell: rng.pick(cells),
        motherId: ind.id, fatherId: null, originEvent: 'clonal', carbon_gC: 0.5, biomass_gC: 2,
        generationIndex: ind.generationIndex, lineageZygoteTick: ind.lineageZygoteTick, via: 'clonal',
      });
    }
  },

  establish(ctx, cohort) {
    if (cohort.kind !== 'spore') return;
    const tp = ctx.tp('fern');
    const L = ctx.state.world.layers;
    const wet = L.film[cohort.cell] > 0.15 || moisture(ctx, cohort.cell) > 0.5;
    if (!wet || ctx.state.weather.tmean_C < 6) return;
    const rate = L.substrate[cohort.cell] === 0 ? tp.sporeGermination_d : tp.sporeGermination_d / 2;
    germinateGametophytes(ctx, cohort, cohort.count * rate, 3, () => ({ stage: 'prothallus', carbon_gC: 0.0005, biomass_gC: 0.003 }));
  },

  isReceptiveFemale(_ctx, ind) {
    return ind.stage === 'prothallus' && ind.reproduction.sex === 'bisexual' && ind.reproduction.gametangiaMature && ind.reproduction.attachedCount === 0;
  },
  isSpermSource(ctx, ind) {
    return ind.stage === 'prothallus' && ind.reproduction.gametangiaMature && (ind.reproduction.sex === 'male' || ind.reproduction.sex === 'bisexual') && isHydrated(ctx, ind);
  },
  onSyngamy(ctx, mother, father, zygote) {
    const gen = recordZygote(ctx.state, mother, ctx.state.tick);
    createIndividual(ctx, {
      templateId: 'fern', lineageId: mother.lineageId, stage: 'youngSporophyte', genome: zygote, cell: mother.cell,
      motherId: mother.id, fatherId: father.id, originEvent: father.id === mother.id ? 'selfing' : 'syngamy', hostId: mother.id,
      carbon_gC: 0.003, biomass_gC: 0.004, generationIndex: gen.generationIndex, lineageZygoteTick: gen.lineageZygoteTick,
      pos: [mother.pos[0], mother.pos[1]], via: 'syngamy',
    });
  },
};
