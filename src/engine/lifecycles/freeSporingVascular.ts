/**
 * Free-sporing vascular plants: lycophytes and ferns (two separate lineages, PPG I 2016), built
 * from two shared factories because their spore systems differ, not their clade:
 *
 *  - homosporous(): one spore type; a free-living bisexual (or antheridiogen-male) gametophyte.
 *    Used by the leptosporangiate fern (green surface prothallus) and the clubmoss
 *    (Lycopodiaceae: subterranean, non-photosynthetic gametophyte fed by a mycorrhizal fungus,
 *    slow and long-lived; sperm swim through wet soil).
 *  - heterosporous(): microspores and megaspores; endosporic gametophytes living on spore reserves.
 *    Used by the spikemoss (Selaginellaceae) and the water fern (Marsileaceae-like, with sporocarps
 *    that wait in the bank until flooded).
 *
 * Shared [E]: dominant vascular sporophyte (P); meiosis in sporangia; gametophyte (P/2); antheridia
 * and archegonia by mitosis; flagellated sperm need free water; the zygote grows into a young
 * sporophyte attached to its gametophyte, then becomes free-living.
 */
import type { Ctx } from '../core/context';
import type { Clade, Individual, TemplateId } from '../core/types';
import type { LifeCycleTemplate, StageDef, StagePhysiology } from './types';
import { phys, shiftedDay, reproMultiplier, germinateGametophytes, moisture, cellsOfMembers, founderGenome , maturity, clonalRate, cellTemp } from './common';
import { createIndividual, daysInStage, kill, setStage, freeSlots, ageDays } from '../organisms/individual';
import { mitoticCopy } from '../genetics/genome';
import { releaseCohort } from '../reproduction/propagules';
import { recordZygote } from '../speciation/lineages';
import { neighbourhood } from '../environment/world';
import { isHydrated } from '../ecology/physiology';
import { count } from '../core/events';

interface SporophyteSpec {
  juvenileLabel: string;
  matureLabel: string;
  matureDescription: string;
  juvenile: StagePhysiology;
  mature: StagePhysiology;
  founderBiomass_gC: number;
}

/** Moves an attached young sporophyte to independence once its stage time has passed. */
function independence(ctx: Ctx, ind: Individual, after_d: number, hostDies: boolean, hostCause: string): void {
  if (daysInStage(ctx, ind) < after_d) return;
  if (freeSlots(ctx, ind.cell, 'large') <= 0) { if (daysInStage(ctx, ind) > after_d + 75) kill(ctx, ind, 'noEstablishmentSpace'); return; }
  const host = ind.hostId !== null ? ctx.byId.get(ind.hostId) : undefined;
  ind.hostId = null;
  if (host) {
    host.reproduction.attachedCount = Math.max(0, host.reproduction.attachedCount - 1);
    if (hostDies) kill(ctx, host, hostCause);
  }
  ind.size.biomass_gC = Math.max(ind.size.biomass_gC, 0.03);
  ind.resources.carbon_gC = Math.max(ind.resources.carbon_gC, 0.01);
  setStage(ctx, ind, 'juvenileSporophyte', 'independence');
}

function rhizome(ctx: Ctx, ind: Individual, rate: number, minBiomass: number, cost: number): void {
  const rng = ctx.rng('clonal');
  if (ind.size.biomass_gC <= minBiomass || !rng.chance(rate)) return;
  const cells = neighbourhood(ctx.state.world, ind.cell).filter((c) => freeSlots(ctx, c, 'large') > 0);
  if (cells.length === 0) return;
  const p = ctx.state.params;
  ind.size.biomass_gC -= cost;
  createIndividual(ctx, {
    templateId: ind.templateId, lineageId: ind.lineageId, genetId: ind.genetId, stage: 'juvenileSporophyte',
    genome: mitoticCopy(ind.genome, rng, p.mutationRatePerLocus / 100, p.mutationEffectSD), cell: rng.pick(cells),
    motherId: ind.id, fatherId: null, originEvent: 'clonal', carbon_gC: cost / 4, biomass_gC: cost,
    generationIndex: ind.generationIndex, lineageZygoteTick: ind.lineageZygoteTick, via: 'clonal',
  });
}

function sporophyteStages(s: SporophyteSpec, young: StagePhysiology): StageDef[] {
  return [
    { id: 'youngSporophyte', label: 'Young sporophyte (attached)', phase: 'sporophyte', ploidy: 'P', lifestyle: 'attached', photosynthetic: true, poikilohydric: false, slot: 'none', glyph: 'stalk',
      description: 'Embryo with first leaves and root, still attached to and fed by its gametophyte.', physiology: young },
    { id: 'juvenileSporophyte', label: s.juvenileLabel, phase: 'sporophyte', ploidy: 'P', lifestyle: 'freeLiving', photosynthetic: true, poikilohydric: false, slot: 'large', glyph: 'triangle',
      description: 'Free-living vascular sporophyte, not yet fertile.', physiology: s.juvenile },
    { id: 'sporophyte', label: s.matureLabel, phase: 'sporophyte', ploidy: 'P', lifestyle: 'freeLiving', photosynthetic: true, poikilohydric: false, slot: 'large', glyph: 'star',
      description: s.matureDescription, physiology: s.mature },
  ];
}

// ---------------------------------------------------------------------------------------------
// Homosporous factory
// ---------------------------------------------------------------------------------------------

interface HomoOptions {
  id: TemplateId;
  clade: Clade;
  label: string;
  modeledOn: string;
  color: string;
  gametophyte: { id: string; label: string; description: string; subterranean: boolean; physiology: StagePhysiology };
  /** Antheridiogen: gametophytes maturing beside an established bisexual one become male. */
  antheridiogen: boolean;
  /** The gametophyte dies once its young sporophyte is independent (fern) or persists (clubmoss). */
  gametophyteDiesAfterSporophyte: boolean;
  sporophyte: SporophyteSpec;
  sporeStructure: string;
  params: Record<string, number>;
  notes: string[];
}

export function homosporous(o: HomoOptions): LifeCycleTemplate {
  const G = o.gametophyte.id;
  const stages: StageDef[] = [
    { id: G, label: o.gametophyte.label, phase: 'gametophyte', ploidy: 'P/2', lifestyle: 'freeLiving',
      photosynthetic: !o.gametophyte.subterranean, mycoheterotrophic: o.gametophyte.subterranean,
      poikilohydric: !o.gametophyte.subterranean, slot: 'small', glyph: o.gametophyte.subterranean ? 'cross' : 'diamond',
      description: o.gametophyte.description, physiology: o.gametophyte.physiology },
    ...sporophyteStages(o.sporophyte, phys({ maxGain_gC_m2_d: 2.5, sla_m2_gC: 0.02, maxBiomass_gC: 0.08, resp_d: 0.01, hMax_m: 0.02, tBase_C: 4, frostKill_C: -10, baseHazard_d: 0.002, maxAge_d: 365 })),
  ];
  return {
    id: o.id, clade: o.clade, label: o.label, modeledOn: o.modeledOn, color: o.color,
    dominantPhase: 'sporophyte', sporeSystem: 'homosporous', seedHabit: false, maleGameteDelivery: 'waterFilmSperm', fertilization: 'single',
    sexSystem: o.antheridiogen ? 'gametophyte sex by antheridiogen response (bisexual or male)' : 'bisexual gametophytes',
    cohortKinds: ['spore'], founderStage: 'sporophyte', defaultParams: o.params, notes: o.notes, stages,
    fertilizationWater: o.gametophyte.subterranean ? 'soilWater' : 'film',
    transitions: [
      { from: 'cohort:spore', to: G, action: 'germinate', note: o.gametophyte.subterranean ? 'Spore germinates underground only where a mycorrhizal partner is present.' : 'Spore germinates on moist ground above 6 degC.' },
      { from: G, to: 'gametes', action: 'mitoticGametogenesis', note: o.antheridiogen ? 'Antheridia and/or archegonia by mitosis; sex set by antheridiogen.' : 'Antheridia and archegonia on the same gametophyte, by mitosis.' },
      { from: G, to: 'youngSporophyte', action: 'syngamy', note: o.gametophyte.subterranean ? 'Sperm swims through wet soil to an archegonium.' : 'Sperm swims to an archegonium in a surface water film.' },
      { from: 'youngSporophyte', to: 'juvenileSporophyte', action: 'independence', note: o.gametophyteDiesAfterSporophyte ? 'The sporophyte becomes free-living; the gametophyte dies.' : 'The sporophyte becomes free-living; the long-lived gametophyte persists.' },
      { from: 'juvenileSporophyte', to: 'sporophyte', action: 'grow', note: 'Reaches fertile size and age.' },
      { from: 'sporophyte', to: 'cohort:spore', action: 'meiosis', note: `Meiosis in sporangia (${o.sporeStructure}); spores to the wind.` },
      { from: 'sporophyte', to: 'juvenileSporophyte', action: 'clonal', note: 'Rhizome or stolon ramet.' },
    ],

    makeFounder(ctx, cell, lineage) {
      createIndividual(ctx, {
        templateId: o.id, lineageId: lineage.id, stage: 'sporophyte', genome: founderGenome(ctx, lineage, 'sporophyte'), cell,
        motherId: null, fatherId: null, originEvent: 'founder', carbon_gC: o.sporophyte.founderBiomass_gC / 4, biomass_gC: o.sporophyte.founderBiomass_gC,
        generationIndex: 0, lineageZygoteTick: null, via: 'founder',
      });
    },

    develop(ctx, ind) {
      const tp = ctx.tp(o.id);
      if (ind.stage === G) {
        if (!ind.reproduction.gametangiaMature && ind.activeDays >= tp.gametophyteMaturation_activeDays * maturity(ind)) {
          const established = o.antheridiogen && cellsOfMembers(ctx, ind.cell).some((m) => m.id !== ind.id && m.stage === G && m.reproduction.gametangiaMature && m.reproduction.sex === 'bisexual');
          ind.reproduction.sex = established ? 'male' : 'bisexual';
          ind.reproduction.gametangiaMature = true;
          count(ctx.state, `gametangia:${o.id}:${ind.reproduction.sex}`);
        }
      } else if (ind.stage === 'youngSporophyte') {
        independence(ctx, ind, tp.youngSporophyteIndependence_d, o.gametophyteDiesAfterSporophyte, 'gametophyteDiesAfterSporophyte');
      } else if (ind.stage === 'juvenileSporophyte') {
        if (ageDays(ctx, ind) >= tp.maturityMinAge_d * maturity(ind) && ind.size.biomass_gC >= tp.maturityMinBiomass_gC * maturity(ind)) setStage(ctx, ind, 'sporophyte', 'grow');
      }
    },

    reproduce(ctx, ind) {
      if (ind.stage !== 'sporophyte') return;
      const tp = ctx.tp(o.id);
      const d = shiftedDay(ctx, ind);
      const releasedThisYear = ind.reproduction.lastReleaseTick >= 0 && ctx.state.tick - ind.reproduction.lastReleaseTick < 300;
      if (d >= tp.releaseStartDay && d < tp.releaseEndDay && !releasedThisYear && ind.resources.carbon_gC >= tp.releaseMinCarbon_gC) {
        releaseCohort(ctx, ind, 'spore', tp.sporesPerYear * reproMultiplier(ind) * Math.min(1, ind.size.biomass_gC / tp.fullOutputBiomass_gC), tp.sporeKernelMean_m, true);
        ind.resources.carbon_gC -= tp.releaseMinCarbon_gC * 0.6;
        ind.reproduction.lastReleaseTick = ctx.state.tick;
      }
      rhizome(ctx, ind, clonalRate(ind, tp.rhizomeRate_d), tp.rhizomeMinBiomass_gC, tp.rhizomeCost_gC);
    },

    establish(ctx, cohort) {
      if (cohort.kind !== 'spore') return;
      const tp = ctx.tp(o.id);
      const L = ctx.state.world.layers;
      if (cellTemp(ctx, cohort.cell) < 6) return;
      if (o.gametophyte.subterranean) {
        if (L.substrate[cohort.cell] !== 0 || L.mycorrhiza[cohort.cell] < tp.mycorrhizaThreshold || moisture(ctx, cohort.cell) < 0.3) {
          if (L.mycorrhiza[cohort.cell] < tp.mycorrhizaThreshold) count(ctx.state, `germinationBlockedNoFungus:${o.id}`);
          return;
        }
      } else if (!(L.film[cohort.cell] > 0.15 || moisture(ctx, cohort.cell) > 0.5)) return;
      const rate = L.substrate[cohort.cell] === 0 ? tp.sporeGermination_d : tp.sporeGermination_d / 2;
      germinateGametophytes(ctx, cohort, cohort.count * rate, 3, () => ({ stage: G, carbon_gC: 0.0005, biomass_gC: 0.003 }));
    },

    isReceptiveFemale(_ctx, ind) {
      return ind.stage === G && ind.reproduction.sex === 'bisexual' && ind.reproduction.gametangiaMature && ind.reproduction.attachedCount === 0;
    },
    isSpermSource(ctx, ind) {
      if (ind.stage !== G || !ind.reproduction.gametangiaMature) return false;
      if (ind.reproduction.sex !== 'male' && ind.reproduction.sex !== 'bisexual') return false;
      return o.gametophyte.subterranean ? true : isHydrated(ctx, ind);
    },
    onSyngamy(ctx, mother, father, zygote) {
      const gen = recordZygote(ctx.state, mother, ctx.state.tick);
      createIndividual(ctx, {
        templateId: o.id, lineageId: mother.lineageId, stage: 'youngSporophyte', genome: zygote, cell: mother.cell,
        motherId: mother.id, fatherId: father.id, originEvent: father.id === mother.id ? 'selfing' : 'syngamy', hostId: mother.id,
        carbon_gC: 0.003, biomass_gC: 0.004, generationIndex: gen.generationIndex, lineageZygoteTick: gen.lineageZygoteTick,
        pos: [mother.pos[0], mother.pos[1]], via: 'syngamy',
      });
    },
  };
}

// ---------------------------------------------------------------------------------------------
// Heterosporous factory
// ---------------------------------------------------------------------------------------------

interface HeteroOptions {
  id: TemplateId;
  clade: Clade;
  label: string;
  modeledOn: string;
  color: string;
  sporophyte: SporophyteSpec;
  sporeStructure: string;
  /** Spores sit in sporocarps that germinate only when the cell is flooded (soil saturated or film high). */
  sporocarps: boolean;
  params: Record<string, number>;
  notes: string[];
}

export function heterosporous(o: HeteroOptions): LifeCycleTemplate {
  const flooded = (ctx: Ctx, cell: number) => {
    const tp = ctx.tp(o.id);
    return moisture(ctx, cell) >= tp.floodMoisture || ctx.state.world.layers.film[cell] >= tp.floodFilm;
  };
  return {
    id: o.id, clade: o.clade, label: o.label, modeledOn: o.modeledOn, color: o.color,
    dominantPhase: 'sporophyte', sporeSystem: 'heterosporous', seedHabit: false, maleGameteDelivery: 'waterFilmSperm', fertilization: 'single',
    sexSystem: 'gametophyte sex set by spore size (microspore male, megaspore female)',
    cohortKinds: ['microspore', 'megaspore'], founderStage: 'sporophyte', defaultParams: o.params, notes: o.notes, fertilizationWater: 'film',
    stages: [
      { id: 'microgametophyte', label: 'Male gametophyte (endosporic)', phase: 'gametophyte', ploidy: 'P/2', lifestyle: 'endosporic', photosynthetic: false, poikilohydric: false, slot: 'small', glyph: 'cross',
        description: 'Develops inside the microspore wall; makes flagellated sperm.',
        physiology: phys({ maxBiomass_gC: 0.001, resp_d: 0.01, tBase_C: 4, frostKill_C: -20, baseHazard_d: 0.002, maxAge_d: 120 }) },
      { id: 'megagametophyte', label: 'Female gametophyte (endosporic)', phase: 'gametophyte', ploidy: 'P/2', lifestyle: 'endosporic', photosynthetic: false, poikilohydric: false, slot: 'small', glyph: 'ring',
        description: 'Develops inside the megaspore on its reserves; archegonia exposed when the wall cracks.',
        physiology: phys({ maxBiomass_gC: 0.002, resp_d: 0.01, tBase_C: 4, frostKill_C: -20, baseHazard_d: 0.002, maxAge_d: 240 }) },
      ...sporophyteStages(o.sporophyte, phys({ maxGain_gC_m2_d: 2, sla_m2_gC: 0.02, maxBiomass_gC: 0.05, resp_d: 0.01, hMax_m: 0.01, tBase_C: 4, frostKill_C: -10, baseHazard_d: 0.002, maxAge_d: 200 })),
    ],
    transitions: [
      { from: 'cohort:microspore', to: 'microgametophyte', action: 'germinate', note: o.sporocarps ? 'Sporocarp opens when flooded; microspore forms a male gametophyte in its wall.' : 'Microspore develops a male gametophyte inside its wall.' },
      { from: 'cohort:megaspore', to: 'megagametophyte', action: 'germinate', note: o.sporocarps ? 'Sporocarp opens when flooded; megaspore forms a female gametophyte on its reserves.' : 'Megaspore develops a female gametophyte on its reserves.' },
      { from: 'microgametophyte', to: 'gametes', action: 'mitoticGametogenesis', note: 'Antheridium makes sperm by mitosis.' },
      { from: 'megagametophyte', to: 'gametes', action: 'mitoticGametogenesis', note: 'Archegonia make eggs by mitosis.' },
      { from: 'megagametophyte', to: 'youngSporophyte', action: 'syngamy', note: 'Sperm swims to the archegonium in free water.' },
      { from: 'youngSporophyte', to: 'juvenileSporophyte', action: 'independence', note: 'Roots and leaves established; the megagametophyte is spent.' },
      { from: 'juvenileSporophyte', to: 'sporophyte', action: 'grow', note: 'Reaches reproductive size and age.' },
      { from: 'sporophyte', to: 'cohort:microspore', action: 'meiosis', note: `Meiosis in microsporangia (${o.sporeStructure}).` },
      { from: 'sporophyte', to: 'cohort:megaspore', action: 'meiosis', note: `Meiosis in megasporangia (${o.sporeStructure}).` },
      { from: 'sporophyte', to: 'juvenileSporophyte', action: 'clonal', note: 'Rhizome ramet.' },
    ],

    makeFounder(ctx, cell, lineage) {
      createIndividual(ctx, {
        templateId: o.id, lineageId: lineage.id, stage: 'sporophyte', genome: founderGenome(ctx, lineage, 'sporophyte'), cell,
        motherId: null, fatherId: null, originEvent: 'founder', carbon_gC: o.sporophyte.founderBiomass_gC / 3, biomass_gC: o.sporophyte.founderBiomass_gC,
        generationIndex: 0, lineageZygoteTick: null, via: 'founder',
      });
    },

    develop(ctx, ind) {
      const tp = ctx.tp(o.id);
      if (ind.stage === 'microgametophyte') {
        if (!ind.reproduction.gametangiaMature && ind.activeDays >= tp.microGametophyteMaturation_d * maturity(ind)) { ind.reproduction.gametangiaMature = true; count(ctx.state, `gametangia:${o.id}:male`); }
      } else if (ind.stage === 'megagametophyte') {
        if (!ind.reproduction.gametangiaMature && ind.activeDays >= tp.megaGametophyteMaturation_d * maturity(ind)) { ind.reproduction.gametangiaMature = true; count(ctx.state, `gametangia:${o.id}:female`); }
      } else if (ind.stage === 'youngSporophyte') {
        independence(ctx, ind, tp.youngSporophyteIndependence_d, true, 'spentAfterSporophyteIndependence');
      } else if (ind.stage === 'juvenileSporophyte') {
        if (ageDays(ctx, ind) >= tp.maturityMinAge_d * maturity(ind) && ind.size.biomass_gC >= tp.maturityMinBiomass_gC * maturity(ind)) setStage(ctx, ind, 'sporophyte', 'grow');
      }
    },

    reproduce(ctx, ind) {
      if (ind.stage !== 'sporophyte') return;
      const tp = ctx.tp(o.id);
      const d = shiftedDay(ctx, ind);
      const releasedThisYear = ind.reproduction.lastReleaseTick >= 0 && ctx.state.tick - ind.reproduction.lastReleaseTick < 300;
      if (d >= tp.releaseStartDay && d < tp.releaseEndDay && !releasedThisYear && ind.resources.carbon_gC >= 0.15) {
        const m = reproMultiplier(ind) * Math.min(1, ind.size.biomass_gC / tp.fullOutputBiomass_gC);
        releaseCohort(ctx, ind, 'microspore', tp.microsporesPerYear * m, tp.microsporeKernelMean_m, !o.sporocarps);
        releaseCohort(ctx, ind, 'megaspore', tp.megasporesPerYear * m, tp.megasporeKernelMean_m, false);
        ind.resources.carbon_gC -= 0.1;
        ind.reproduction.lastReleaseTick = ctx.state.tick;
      }
      rhizome(ctx, ind, clonalRate(ind, tp.rhizomeRate_d), tp.rhizomeMinBiomass_gC, tp.rhizomeCost_gC);
    },

    establish(ctx, cohort) {
      const tp = ctx.tp(o.id);
      const L = ctx.state.world.layers;
      if (cellTemp(ctx, cohort.cell) < 6) return;
      if (o.sporocarps) {
        if (!flooded(ctx, cohort.cell)) return;
      } else if (!(L.film[cohort.cell] > 0.15 || moisture(ctx, cohort.cell) > 0.35)) return;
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
        templateId: o.id, lineageId: mother.lineageId, stage: 'youngSporophyte', genome: zygote, cell: mother.cell,
        motherId: mother.id, fatherId: father.id, originEvent: 'syngamy', hostId: mother.id, carbon_gC: 0.002, biomass_gC: 0.003,
        generationIndex: gen.generationIndex, lineageZygoteTick: gen.lineageZygoteTick, pos: [mother.pos[0], mother.pos[1]], via: 'syngamy',
      });
    },
  };
}

// ---------------------------------------------------------------------------------------------
// Templates
// ---------------------------------------------------------------------------------------------

const sporo = (sla: number, gain: number, maxB: number, h: number, hazard: number, maxAge: number, wilt: number, frost: number, tBase = 5) => phys({
  maxGain_gC_m2_d: gain, sla_m2_gC: sla, maxBiomass_gC: maxB, resp_d: 0.006, hMax_m: h, tBase_C: tBase, tOpt_C: 20,
  wilt, frostKill_C: frost, baseHazard_d: hazard, maxAge_d: maxAge,
});

export const fern = homosporous({
  id: 'fern', clade: 'fern', label: 'Fern (homosporous)', color: '#0ca678',
  modeledOn: 'a homosporous leptosporangiate fern (Polypodiidae); test organism, not a species',
  gametophyte: { id: 'prothallus', label: 'Prothallus (gametophyte)', subterranean: false, description: 'Free-living heart-shaped green gametophyte; bisexual or male.',
    physiology: phys({ maxGain_gC_m2_d: 1.5, sla_m2_gC: 0.04, maxBiomass_gC: 0.05, resp_d: 0.01, hMax_m: 0.003, tBase_C: 4, tOpt_C: 20, desiccationTolerance_d: 12, frostKill_C: -10, baseHazard_d: 0.003, maxAge_d: 400 }) },
  antheridiogen: true,
  gametophyteDiesAfterSporophyte: true,
  sporeStructure: 'sori on the frond underside; an annulus ejects the spores',
  sporophyte: { juvenileLabel: 'Juvenile sporophyte', matureLabel: 'Fertile sporophyte (sori)', matureDescription: 'Mature fern bearing sori of sporangia.',
    juvenile: sporo(0.02, 4, 15, 0.4, 0.0008, 7300, 0.22, -22), mature: sporo(0.02, 4, 40, 0.8, 0.0003, 10950, 0.22, -22), founderBiomass_gC: 12 },
  params: {
    gametophyteMaturation_activeDays: 35, youngSporophyteIndependence_d: 45, maturityMinAge_d: 730, maturityMinBiomass_gC: 6,
    releaseStartDay: 120, releaseEndDay: 200, releaseMinCarbon_gC: 0.5, sporesPerYear: 300000, fullOutputBiomass_gC: 20, sporeKernelMean_m: 15,
    sporeGermination_d: 2e-6, rhizomeRate_d: 0.0008, rhizomeMinBiomass_gC: 20, rhizomeCost_gC: 2,
  },
  notes: [
    '[E] Dominant vascular sporophyte; free-living photosynthetic gametophyte (prothallus).',
    '[E] Antheridiogen from established gametophytes makes younger neighbours male (Atallah and Banks 2015).',
    '[E] Intragametophytic selfing yields a sporophyte homozygous at every locus in one step.',
    '[E] Fertilization needs free water for flagellated sperm; the prothallus usually dies after its sporophyte establishes.',
    '[A] Antheridiogen is a same-cell rule here, not a diffusing field.',
  ],
});

export const clubmoss = homosporous({
  id: 'clubmoss', clade: 'lycophyte', label: 'Clubmoss (lycophyte, homosporous)', color: '#1864ab',
  modeledOn: 'a homosporous clubmoss with a subterranean mycorrhizal gametophyte (Lycopodiaceae); test organism, not a species',
  gametophyte: { id: 'gametophyte', label: 'Subterranean gametophyte', subterranean: true,
    description: 'Underground, non-photosynthetic, fed by a mycorrhizal fungus; slow to mature and long-lived; bisexual.',
    // For this mycoheterotrophic stage maxGain is a rate per gram of biomass at full fungal inoculum.
    physiology: phys({ maxGain_gC_m2_d: 0.03, sla_m2_gC: 0, maxBiomass_gC: 0.03, resp_d: 0.004, hMax_m: 0, tBase_C: 2, tOpt_C: 15, frostKill_C: -40, baseHazard_d: 0.0004, maxAge_d: 3650 }) },
  antheridiogen: false,
  gametophyteDiesAfterSporophyte: false,
  sporeStructure: 'kidney-shaped sporangia on sporophylls grouped in strobili',
  sporophyte: { juvenileLabel: 'Juvenile sporophyte', matureLabel: 'Fertile sporophyte (strobili)', matureDescription: 'Evergreen creeping sporophyte with upright shoots bearing strobili.',
    juvenile: sporo(0.03, 3, 4, 0.08, 0.0006, 7300, 0.22, -30, 3), mature: sporo(0.03, 3, 12, 0.15, 0.0002, 18250, 0.22, -30, 3), founderBiomass_gC: 6 },
  params: {
    gametophyteMaturation_activeDays: 300, youngSporophyteIndependence_d: 120, maturityMinAge_d: 1095, maturityMinBiomass_gC: 3,
    releaseStartDay: 150, releaseEndDay: 230, releaseMinCarbon_gC: 0.3, sporesPerYear: 400000, fullOutputBiomass_gC: 8, sporeKernelMean_m: 20,
    sporeGermination_d: 1.5e-6, mycorrhizaThreshold: 0.5, rhizomeRate_d: 0.0015, rhizomeMinBiomass_gC: 4, rhizomeCost_gC: 0.8,
  },
  notes: [
    '[E] Lycopodiaceae are homosporous; their gametophytes can be subterranean, non-photosynthetic and dependent on a mycorrhizal fungus, slow to establish and long-lived (spec section 2.3).',
    '[E] Gametophytes are bisexual; sperm need water, here water in wet soil around the buried gametophyte.',
    '[A] The fungus is a static soil-inoculum field (higher under woodland); spores do not germinate below the inoculum threshold.',
    '[S] Gametophyte maturation shortened to 300 active days for playability; in nature it can take years.',
    '[E] Stolons and rhizomes spread clubmosses clonally.',
  ],
});

export const selaginella = heterosporous({
  id: 'selaginella', clade: 'lycophyte', label: 'Spikemoss (lycophyte, heterosporous)', color: '#1c7ed6',
  modeledOn: 'a heterosporous spikemoss (Selaginellaceae); test organism, not a species',
  sporeStructure: 'micro- and megasporangia on sporophylls in strobili',
  sporocarps: false,
  sporophyte: { juvenileLabel: 'Juvenile sporophyte', matureLabel: 'Fertile sporophyte (strobili)', matureDescription: 'Mature sporophyte bearing strobili with micro- and megasporangia.',
    juvenile: phys({ maxGain_gC_m2_d: 3, sla_m2_gC: 0.04, maxBiomass_gC: 3, resp_d: 0.008, hMax_m: 0.05, tBase_C: 4, tOpt_C: 20, wilt: 0.25, frostKill_C: -18, baseHazard_d: 0.001, maxAge_d: 3650 }),
    mature: phys({ maxGain_gC_m2_d: 3, sla_m2_gC: 0.04, maxBiomass_gC: 8, resp_d: 0.008, hMax_m: 0.1, tBase_C: 4, tOpt_C: 20, wilt: 0.25, frostKill_C: -18, baseHazard_d: 0.0004, maxAge_d: 5475 }),
    founderBiomass_gC: 3 },
  params: {
    microGametophyteMaturation_d: 14, megaGametophyteMaturation_d: 21, youngSporophyteIndependence_d: 30,
    maturityMinAge_d: 300, maturityMinBiomass_gC: 1.2, releaseStartDay: 140, releaseEndDay: 210, fullOutputBiomass_gC: 4,
    microsporesPerYear: 4000, megasporesPerYear: 80, microsporeKernelMean_m: 1.5, megasporeKernelMean_m: 0.5,
    microsporeGermination_d: 0.0002, megasporeGermination_d: 0.02, megasporeReserve_gC: 0.01,
    rhizomeRate_d: 0.001, rhizomeMinBiomass_gC: 4, rhizomeCost_gC: 0.5,
  },
  notes: [
    '[E] Heterospory: microspores give male and megaspores give female gametophytes (Selaginellaceae, Isoetaceae; PPG I 2016).',
    '[E] Gametophytes are endosporic: they develop inside the spore wall on stored reserves, not by photosynthesis.',
    '[E] Fertilization needs free water for flagellated sperm.',
    '[A] Megaspores fall within about 0.5 m of the parent; microspores travel about 1.5 m.',
  ],
});

export const waterFern = heterosporous({
  id: 'waterFern', clade: 'fern', label: 'Water fern (heterosporous)', color: '#15aabf',
  modeledOn: 'an amphibious heterosporous water fern with sporocarps (Marsileaceae, Salviniales); test organism, not a species',
  sporeStructure: 'sori enclosed in hard sporocarps',
  sporocarps: true,
  sporophyte: { juvenileLabel: 'Juvenile sporophyte', matureLabel: 'Fertile sporophyte (sporocarps)', matureDescription: 'Creeping rhizomatous fern of wet ground, four-lobed leaves, bearing sporocarps.',
    juvenile: sporo(0.04, 4, 2, 0.08, 0.001, 3650, 0.6, -10), mature: sporo(0.04, 4, 6, 0.15, 0.0004, 7300, 0.6, -12), founderBiomass_gC: 3 },
  params: {
    microGametophyteMaturation_d: 7, megaGametophyteMaturation_d: 10, youngSporophyteIndependence_d: 25,
    maturityMinAge_d: 250, maturityMinBiomass_gC: 1, releaseStartDay: 120, releaseEndDay: 200, fullOutputBiomass_gC: 3,
    microsporesPerYear: 6000, megasporesPerYear: 120, microsporeKernelMean_m: 0.6, megasporeKernelMean_m: 0.4,
    microsporeGermination_d: 0.003, megasporeGermination_d: 0.05, megasporeReserve_gC: 0.01, bankDecay_yr: 0.1,
    floodMoisture: 0.95, floodFilm: 0.6,
    rhizomeRate_d: 0.004, rhizomeMinBiomass_gC: 1.5, rhizomeCost_gC: 0.3,
  },
  notes: [
    '[E] Water ferns (Salviniales: Marsileaceae, Salviniaceae) are the heterosporous ferns, with endosporic gametophytes (PPG I 2016).',
    '[E] Marsilea spores are enclosed in drought-resistant sporocarps that open in water.',
    '[A] Sporocarps sit in the bank (10% viability loss per year) and open only in flooded cells (soil saturated or film at least 0.6).',
    '[A] The sporophyte needs wet soil (wilting at 60% of capacity), confining it to wet hollows and the valley floor.',
  ],
});
