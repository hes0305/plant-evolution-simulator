/**
 * Life-cycle template interfaces. Each starter organism is a template: a finite set of stages with
 * declared phase and ploidy, a declared list of allowed transitions, and behaviour hooks that the
 * pipeline calls in its fixed order. The engine refuses any stage change that is not declared
 * (see setStage in organisms/individual.ts), so a template cannot silently skip alternation of
 * generations.
 */
import type { CohortKind, Individual, Phase, PropaguleCohort, TemplateId, Clade, Genome, LineageRecord } from '../core/types';
import type { Ctx } from '../core/context';

export type TransitionAction =
  | 'grow'                  // development within one phase (no genetic change)
  | 'germinate'             // spore, megaspore, microspore or seed starts development
  | 'meiosis'               // sporophyte (P) produces spores or megaspores/microspores (P/2)
  | 'mitoticGametogenesis'  // gametophyte (P/2) produces gametes (P/2) by mitosis
  | 'syngamy'               // gametes P/2 + P/2 -> zygote (P)
  | 'clonal'                // vegetative ramet with the same genome
  | 'seedMaturation'        // seed plants: fertilized ovule -> seed with dormant embryo
  | 'independence'          // attached young sporophyte becomes free-living
  | 'die';

export interface StagePhysiology {
  /** Maximum carbon gain per unit photosynthetic area (gC m-2 d-1). 0 = not photosynthetic. */
  maxGain_gC_m2_d: number;
  /** Photosynthetic area per unit biomass (m2 gC-1). */
  sla_m2_gC: number;
  /** Biomass ceiling for this stage (gC). */
  maxBiomass_gC: number;
  /** Maintenance respiration at 15 degC (fraction of biomass d-1). */
  resp_d: number;
  /** Height at the biomass ceiling (m). */
  hMax_m: number;
  /** Base temperature for growth and development (degC). */
  tBase_C: number;
  /** Optimum temperature (degC). */
  tOpt_C: number;
  /** Soil-moisture fraction at which vascular water uptake stops (unused for poikilohydric stages). */
  wilt: number;
  /** Days the stage survives desiccated before stress accumulates. */
  desiccationTolerance_d: number;
  /** Air temperature below which active tissue is frost-killed (degC). */
  frostKill_C: number;
  /** Background daily mortality hazard. */
  baseHazard_d: number;
  /** Time in this stage after which a senescence hazard applies (d). */
  maxAge_d: number;
}

export type Lifestyle = 'freeLiving' | 'attached' | 'endosporic' | 'seed';
export type Glyph = 'dot' | 'ring' | 'triangle' | 'star' | 'square' | 'diamond' | 'stalk' | 'cross';

export interface StageDef {
  id: string;
  label: string;
  phase: Phase;
  /** Ploidy relative to the lineage's sporophyte ploidy P. */
  ploidy: 'P' | 'P/2';
  lifestyle: Lifestyle;
  photosynthetic: boolean;
  /** Subterranean, non-photosynthetic stage fed by a mycorrhizal fungus (carbon gain scales with the soil inoculum). */
  mycoheterotrophic?: boolean;
  /** Hydration follows the water film and surface moisture (bryophyte gametophytes, fern prothalli). */
  poikilohydric: boolean;
  /** Occupies a 'small' (gametophyte-sized) or 'large' (sporophyte plant) slot in the cell, or a seed slot. */
  slot: 'small' | 'large' | 'seed' | 'none';
  physiology: StagePhysiology;
  glyph: Glyph;
  description: string;
}

export interface TransitionDef {
  /** Stage id, or `cohort:<kind>` for germination from a propagule cohort. */
  from: string;
  to: string;
  action: TransitionAction;
  note: string;
}

export interface LifeCycleTemplate {
  id: TemplateId;
  clade: Clade;
  label: string;
  /** What real group the template is loosely modeled on. These are test organisms, not species. */
  modeledOn: string;
  color: string;
  dominantPhase: Phase;
  sporeSystem: 'homosporous' | 'heterosporous';
  seedHabit: boolean;
  maleGameteDelivery: 'waterFilmSperm' | 'pollenTubeSiphonogamy' | 'pollenTubeMotileSperm';
  fertilization: 'single' | 'double';
  /** Ephedra-type gnetalean second fertilization (second sperm + ventral canal nucleus -> extra zygote). */
  gnetaleanSecondFertilization?: boolean;
  /** Gametophytic self-incompatibility: pollen whose S allele matches either pistil allele is rejected. */
  selfIncompatibility?: 'gametophytic';
  sexSystem: string;
  pollinationVector?: 'wind' | 'animal';
  stages: StageDef[];
  transitions: TransitionDef[];
  cohortKinds: CohortKind[];
  /** Lineage-specific numeric parameters (units in names). Copied into the state so saves include them. */
  defaultParams: Record<string, number>;
  /** Biological notes with evidence tags, shown in the reference panel. */
  notes: string[];

  /** Stage that founders start in (their slot decides placement). */
  founderStage: string;
  /** Free water needed by swimming sperm: a surface film (default) or wet soil (subterranean gametophytes). */
  fertilizationWater?: 'film' | 'soilWater';
  makeFounder(ctx: Ctx, cell: number, lineage: LineageRecord): void;
  /** Development phase: stage transitions driven by guards. */
  develop(ctx: Ctx, ind: Individual): void;
  /** Reproduction phase: sporogenesis, gamete organ maturation, ovule/pollen production, seed release, clonal growth. */
  reproduce(ctx: Ctx, ind: Individual): void;
  /** Seed plants, male-gamete transfer phase: pollen reaches ovules or stigmas. */
  pollinate?(ctx: Ctx, ind: Individual): void;
  /** Seed plants, fertilization phase: pollen-tube timers, syngamy in ovules, seed maturation. */
  fertilize?(ctx: Ctx, ind: Individual): void;
  /** Recruitment phase: germination from a propagule cohort in the bank. */
  establish?(ctx: Ctx, cohort: PropaguleCohort): void;
  /** Water-film fertilization (non-seed lineages only). */
  isReceptiveFemale?(ctx: Ctx, ind: Individual): boolean;
  isSpermSource?(ctx: Ctx, ind: Individual): boolean;
  onSyngamy?(ctx: Ctx, mother: Individual, father: Individual, zygote: Genome): void;
}
