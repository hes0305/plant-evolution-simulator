/**
 * Bryophyte templates: one shared engine module, three lineage templates (moss, thalloid liverwort,
 * hornwort), as in design spec section 2.2.
 *
 * Shared [E]: the haploid gametophyte (P/2) is the dominant, free-living, photosynthetic phase;
 * antheridia and archegonia make gametes by mitosis; flagellated sperm need free water (this is not
 * pollination and not hydrophily); the diploid sporophyte (P) stays attached to the maternal
 * gametophyte and depends on it; meiosis in the capsule or sporangium makes haploid spores; the
 * spent sporophyte dies while the gametophyte persists.
 *
 * Lineage-specific:
 *  - Moss: spore -> filamentous protonema -> leafy gametophore. Seta and capsule overwinter; spores
 *    released in spring. Fragmentation.
 *  - Thalloid liverwort (Marchantia-like): spore -> short sporeling -> thallus. Gemma cups make
 *    gemmae dispersed by rain splash. The capsule matures, then the seta elongates rapidly and the
 *    capsule releases all spores within days; the sporophyte is short-lived.
 *  - Hornwort: spore -> sporeling -> thallus. Horn-shaped sporophyte with a basal meristem that grows
 *    for months, photosynthesizes (partial self-supply, [A] as a carbon fraction), and releases
 *    spores progressively from its tip.
 * Sexual systems: dioicous lineages carry a U/V sex-determining region segregating 1:1 at meiosis;
 * monoicous lineages bear both gametangia on one gametophyte and can self-fertilize
 * intragametophytically (a fully homozygous sporophyte).
 */
import type { Ctx } from '../core/context';
import type { Individual } from '../core/types';
import type { LifeCycleTemplate, StageDef, StagePhysiology, TransitionDef } from './types';
import { phys, shiftedDay, reproMultiplier, germinateGametophytes, moisture, establishClonal, founderGenome , maturity, clonalRate, cellTemp } from './common';
import { createIndividual, daysInStage, kill, setStage, freeSlots } from '../organisms/individual';
import { sexAllele, mitoticCopy } from '../genetics/genome';
import { releaseCohort } from '../reproduction/propagules';
import { recordZygote } from '../speciation/lineages';
import { neighbourhood } from '../environment/world';
import { isHydrated } from '../ecology/physiology';
import { count } from '../core/events';

type BryoKind = 'moss' | 'liverwort' | 'hornwort';

interface BryoOptions {
  id: 'moss' | 'liverwort' | 'hornwort';
  kind: BryoKind;
  label: string;
  modeledOn: string;
  color: string;
  sexSystem: 'dioicous' | 'monoicous';
  juvenile: { id: string; label: string; description: string };
  gametophyte: { id: string; label: string; description: string; physiology: StagePhysiology };
  params: Record<string, number>;
  notes: string[];
}

const JUVENILE_PHYS = phys({ maxGain_gC_m2_d: 1.5, sla_m2_gC: 0.05, maxBiomass_gC: 0.05, resp_d: 0.01, hMax_m: 0.002, tBase_C: 2, tOpt_C: 18, desiccationTolerance_d: 20, frostKill_C: -15, baseHazard_d: 0.003, maxAge_d: 365 });
const SPORO_PHYS = phys({ maxBiomass_gC: 0.01, resp_d: 0.01, hMax_m: 0.03, frostKill_C: -30, baseHazard_d: 0.001, maxAge_d: 400 });

function sexOf(sys: BryoOptions['sexSystem'], g: Individual['genome']): Individual['reproduction']['sex'] {
  if (sys === 'monoicous') return 'bisexual';
  return sexAllele(g) === 0 ? 'female' : 'male';
}

function countGametophytes(ctx: Ctx, cell: number, id: string): number {
  let n = 0;
  for (const m of ctx.byCell.get(cell) ?? []) if (m.alive && m.templateId === id && m.phase === 'gametophyte') n++;
  return n;
}

export function bryophyteTemplate(o: BryoOptions): LifeCycleTemplate {
  const G = o.gametophyte.id;
  const J = o.juvenile.id;
  const stages: StageDef[] = [
    { id: J, label: o.juvenile.label, phase: 'gametophyte', ploidy: 'P/2', lifestyle: 'freeLiving', photosynthetic: true, poikilohydric: true, slot: 'small', glyph: 'dot', description: o.juvenile.description, physiology: JUVENILE_PHYS },
    { id: G, label: o.gametophyte.label, phase: 'gametophyte', ploidy: 'P/2', lifestyle: 'freeLiving', photosynthetic: true, poikilohydric: true, slot: 'small', glyph: o.kind === 'moss' ? 'ring' : 'diamond', description: o.gametophyte.description, physiology: o.gametophyte.physiology },
  ];
  const transitions: TransitionDef[] = [
    { from: 'cohort:spore', to: J, action: 'germinate', note: 'Spore germinates when hydrated and above 4 degC.' },
    { from: J, to: G, action: 'grow', note: o.kind === 'moss' ? 'Buds on the protonema form gametophores.' : 'The sporeling grows into a thallus.' },
    { from: G, to: 'gametes', action: 'mitoticGametogenesis', note: o.sexSystem === 'dioicous' ? 'Antheridia (male) or archegonia (female) by mitosis.' : 'Antheridia and archegonia on the same gametophyte (monoicous), by mitosis.' },
  ];
  if (o.kind === 'moss') {
    stages.push(
      { id: 'sporophyte', label: 'Sporophyte (attached)', phase: 'sporophyte', ploidy: 'P', lifestyle: 'attached', photosynthetic: false, poikilohydric: false, slot: 'none', glyph: 'stalk', description: 'Seta and developing capsule, attached to and fed by the maternal gametophore.', physiology: SPORO_PHYS },
      { id: 'capsule', label: 'Ripe capsule', phase: 'sporophyte', ploidy: 'P', lifestyle: 'attached', photosynthetic: false, poikilohydric: false, slot: 'none', glyph: 'stalk', description: 'Mature capsule; meiosis gives spores, released through the peristome; then the sporophyte dies.', physiology: SPORO_PHYS },
    );
    transitions.push(
      { from: G, to: 'sporophyte', action: 'syngamy', note: 'Sperm swims through the water film to the egg; the zygote grows attached to the female.' },
      { from: 'sporophyte', to: 'capsule', action: 'grow', note: 'Capsule ripens in spring after overwintering.' },
      { from: 'capsule', to: 'cohort:spore', action: 'meiosis', note: 'Meiosis in the capsule; spores released by wind.' },
      { from: G, to: G, action: 'clonal', note: 'Fragmentation makes a ramet with the same genome.' },
    );
  } else if (o.kind === 'liverwort') {
    stages.push(
      { id: 'sporophyte', label: 'Sporophyte (attached)', phase: 'sporophyte', ploidy: 'P', lifestyle: 'attached', photosynthetic: false, poikilohydric: false, slot: 'none', glyph: 'stalk', description: 'Foot, short seta and capsule under the archegoniophore, fed by the female thallus.', physiology: SPORO_PHYS },
      { id: 'capsule', label: 'Dehiscing capsule', phase: 'sporophyte', ploidy: 'P', lifestyle: 'attached', photosynthetic: false, poikilohydric: false, slot: 'none', glyph: 'stalk', description: 'Capsule matured first; the seta elongates within days and the capsule splits, elaters help release.', physiology: SPORO_PHYS },
    );
    transitions.push(
      { from: G, to: 'sporophyte', action: 'syngamy', note: 'Sperm swims to archegonia on the archegoniophore in a water film.' },
      { from: 'sporophyte', to: 'capsule', action: 'grow', note: 'Capsule matures, then the seta elongates rapidly.' },
      { from: 'capsule', to: 'cohort:spore', action: 'meiosis', note: 'Meiosis in the capsule; all spores released within days.' },
      { from: G, to: 'cohort:gemma', action: 'clonal', note: 'Gemma cups produce gemmae (P/2, same genome), dispersed by rain splash.' },
      { from: 'cohort:gemma', to: G, action: 'clonal', note: 'A gemma grows directly into a new thallus.' },
    );
  } else {
    stages.push(
      { id: 'embryo', label: 'Young sporophyte (attached)', phase: 'sporophyte', ploidy: 'P', lifestyle: 'attached', photosynthetic: false, poikilohydric: false, slot: 'none', glyph: 'stalk', description: 'Embryo and foot embedded in the thallus.', physiology: SPORO_PHYS },
      { id: 'hornSporophyte', label: 'Horn sporophyte (attached, photosynthetic)', phase: 'sporophyte', ploidy: 'P', lifestyle: 'attached', photosynthetic: true, poikilohydric: false, slot: 'none', glyph: 'stalk', description: 'Green horn with stomata and a basal meristem; still draws water and nutrients through its foot; releases spores progressively from the tip.', physiology: phys({ maxGain_gC_m2_d: 1, sla_m2_gC: 0.02, maxBiomass_gC: 0.03, resp_d: 0.008, hMax_m: 0.04, frostKill_C: -20, baseHazard_d: 0.001, maxAge_d: 400 }) },
    );
    transitions.push(
      { from: G, to: 'embryo', action: 'syngamy', note: 'Sperm swims to an archegonium sunken in the thallus.' },
      { from: 'embryo', to: 'hornSporophyte', action: 'grow', note: 'The horn emerges and grows from its basal meristem.' },
      { from: 'hornSporophyte', to: 'cohort:spore', action: 'meiosis', note: 'Meiosis continues at the base while the tip dehisces: spores released over months.' },
    );
  }
  const spentStage = o.kind === 'hornwort' ? 'hornSporophyte' : 'capsule';
  transitions.push({ from: spentStage, to: 'dead', action: 'die', note: 'The spent sporophyte dies; the gametophyte lives on.' });

  const tpl: LifeCycleTemplate = {
    id: o.id,
    clade: 'bryophyte',
    label: o.label,
    modeledOn: o.modeledOn,
    color: o.color,
    dominantPhase: 'gametophyte',
    sporeSystem: 'homosporous',
    seedHabit: false,
    maleGameteDelivery: 'waterFilmSperm',
    fertilization: 'single',
    sexSystem: o.sexSystem === 'dioicous' ? 'dioicous (U/V sex chromosomes, 1:1 at meiosis)' : 'monoicous (both gametangia on one gametophyte)',
    cohortKinds: o.kind === 'liverwort' ? ['spore', 'gemma'] : ['spore'],
    founderStage: G,
    defaultParams: o.params,
    notes: o.notes,
    stages,
    transitions,

    /** A founder is a small colony of four gametophytes (separate genets); dioicous colonies hold both sexes. */
    makeFounder(ctx, cell, lineage) {
      const first = ctx.rng('founders').int(2);
      for (let i = 0; i < 4; i++) {
        const genome = founderGenome(ctx, lineage, 'gametophyte', [(first + i) % 2]);
        createIndividual(ctx, {
          templateId: o.id, lineageId: lineage.id, stage: G, genome, cell,
          motherId: null, fatherId: null, originEvent: 'founder', carbon_gC: 0.2, biomass_gC: 0.5, generationIndex: 0, lineageZygoteTick: null,
          sex: sexOf(o.sexSystem, genome), via: 'founder',
        });
      }
    },

    develop(ctx, ind) {
      const tp = ctx.tp(o.id);
      if (ind.stage === J) {
        if (ind.activeDays >= tp.juvenileActiveDays * maturity(ind)) {
          ind.size.biomass_gC = Math.max(ind.size.biomass_gC, 0.02);
          setStage(ctx, ind, G, 'grow');
        }
      } else if (ind.stage === G) {
        const d = shiftedDay(ctx, ind);
        const inWindow = d >= tp.gametangiaStartDay && d < tp.gametangiaEndDay;
        if (inWindow && !ind.reproduction.gametangiaMature && ind.size.biomass_gC >= tp.gametangiaMinBiomass_gC * maturity(ind) && !ind.health.dormant) {
          ind.reproduction.gametangiaMature = true;
          count(ctx.state, `gametangia:${o.id}`);
        } else if (!inWindow) ind.reproduction.gametangiaMature = false;
      } else if (ind.stage === 'sporophyte') {
        if (o.kind === 'moss') {
          if (daysInStage(ctx, ind) >= tp.sporophyteMinDays && ctx.cal.dayOfYear < 120) setStage(ctx, ind, 'capsule', 'grow');
        } else if (daysInStage(ctx, ind) >= tp.sporophyteMinDays) setStage(ctx, ind, 'capsule', 'grow');
      } else if (ind.stage === 'embryo') {
        if (daysInStage(ctx, ind) >= tp.sporophyteMinDays) setStage(ctx, ind, 'hornSporophyte', 'grow');
      }
    },

    reproduce(ctx, ind) {
      const tp = ctx.tp(o.id);
      if (ind.stage === 'capsule' && daysInStage(ctx, ind) >= tp.capsuleRipeningDays) {
        releaseCohort(ctx, ind, 'spore', tp.sporesPerCapsule * reproMultiplier(ind), tp.sporeKernelMean_m, true);
        ind.reproduction.lastReleaseTick = ctx.state.tick;
        kill(ctx, ind, 'sporophyteSpent');
        return;
      }
      if (ind.stage === 'hornSporophyte') {
        // Progressive release: a small cohort every releaseInterval_d while the basal meristem lives.
        const age = daysInStage(ctx, ind);
        if (age > 0 && age % tp.releaseInterval_d === 0) {
          releaseCohort(ctx, ind, 'spore', tp.sporesPerRelease * reproMultiplier(ind), tp.sporeKernelMean_m, true);
          ind.reproduction.lastReleaseTick = ctx.state.tick;
          ind.reproduction.reproductiveEvents++;
        }
        if (age >= tp.hornLifespan_d) kill(ctx, ind, 'sporophyteSpent');
        return;
      }
      if (ind.stage !== G || ind.health.dormant) return;
      const rng = ctx.rng('clonal');
      if (o.kind === 'moss' && ind.size.biomass_gC >= tp.fragmentMinBiomass_gC && rng.chance(clonalRate(ind, tp.fragmentationRate_d))) {
        const cells = neighbourhood(ctx.state.world, ind.cell).filter((c) => freeSlots(ctx, c, 'small') > 0 && countGametophytes(ctx, c, o.id) < tp.maxPerCell);
        if (cells.length === 0) return;
        const p = ctx.state.params;
        ind.size.biomass_gC -= 0.2;
        createIndividual(ctx, {
          templateId: o.id, lineageId: ind.lineageId, genetId: ind.genetId, stage: G,
          genome: mitoticCopy(ind.genome, rng, p.mutationRatePerLocus / 100, p.mutationEffectSD), cell: rng.pick(cells),
          motherId: ind.id, fatherId: null, originEvent: 'clonal', carbon_gC: 0.02, biomass_gC: 0.2,
          generationIndex: ind.generationIndex, lineageZygoteTick: ind.lineageZygoteTick, sex: ind.reproduction.sex, via: 'clonal',
        });
      } else if (o.kind === 'liverwort' && ind.size.biomass_gC >= tp.gemmaMinBiomass_gC && rng.chance(clonalRate(ind, tp.gemmaCupRate_d))) {
        releaseCohort(ctx, ind, 'gemma', tp.gemmaePerCup, tp.gemmaKernelMean_m, false);
        ind.size.biomass_gC -= 0.02;
      }
    },

    establish(ctx, cohort) {
      const tp = ctx.tp(o.id);
      const L = ctx.state.world.layers;
      const wet = L.film[cohort.cell] > 0.15 || moisture(ctx, cohort.cell) > 0.55;
      if (!wet || cellTemp(ctx, cohort.cell) < 4) return;
      const room = tp.maxPerCell - countGametophytes(ctx, cohort.cell, o.id);
      if (room <= 0) return;
      if (cohort.kind === 'spore') {
        germinateGametophytes(ctx, cohort, cohort.count * tp.sporeGerminationRate_d, room, (g) => ({
          stage: J, carbon_gC: 0.0005, biomass_gC: 0.003, sex: sexOf(o.sexSystem, g),
        }));
      } else if (cohort.kind === 'gemma') {
        establishClonal(ctx, cohort, cohort.count * tp.gemmaEstablishment_d, room, G, (g) => ({ sex: sexOf(o.sexSystem, g), biomass_gC: 0.02 }));
      }
    },

    fertilizationWater: 'film',
    isReceptiveFemale(_ctx, ind) {
      const s = ind.reproduction.sex;
      return ind.stage === G && (s === 'female' || s === 'bisexual') && ind.reproduction.gametangiaMature && ind.reproduction.attachedCount === 0;
    },
    isSpermSource(ctx, ind) {
      const s = ind.reproduction.sex;
      return ind.stage === G && (s === 'male' || s === 'bisexual') && ind.reproduction.gametangiaMature && isHydrated(ctx, ind);
    },
    onSyngamy(ctx, mother, father, zygote) {
      const gen = recordZygote(ctx.state, mother, ctx.state.tick);
      createIndividual(ctx, {
        templateId: o.id, lineageId: mother.lineageId, stage: o.kind === 'hornwort' ? 'embryo' : 'sporophyte', genome: zygote, cell: mother.cell,
        motherId: mother.id, fatherId: father.id, originEvent: father.id === mother.id ? 'selfing' : 'syngamy', hostId: mother.id,
        carbon_gC: 0.0005, biomass_gC: 0.001, generationIndex: gen.generationIndex, lineageZygoteTick: gen.lineageZygoteTick,
        pos: [mother.pos[0], mother.pos[1]], via: 'syngamy',
      });
    },
  };
  return tpl;
}

export const moss = bryophyteTemplate({
  id: 'moss', kind: 'moss', label: 'Moss (bryophyte)', color: '#2f9e44', sexSystem: 'dioicous',
  modeledOn: 'a dioicous acrocarpous moss (Bryopsida); test organism, not a species',
  juvenile: { id: 'protonema', label: 'Protonema', description: 'Filamentous juvenile gametophyte grown from a spore.' },
  gametophyte: { id: 'gametophore', label: 'Gametophore', description: 'Leafy shoot; the long-lived dominant phase. Bears antheridia or archegonia.',
    physiology: phys({ maxGain_gC_m2_d: 2, sla_m2_gC: 0.05, maxBiomass_gC: 2, resp_d: 0.008, hMax_m: 0.04, tBase_C: 0, tOpt_C: 16, desiccationTolerance_d: 120, frostKill_C: -30, baseHazard_d: 0.0002, maxAge_d: 7300 }) },
  params: {
    juvenileActiveDays: 25, gametangiaStartDay: 150, gametangiaEndDay: 300, gametangiaMinBiomass_gC: 0.2,
    sporophyteMinDays: 120, capsuleRipeningDays: 20, sporesPerCapsule: 150000, sporeKernelMean_m: 10,
    sporeGerminationRate_d: 3e-6, fragmentationRate_d: 0.001, fragmentMinBiomass_gC: 1, maxPerCell: 2,
  },
  notes: [
    '[E] The haploid gametophyte is the dominant, free-living, photosynthetic phase.',
    '[E] The diploid sporophyte stays attached to the maternal gametophyte and depends on it; it dies if the host dies.',
    '[E] Flagellated sperm need free water; this is not pollination and not hydrophily.',
    '[E] Dioicous mosses segregate U (female) and V (male) sex chromosomes 1:1 at meiosis (Božović et al. 2024); about 57% of mosses are dioicous.',
    '[A] One sporophyte per female gametophore at a time; sperm transfer only within one 1 m cell; at most 2 moss gametophytes per cell.',
  ],
});

export const liverwort = bryophyteTemplate({
  id: 'liverwort', kind: 'liverwort', label: 'Liverwort (bryophyte)', color: '#66a80f', sexSystem: 'dioicous',
  modeledOn: 'a dioicous thalloid liverwort with gemma cups (Marchantia-like); test organism, not a species',
  juvenile: { id: 'sporeling', label: 'Sporeling', description: 'Short juvenile gametophyte grown from a spore.' },
  gametophyte: { id: 'thallus', label: 'Thallus', description: 'Flat, branching, photosynthetic thallus with gemma cups; bears antheridiophores or archegoniophores.',
    physiology: phys({ maxGain_gC_m2_d: 2, sla_m2_gC: 0.05, maxBiomass_gC: 1.5, resp_d: 0.01, hMax_m: 0.01, tBase_C: 2, tOpt_C: 18, desiccationTolerance_d: 25, frostKill_C: -20, baseHazard_d: 0.0004, maxAge_d: 3650 }) },
  params: {
    juvenileActiveDays: 20, gametangiaStartDay: 40, gametangiaEndDay: 150, gametangiaMinBiomass_gC: 0.15,
    sporophyteMinDays: 50, capsuleRipeningDays: 3, sporesPerCapsule: 80000, sporeKernelMean_m: 8,
    sporeGerminationRate_d: 3e-6, gemmaCupRate_d: 0.01, gemmaePerCup: 20, gemmaMinBiomass_gC: 0.3,
    gemmaKernelMean_m: 0.4, gemmaEstablishment_d: 0.01, maxPerCell: 2,
  },
  notes: [
    '[E] Thalloid gametophyte dominant; sporophyte attached and dependent.',
    '[E] In liverworts the capsule matures before the seta elongates; the seta then elongates rapidly and the capsule releases spores aided by elaters.',
    '[E] Gemmae from gemma cups are asexual propagules with the parent genome, dispersed by rain splash.',
    '[E] About 68% of liverworts are dioicous (spec section 2.1).',
    '[A] Gemma splash kernel 0.4 m; gemma establishment chance per unit per wet day 0.01.',
  ],
});

export const hornwort = bryophyteTemplate({
  id: 'hornwort', kind: 'hornwort', label: 'Hornwort (bryophyte)', color: '#a9e34b', sexSystem: 'monoicous',
  modeledOn: 'a monoicous hornwort (Anthocerotophyta); test organism, not a species',
  juvenile: { id: 'sporeling', label: 'Sporeling', description: 'Juvenile gametophyte grown from a spore.' },
  gametophyte: { id: 'thallus', label: 'Thallus', description: 'Rosette thallus with sunken antheridia and archegonia (monoicous).',
    physiology: phys({ maxGain_gC_m2_d: 1.8, sla_m2_gC: 0.05, maxBiomass_gC: 0.8, resp_d: 0.01, hMax_m: 0.005, tBase_C: 3, tOpt_C: 20, desiccationTolerance_d: 30, frostKill_C: -12, baseHazard_d: 0.0008, maxAge_d: 1500 }) },
  params: {
    juvenileActiveDays: 20, gametangiaStartDay: 60, gametangiaEndDay: 200, gametangiaMinBiomass_gC: 0.1,
    sporophyteMinDays: 25, releaseInterval_d: 7, sporesPerRelease: 4000, hornLifespan_d: 150, sporeKernelMean_m: 6,
    sporeGerminationRate_d: 1e-5, maxPerCell: 2,
  },
  notes: [
    '[E] Hornwort sporophytes grow from a basal meristem for months, are green with stomata, and release spores progressively; they still depend on the gametophyte through the foot.',
    '[E] About 40% of hornworts are dioicous, so most are monoicous (Villarreal and Renner 2013).',
    '[E] A monoicous gametophyte can self-fertilize (intragametophytic selfing), giving a sporophyte homozygous at every locus.',
    '[A] Partial self-supply of the hornwort sporophyte is its own small photosynthetic gain on top of host transfer.',
  ],
});

export const BRYOPHYTES = { moss, liverwort, hornwort };
