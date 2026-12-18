/**
 * Bryophyte starter: a dioicous moss (test organism loosely modeled on acrocarpous Bryopsida).
 *
 * Life cycle [E]: haploid spore -> protonema -> leafy gametophore (dominant, long-lived, free-living,
 * photosynthetic, P/2) -> antheridia (male) or archegonia (female) by mitosis -> flagellated sperm
 * swims through a water film -> diploid sporophyte (P) that stays attached to and nutritionally
 * dependent on the maternal gametophore -> capsule -> meiosis -> spores. The sporophyte dies when
 * spent; the gametophore persists. Sex is set by a U/V sex-determining region that segregates 1:1
 * at meiosis (dioicy, about 57% of mosses). Clonal spread by fragmentation.
 * Simplified [A]: one sporophyte per female gametophore at a time; gametangia in a late-summer to
 * autumn window; capsules mature in spring; sperm transfer only within a 1 m cell.
 */
import type { Ctx } from '../core/context';
import type { Individual } from '../core/types';
import type { LifeCycleTemplate } from './types';
import { phys, shiftedDay, reproMultiplier, germinateGametophytes, moisture } from './common';
import { createIndividual, daysInStage, kill, setStage, freeSlots } from '../organisms/individual';
import { randomGenome, sexAllele, mitoticCopy } from '../genetics/genome';
import { releaseCohort } from '../reproduction/propagules';
import { recordZygote } from '../speciation/lineages';
import { neighbourhood } from '../environment/world';
import { isHydrated } from '../ecology/physiology';
import { count } from '../core/events';

const P = {
  protonemaActiveDays: 25,
  gametangiaStartDay: 150,
  gametangiaEndDay: 300,
  gametangiaMinBiomass_gC: 0.2,
  sporophyteMinDays: 120,
  capsuleRipeningDays: 20,
  sporesPerCapsule: 150000,
  sporeKernelMean_m: 10,
  sporeGerminationRate_d: 3e-6,
  fragmentationRate_d: 0.001,
  fragmentMinBiomass_gC: 1,
  /** Crowding [A]: at most this many moss gametophytes (protonemata included) per cell. */
  maxPerCell: 2,
};

function mossInCell(ctx: Ctx, cell: number): number {
  let n = 0;
  for (const m of ctx.byCell.get(cell) ?? []) if (m.alive && m.templateId === 'moss' && m.phase === 'gametophyte') n++;
  return n;
}

function sexFromGenome(g: Individual['genome']): Individual['reproduction']['sex'] {
  return sexAllele(g) === 0 ? 'female' : 'male';
}

export const moss: LifeCycleTemplate = {
  id: 'moss',
  clade: 'bryophyte',
  label: 'Moss (bryophyte)',
  modeledOn: 'a dioicous acrocarpous moss (Bryopsida); test organism, not a species',
  color: '#2f9e44',
  dominantPhase: 'gametophyte',
  sporeSystem: 'homosporous',
  seedHabit: false,
  maleGameteDelivery: 'waterFilmSperm',
  fertilization: 'single',
  sexSystem: 'dioicous (U/V sex chromosomes, 1:1 at meiosis)',
  cohortKinds: ['spore'],
  defaultParams: P,
  notes: [
    '[E] The haploid gametophyte is the dominant, free-living, photosynthetic phase.',
    '[E] The diploid sporophyte stays attached to the maternal gametophyte and depends on it for water and nutrients; it dies if the host dies.',
    '[E] Flagellated sperm need free water; this is not pollination and not hydrophily.',
    '[E] Dioicous mosses segregate U (female) and V (male) sex chromosomes 1:1 at meiosis (Božović et al. 2024).',
    '[A] One sporophyte per female gametophore at a time; sperm transfer only within one 1 m cell.',
  ],
  stages: [
    { id: 'protonema', label: 'Protonema', phase: 'gametophyte', ploidy: 'P/2', lifestyle: 'freeLiving', photosynthetic: true, poikilohydric: true, slot: 'small', glyph: 'dot',
      description: 'Filamentous juvenile gametophyte grown from a spore.',
      physiology: phys({ maxGain_gC_m2_d: 1.5, sla_m2_gC: 0.05, maxBiomass_gC: 0.05, resp_d: 0.01, hMax_m: 0.002, tBase_C: 2, tOpt_C: 18, desiccationTolerance_d: 20, frostKill_C: -15, baseHazard_d: 0.003, maxAge_d: 365 }) },
    { id: 'gametophore', label: 'Gametophore', phase: 'gametophyte', ploidy: 'P/2', lifestyle: 'freeLiving', photosynthetic: true, poikilohydric: true, slot: 'small', glyph: 'ring',
      description: 'Leafy shoot; the long-lived dominant phase. Bears antheridia or archegonia.',
      physiology: phys({ maxGain_gC_m2_d: 2, sla_m2_gC: 0.05, maxBiomass_gC: 2, resp_d: 0.008, hMax_m: 0.04, tBase_C: 0, tOpt_C: 16, desiccationTolerance_d: 120, frostKill_C: -30, baseHazard_d: 0.0002, maxAge_d: 7300 }) },
    { id: 'sporophyte', label: 'Sporophyte (attached)', phase: 'sporophyte', ploidy: 'P', lifestyle: 'attached', photosynthetic: false, poikilohydric: false, slot: 'none', glyph: 'stalk',
      description: 'Seta and developing capsule, attached to and fed by the maternal gametophore.',
      physiology: phys({ maxBiomass_gC: 0.01, resp_d: 0.01, hMax_m: 0.03, frostKill_C: -30, baseHazard_d: 0.001, maxAge_d: 400 }) },
    { id: 'capsule', label: 'Ripe capsule', phase: 'sporophyte', ploidy: 'P', lifestyle: 'attached', photosynthetic: false, poikilohydric: false, slot: 'none', glyph: 'stalk',
      description: 'Mature capsule; meiosis in the capsule makes haploid spores, then the sporophyte dies.',
      physiology: phys({ maxBiomass_gC: 0.01, resp_d: 0.01, hMax_m: 0.03, frostKill_C: -30, baseHazard_d: 0.001, maxAge_d: 400 }) },
  ],
  transitions: [
    { from: 'cohort:spore', to: 'protonema', action: 'germinate', note: 'Spore germinates when hydrated and above 4 degC.' },
    { from: 'protonema', to: 'gametophore', action: 'grow', note: 'Buds form gametophores after enough active days.' },
    { from: 'gametophore', to: 'gametophore', action: 'clonal', note: 'Fragmentation makes a ramet with the same genome.' },
    { from: 'gametophore', to: 'gametes', action: 'mitoticGametogenesis', note: 'Antheridia or archegonia mature by mitosis (late summer to autumn).' },
    { from: 'gametophore', to: 'sporophyte', action: 'syngamy', note: 'Sperm swims through the water film to the egg; the zygote grows attached to the female.' },
    { from: 'sporophyte', to: 'capsule', action: 'grow', note: 'Capsule ripens in spring after overwintering.' },
    { from: 'capsule', to: 'cohort:spore', action: 'meiosis', note: 'Meiosis in the capsule; spores released by wind.' },
    { from: 'capsule', to: 'dead', action: 'die', note: 'The spent sporophyte dies; the gametophore lives on.' },
  ],

  /** A founder is a small turf: four gametophores (separate genets) of both sexes in one cell. */
  makeFounder(ctx: Ctx, cell: number) {
    const rng = ctx.rng('founders');
    const first = rng.int(2);
    for (let i = 0; i < 4; i++) {
      const genome = randomGenome(rng, 1, [(first + i) % 2]);
      createIndividual(ctx, {
        templateId: 'moss', lineageId: ctx.state.lineages.find((l) => l.templateId === 'moss')!.id, stage: 'gametophore', genome, cell,
        motherId: null, fatherId: null, originEvent: 'founder', carbon_gC: 0.2, biomass_gC: 0.5, generationIndex: 0, lineageZygoteTick: null,
        sex: sexFromGenome(genome), via: 'founder',
      });
    }
  },

  develop(ctx, ind) {
    const tp = ctx.tp('moss');
    if (ind.stage === 'protonema') {
      if (ind.activeDays >= tp.protonemaActiveDays) {
        ind.size.biomass_gC = Math.max(ind.size.biomass_gC, 0.02);
        setStage(ctx, ind, 'gametophore', 'grow');
      }
    } else if (ind.stage === 'gametophore') {
      const d = shiftedDay(ctx, ind);
      const inWindow = d >= tp.gametangiaStartDay && d < tp.gametangiaEndDay;
      if (inWindow && !ind.reproduction.gametangiaMature && ind.size.biomass_gC >= tp.gametangiaMinBiomass_gC && !ind.health.dormant) {
        ind.reproduction.gametangiaMature = true;
        count(ctx.state, 'gametangia:moss');
      } else if (!inWindow) ind.reproduction.gametangiaMature = false;
    } else if (ind.stage === 'sporophyte') {
      if (daysInStage(ctx, ind) >= tp.sporophyteMinDays && ctx.cal.dayOfYear < 120) setStage(ctx, ind, 'capsule', 'grow');
    }
  },

  reproduce(ctx, ind) {
    const tp = ctx.tp('moss');
    if (ind.stage === 'capsule' && daysInStage(ctx, ind) >= tp.capsuleRipeningDays) {
      releaseCohort(ctx, ind, 'spore', tp.sporesPerCapsule * reproMultiplier(ind), tp.sporeKernelMean_m, true);
      ind.reproduction.lastReleaseTick = ctx.state.tick;
      kill(ctx, ind, 'sporophyteSpent');
    } else if (ind.stage === 'gametophore' && ind.size.biomass_gC >= tp.fragmentMinBiomass_gC && !ind.health.dormant) {
      const rng = ctx.rng('clonal');
      if (!rng.chance(tp.fragmentationRate_d)) return;
      const cells = neighbourhood(ctx.state.world, ind.cell).filter((c) => freeSlots(ctx, c, 'small') > 0 && mossInCell(ctx, c) < tp.maxPerCell);
      if (cells.length === 0) return;
      const dest = rng.pick(cells);
      const p = ctx.state.params;
      ind.size.biomass_gC -= 0.2;
      createIndividual(ctx, {
        templateId: 'moss', lineageId: ind.lineageId, genetId: ind.genetId, stage: 'gametophore',
        genome: mitoticCopy(ind.genome, rng, p.mutationRatePerLocus / 100, p.mutationEffectSD), cell: dest,
        motherId: ind.id, fatherId: null, originEvent: 'clonal', carbon_gC: 0.02, biomass_gC: 0.2,
        generationIndex: ind.generationIndex, lineageZygoteTick: ind.lineageZygoteTick, sex: ind.reproduction.sex, via: 'clonal',
      });
    }
  },

  establish(ctx, cohort) {
    const tp = ctx.tp('moss');
    if (cohort.kind !== 'spore') return;
    const L = ctx.state.world.layers;
    const wet = L.film[cohort.cell] > 0.15 || moisture(ctx, cohort.cell) > 0.55;
    if (!wet || ctx.state.weather.tmean_C < 4) return;
    const room = tp.maxPerCell - mossInCell(ctx, cohort.cell);
    if (room <= 0) return;
    germinateGametophytes(ctx, cohort, cohort.count * tp.sporeGerminationRate_d, room, (g) => ({
      stage: 'protonema', carbon_gC: 0.0005, biomass_gC: 0.003, sex: sexFromGenome(g),
    }));
  },

  isReceptiveFemale(_ctx, ind) {
    return ind.stage === 'gametophore' && ind.reproduction.sex === 'female' && ind.reproduction.gametangiaMature && ind.reproduction.attachedCount === 0;
  },
  isSpermSource(ctx, ind) {
    return ind.stage === 'gametophore' && ind.reproduction.sex === 'male' && ind.reproduction.gametangiaMature && isHydrated(ctx, ind);
  },
  onSyngamy(ctx, mother, father, zygote) {
    const gen = recordZygote(ctx.state, mother, ctx.state.tick);
    createIndividual(ctx, {
      templateId: 'moss', lineageId: mother.lineageId, stage: 'sporophyte', genome: zygote, cell: mother.cell,
      motherId: mother.id, fatherId: father.id, originEvent: 'syngamy', hostId: mother.id,
      carbon_gC: 0.0005, biomass_gC: 0.001, generationIndex: gen.generationIndex, lineageZygoteTick: gen.lineageZygoteTick,
      pos: [mother.pos[0], mother.pos[1]], via: 'syngamy',
    });
  },
};
