/**
 * Core data types for the simulation state. Everything here is plain, JSON-serializable data:
 * a save is this state plus its seed, version and parameters, and identical inputs replay to an
 * identical state (checked by stateHash in tests).
 */
import type { RngStreamState } from './rng';

export type Id = number;
export type Tick = number;
export type CellIndex = number;

export type Phase = 'gametophyte' | 'sporophyte';
export type Clade = 'bryophyte' | 'lycophyte' | 'fern' | 'gymnosperm' | 'angiosperm';
export type TemplateId =
  | 'moss' | 'liverwort' | 'hornwort'
  | 'clubmoss' | 'selaginella'
  | 'fern' | 'waterFern'
  | 'conifer' | 'cycad' | 'ginkgo' | 'ephedra'
  | 'annualHerb' | 'perennialHerb' | 'windShrub';

/** Substrate codes stored per cell. */
export const SUBSTRATE = { soil: 0, rock: 1 } as const;
export type SubstrateCode = (typeof SUBSTRATE)[keyof typeof SUBSTRATE];

export type PatchKind = 'meadow' | 'woodland' | 'rockOutcrop' | 'wetHollow';

export interface Patch {
  id: number;
  kind: PatchKind;
  /** Seed point of the Voronoi tessellation, in cell coordinates. */
  x: number;
  y: number;
  /** True for patches created by the habitat brush (corridors). */
  painted?: boolean;
}

/** Per-cell world layers. Arrays are indexed by cell index = y * width + x. */
export interface WorldLayers {
  patchId: number[];
  substrate: SubstrateCode[];
  elevation_m: number[];
  /** Static topographic wetness, 0..1 (moisture gradient plus wet hollows). */
  wetness: number[];
  /** Fraction of above-canopy light reaching the top of the simulated plant layer, 0..1. */
  canopyOpenness: number[];
  /** Water-holding capacity of the rooting zone (mm). */
  whc_mm: number[];
  /** Soil water (mm), 0..whc_mm. */
  soilWater_mm: number[];
  /** Surface free-water film index, 0..1. Separate from soil moisture. */
  film: number[];
  /** Hours the film lasted today (h). */
  filmHours: number[];
  /** Summed leaf area of living plants in the cell (m2). Recomputed daily in the light phase. */
  leafArea_m2: number[];
  /** Pollinator activity index 0..1 (field, not agents). */
  pollinators: number[];
  /** Mycorrhizal soil inoculum, 0..1 (static) [A]. */
  mycorrhiza: number[];
  /** Soil fertility (static) and plant-available mineral nutrients (dynamic), 0..1 [A]. */
  fertility: number[];
  soilNutrients: number[];
  /** Combined mineral stress for display: salinity, toxic metals and aluminium (derived), 0..1 [A]. */
  mineralStress: number[];

  // ---- Terrain (stage 4; derived from elevation by environment/terrain.ts) ----
  /** Slope (degrees) and aspect (degrees clockwise from north, the direction the slope faces). */
  slope_deg: number[];
  aspect_deg: number[];
  /** D8 receiver: the steepest-descent neighbour, or -1 (outlet or pit). */
  flowTo: number[];
  /** Upslope contributing area in cells (including the cell). */
  flowAccum: number[];
  /** Landform code: see LANDFORMS. */
  landform: number[];
  /** Water body code: 0 none, 1 stream, 2 pond (open water), 3 marsh. See WATER. */
  water: number[];
  /** Habitat barrier (wall, road, fence of unsuitable ground): 1 blocks establishment and dispersal. */
  barrier: number[];
  /** Microclimate: temperature offset from the station weather (lapse rate, aspect), degC; and relative solar radiation (1 = flat). */
  tempOffset_C: number[];
  radiation: number[];
  /** Unsimulated overstory: canopy openness the cell returns to after disturbance, 0..1. */
  canopyBase: number[];
  /** Mean leaf-area index of tall plants (> 1 m) in the 8 neighbouring cells: side shading (m2 m-2). */
  sideShade: number[];

  // ---- Geology and soil (stage 4; environment/geology.ts) ----
  /** Parent material code: see PARENT_MATERIALS. */
  parentMaterial: number[];
  soilDepth_cm: number[];
  /** Texture: sand and clay (% of mineral fraction); silt = 100 - sand - clay. */
  sand_pct: number[];
  clay_pct: number[];
  pH: number[];
  organicMatter_pct: number[];
  /** Plant-available nutrient indices, 0..1 relative to a fertile reference soil [A]. */
  nitrogen: number[];
  phosphorus: number[];
  potassium: number[];
  calcium: number[];
  magnesium: number[];
  /** Salinity as electrical conductivity of the saturation extract (dS m-1). */
  salinity_dSm: number[];
  /** Toxic-metal index (e.g. Ni, Cr, Co of ultramafic soils), 0..1. */
  metals: number[];
  /** Litter and fine fuel on the ground (gC m-2). */
  litter_gC_m2: number[];

  // ---- Hydrology (stage 4) ----
  /** Water standing on the surface (ponds, flooded ground), mm. */
  surfaceWater_mm: number[];
  /** Depth to the water table (m; <= 0 means the water table is at or above the surface). */
  waterTable_m: number[];
  /** Consecutive days the cell has been flooded (surface water > 10 mm). */
  floodDays: number[];
  /** Water percolating below the rooting zone since the last soil-process step (mm), for leaching. */
  percolation_mm: number[];
  /** Surface runoff leaving the cell since the last soil-process step (mm), for erosion. */
  runoff_mm: number[];
  /** Infiltration capacity (mm d-1), derived from texture, organic matter and trampling. */
  infiltration_mm_d: number[];

  // ---- Disturbance (stage 4; ecology/disturbance.ts) ----
  /** Grazing and trampling pressure, 0..1 (editable). */
  grazing: number[];
  trampling: number[];
  /** Tick of the last fire, or -1. */
  lastFire: number[];
  /** Tick of the last disturbance of any kind (fire, flood, clearing, erosion, trampling kill), or -1. */
  lastDisturbance: number[];
}

/** Water-body codes in WorldLayers.water. */
export const WATER = { none: 0, stream: 1, pond: 2, marsh: 3 } as const;
/** Landform codes in WorldLayers.landform. */
export const LANDFORMS = ['flat', 'ridge', 'upper slope', 'mid slope', 'lower slope', 'valley floor', 'depression'] as const;

export interface World {
  width: number;
  height: number;
  cellSize_m: number;
  latitude_deg: number;
  patches: Patch[];
  layers: WorldLayers;
}

export interface Weather {
  wet: boolean;
  precip_mm: number;
  tmin_C: number;
  tmax_C: number;
  tmean_C: number;
  /** Day-to-day temperature anomaly carried between days (AR(1)), degC. */
  anomaly_C: number;
  rh_pct: number;
  dew: boolean;
  dayLength_h: number;
  /** Photosynthetically active radiation above any canopy (mol m-2 d-1). */
  par_mol: number;
  /** Wind direction (radians, direction the wind blows toward) and speed (m s-1). */
  windDir_rad: number;
  windSpeed_ms: number;
  /** Remaining days of a drought spell or heat wave in progress (0 = none). */
  droughtDaysLeft: number;
  heatDaysLeft: number;
}

/** Observed climate of one simulated year, accumulated from daily weather (weather vs climate). */
export interface ClimateYear {
  year: number;
  days: number;
  meanTemp_C: number;
  precip_mm: number;
  wetDays: number;
  frostDays: number;
  /** Days with maximum temperature >= 30 degC. */
  hotDays: number;
  droughtDays: number;
  heatWaveDays: number;
  minTemp_C: number;
  maxTemp_C: number;
  /** Fires that started this year and cells burned. */
  fires: number;
  burnedCells: number;
}

/** A packet of genetic material: one allele-value vector per chromosome set. */
export interface Genome {
  /** sets.length === ploidy of the carrier. */
  sets: number[][];
}

export interface ResourcePools {
  /** Labile carbon available for growth, respiration and reproduction (gC). */
  carbon_gC: number;
  /** Carbon in storage reserves (gC): filled from surplus by the storage module, drawn on in deficit. */
  storage_gC: number;
  /** Mineral-nutrient supply factor of the last day, 0..1 (limits carbon gain). */
  nutrientStatus: number;
}

/** Developmental state from the gene-regulatory network (see genetics/grn.ts). */
export interface DevState {
  /** Regulatory-gene activations (-1..1), in NODES order; persist between days. */
  act: number[];
  /** Realized module values (0..1), in MODULES order: genotype x environment. */
  out: number[];
  /** Genotypic module values (0..1) in the reference environment: the inherited component. */
  ref: number[];
}

export interface Size {
  biomass_gC: number;
  height_m: number;
  leafArea_m2: number;
  /** Composition of structural biomass: fraction in roots or rhizoids, and in leaves or photosynthetic surface (rest is stem). */
  rootFraction: number;
  leafFraction: number;
}

export interface Health {
  /** Accumulated stress 0..1; raises mortality hazard. */
  stress: number;
  /** Physiologically inactive (desiccated or dormant). */
  dormant: boolean;
  /** Consecutive days without hydration (desiccation tolerance accounting). */
  dryDays: number;
}

export type Sex = 'female' | 'male' | 'bisexual' | 'none';

/** Seed-plant ovule: the female gametophyte is stored here, never as a free agent. */
export interface Ovule {
  femaleGametophyte: Genome;
  initiatedTick: Tick;
  pollinatedTick: Tick | null;
  /** Haploid genome of the pollen grain that won the ovule (realized at pollination). */
  pollenGenome: Genome | null;
  pollenParentId: Id | null;
  selfed: boolean;
  fertilizedTick: Tick | null;
  embryo: Genome | null;
  /** Ploidy of the nutritive tissue (endosperm 3 in angiosperms; female gametophyte 1 in gymnosperms). */
  nutritivePloidy: number | null;
  /** Gnetalean second fertilization: number of extra (supernumerary) embryos formed. */
  extraEmbryos: number;
}

export interface Reproduction {
  sex: Sex;
  /** Gametangia (bryophytes, lycophytes, ferns) mature and receptive/producing. */
  gametangiaMature: boolean;
  /** Sporangia, cones or flowers present this season. */
  organsInitiated: boolean;
  /** Tick of the last release of spores, pollen or seeds; -1 if never. */
  lastReleaseTick: Tick;
  /** Number of attached dependent sporophytes currently borne (gametophyte hosts). */
  attachedCount: number;
  ovules: Ovule[];
  /** Seed-tissue description for individuals in the 'seed' stage. */
  seedTissue?: { nutritive: 'endosperm' | 'femaleGametophyte'; nutritivePloidy: number; extraEmbryos?: number };
  /** Seeds have to experience cold before they germinate; counts chilling days (<5 degC). */
  chillDays: number;
  /** Male gametophytes: day of maturity reached. */
  reproductiveEvents: number;
  // ---- Stage 5: realized life history ----
  /** Distinct calendar years in which this individual reproduced sexually (released spores, pollen or seeds, or set embryos). */
  seasonsReproduced: number;
  /** Last calendar year (0-based) with sexual reproduction; -1 if never. */
  lastReproYear: number;
  /** Tick of first sexual reproduction; -1 if never. */
  firstReproTick: Tick;
  /** Offspring produced: sexual (seeds, zygotes; spore and pollen releases count as one event each) and clonal (ramets, gemmae). */
  sexualEvents: number;
  clonalOffspring: number;
  /** Biennial habit (heritable switch, annual herb): flowering deferred to the year after germination. */
  deferFlowering: boolean;
  /** Days of cold (<5 degC) experienced as a rosette, for vernalization. */
  vernalDays: number;
  /** Tick at which a seed or dormant propagule germinated (establishment); -1 if born free-living. Life-history ages count from here. */
  establishedTick: Tick;
}

export type OriginEvent = 'founder' | 'syngamy' | 'selfing' | 'spore' | 'clonal';

export interface HistoryEntry { tick: Tick; event: string }

export interface Individual {
  id: Id;
  /** False once the individual has died; dead individuals are removed at the end of the phase. */
  alive: boolean;
  templateId: TemplateId;
  lineageId: Id;
  /** All ramets of one genet (clonal spread) share a genetId. */
  genetId: Id;
  phase: Phase;
  stage: string;
  /** Number of chromosome sets carried (always equals genome.sets.length). */
  ploidy: number;
  motherId: Id | null;
  fatherId: Id | null;
  originEvent: OriginEvent;
  bornTick: Tick;
  stageEnteredTick: Tick;
  cell: CellIndex;
  /** Position within the cell (m from the cell's top-left corner), for display and fine-scale rules. */
  pos: [number, number];
  /** Id of the individual this one is nutritionally attached to (bryophyte sporophyte, young fern sporophyte). */
  hostId: Id | null;
  genome: Genome;
  /** Genetic trait values expressed in this individual's phase (standardized; 0 = template default). */
  traits: Record<string, number>;
  /** Gene-regulatory network state: genotypic and realized developmental module values. */
  dev: DevState;
  resources: ResourcePools;
  size: Size;
  health: Health;
  reproduction: Reproduction;
  /** Number of syngamy events on the maternal line since the founders (lineage generation index). */
  generationIndex: number;
  /** Tick of the zygote that started the current sporophyte generation on the maternal line, or null for founders. */
  lineageZygoteTick: Tick | null;
  /** Days spent physiologically active in the current stage (development clock). */
  activeDays: number;
  /** Set on newly released seeds until the dispersal phase places them. */
  dispersing: { kernelMean_m: number; windBiased: boolean } | null;
  history: HistoryEntry[];
}

export type CohortKind = 'spore' | 'microspore' | 'megaspore' | 'pollen' | 'gemma';

/**
 * A packet of identical-origin propagules sharing a parent and release tick. Genotypes are drawn
 * only when a unit establishes or fertilizes (lazy realization).
 */
export interface PropaguleCohort {
  id: Id;
  kind: CohortKind;
  templateId: TemplateId;
  lineageId: Id;
  parentId: Id;
  /** Genome of the parent (a sporophyte for meiotic cohorts, a gametophyte for gemmae). */
  parentGenome: Genome;
  /** Genet of the parent (used by clonal propagules such as gemmae). */
  parentGenetId: Id;
  parentGenerationIndex: number;
  parentZygoteTick: Tick | null;
  /** Ploidy of each unit (parent ploidy / 2 for spores and pollen). */
  ploidy: number;
  count: number;
  releasedTick: Tick;
  cell: CellIndex;
  /** True until the dispersal phase has placed the cohort. */
  pendingDispersal: boolean;
  /** Dispersal kernel: mean distance (m) and whether the wind direction biases it. */
  kernelMean_m: number;
  windBiased: boolean;
}

export interface LifeEvent {
  tick: Tick;
  type: string;
  message: string;
  templateId?: TemplateId;
  individualId?: Id;
  level: 'info' | 'notable' | 'warning';
}

export interface LineageRecord {
  id: Id;
  templateId: TemplateId;
  name: string;
  /** Chromosome sets in this lineage's sporophyte (P); gametophytes carry P/2. */
  sporophytePloidy: number;
  founderTick: Tick;
  extinctTick: Tick | null;
  /** Zygotes formed (sexual sporophyte generations started). */
  zygotes: number;
  /** Sum and count of zygote-to-zygote intervals on the maternal line (d). */
  intervalSum_d: number;
  intervalCount: number;
  maxGenerationIndex: number;
  /** Realized life history, from individuals that died (stage 5). */
  lifeHistory: LifeHistoryStats;
}

/**
 * Realized life-history outcomes of a lineage, accumulated at each death of an individual of the
 * dominant (free-living, longest) phase that reproduced sexually. Strategies are measured, not
 * assigned: an "annual" lineage is one whose reproducers mostly live less than a year and reproduce
 * once (stage 5).
 */
export interface LifeHistoryStats {
  /** Deaths of individuals that had reproduced sexually. */
  reproducerDeaths: number;
  /** ...of which reproduced in one season only (semelparous) or in several (iteroparous). */
  semelparous: number;
  iteroparous: number;
  /** Of the reproducers: established and reproduced once in the same calendar year, living at most 365 d (annual); reproduced once, in the calendar year after establishment (biennial). */
  annual: number;
  biennial: number;
  reproSeasonsSum: number;
  ageAtFirstReproSum_d: number;
  lifespanSum_d: number;
  /** Deaths of dominant-phase individuals that never reproduced. */
  nonReproducerDeaths: number;
  /** Offspring born by sexual reproduction (zygotes, seeds, spores germinated) and by clonal reproduction (ramets, gemmae). */
  sexualBirths: number;
  clonalBirths: number;
}

/** Demography of one lineage over one census interval (stage 5). */
export interface DemographyRecord {
  /** Free-living individuals (not seeds) at the census, and births/deaths since the last census. */
  n: number;
  births: number;
  recruits: number;
  deaths: number;
  /** Individuals that reproduced sexually for the first time this calendar year during the interval. */
  reproducers: number;
  /** Patches newly occupied (colonized) and newly vacated (local extinction) since the last census. */
  colonized: number;
  vacated: number;
  /** Seeds in the soil bank and propagule units (spores, gemmae) in banks. */
  seedBank: number;
  propaguleBank: number;
  /** Mean age of seeds in the bank (d). */
  seedBankAge_d: number;
  /** Habitat patches occupied (free-living individuals or seeds present) and their ids. */
  patches: number[];
  /** Of those, patches held only by seeds in the soil bank (no free-living plant). */
  bankOnlyPatches: number;
  /** Genets (distinct genetic individuals) and ramets (free-living modules). */
  genets: number;
  ramets: number;
  /** Ratio n / n at the previous census (null at the first). */
  lambda: number | null;
}

export interface CensusRecord {
  tick: Tick;
  /** Living individuals by template and stage. */
  byStage: Record<string, Record<string, number>>;
  /** Propagule units in cohorts by template and kind. */
  propagules: Record<string, Record<string, number>>;
  totalIndividuals: number;
  /** Population-genetics statistics by lineage id (see speciation/popgen.ts). */
  genetics?: Record<number, import('../speciation/popgen').PopGenRecord>;
  /** Realized niche by lineage id: environment at occupied cells (see ecology/niche.ts). */
  niches?: Record<number, import('../ecology/niche').RealizedNiche>;
  /** Demography, banks and patch occupancy by lineage id (stage 5). */
  demography?: Record<number, DemographyRecord>;
  /** Animal agents by species (stage 5). */
  animals?: Record<string, number>;
}

/** Soil and terrain layers the editor can paint. */
export type EditableLayer =
  | 'elevation_m' | 'parentMaterial' | 'soilDepth_cm' | 'sand_pct' | 'clay_pct' | 'pH' | 'organicMatter_pct'
  | 'nitrogen' | 'phosphorus' | 'potassium' | 'calcium' | 'magnesium' | 'salinity_dSm' | 'metals'
  | 'canopyBase' | 'grazing' | 'trampling' | 'mycorrhiza' | 'substrate';

export type DisturbanceKind = 'fire' | 'clear' | 'flood' | 'erode';

/** User commands. Queued, applied at the start of the next tick and logged, so runs replay exactly. */
export type Command =
  | { tick: Tick; type: 'introduce'; templateId: TemplateId; cell: CellIndex; count: number;
      /** Stage 5: edited genomes (trait -> shift in standardized units) and a separate, named lineage for controlled comparisons. */
      traitShift?: Record<string, number>; newLineage?: string }
  | { tick: Tick; type: 'editCells'; cells: CellIndex[]; layer: EditableLayer; mode: 'set' | 'add'; value: number }
  | { tick: Tick; type: 'setWater'; cells: CellIndex[]; water: number }
  | { tick: Tick; type: 'setBarrier'; cells: CellIndex[]; value: 0 | 1 }
  | { tick: Tick; type: 'paintHabitat'; cells: CellIndex[]; kind: PatchKind }
  | { tick: Tick; type: 'disturb'; cells: CellIndex[]; kind: DisturbanceKind }
  | { tick: Tick; type: 'setParam'; path: string; value: number | boolean };

/** Distributes Omit over the Command union. */
export type CommandInput = Command extends infer C ? (C extends Command ? Omit<C, 'tick'> : never) : never;

export interface SimState {
  schemaVersion: number;
  simVersion: string;
  seed: string;
  scenario: import('./params').ScenarioSettings;
  params: import('./params').SimParams;
  /** Lineage-specific parameters per template (copied from template defaults; editable; saved). */
  templateParams: Record<TemplateId, Record<string, number>>;
  tick: Tick;
  nextId: Id;
  rng: Record<string, RngStreamState>;
  world: World;
  weather: Weather;
  individuals: Individual[];
  cohorts: PropaguleCohort[];
  lineages: LineageRecord[];
  events: LifeEvent[];
  /** Cumulative counts by event type. */
  counters: Record<string, number>;
  census: CensusRecord[];
  /** Commands waiting for the next tick. */
  commandQueue: Command[];
  /** Commands already applied, with the tick they took effect: part of the reproducible record. */
  commandLog: Command[];
  /** Observed climate by simulated year (the current year is accumulating). */
  climateLog: ClimateYear[];
  // ---- Stage 5 ----
  /** Animal agents (pollinators, grazers, seed-dispersing frugivores). */
  animals: Animal[];
  /** Ecosystem budgets by simulated year (carbon, water, nitrogen, phosphorus). */
  ledger: LedgerYear[];
  /** Habitat patches each lineage occupied at the last census (for colonization and local-extinction events). */
  occupancy: Record<number, number[]>;
  /** Births, recruits and deaths per lineage since the last census. */
  demoCounts: Record<number, { births: number; recruits: number; deaths: number; reproducers: number }>;
  /** The unmodified starting point of this experiment, kept for controlled comparisons. */
  baseline: BaselineSpec;
}

/** Seed, scenario and parameters at creation, before any edit. Never changed by commands. */
export interface BaselineSpec {
  seed: string;
  scenario: import('./params').ScenarioSettings;
  params: import('./params').SimParams;
  templateParams: Record<TemplateId, Record<string, number>>;
}

export type AnimalSpecies = 'pollinator' | 'grazer' | 'frugivore';

/**
 * An animal agent [A]. Animals have an energy budget (kJ), move between cells, feed on plants,
 * reproduce when well fed and die when starved or old. They exist to carry plant interactions
 * (pollination, herbivory, seed dispersal and predation); the evolutionary focus stays on plants.
 */
export interface Animal {
  id: Id;
  species: AnimalSpecies;
  cell: CellIndex;
  energy_kJ: number;
  bornTick: Tick;
  /** Days active (not in diapause or torpor); age limits count these. */
  activeDays: number;
  /** Seeds carried in the gut (frugivores): ids of seed individuals in transit and ticks eaten. */
  gut: { seedId: Id; eatenTick: Tick }[];
}

/** One year of ecosystem budgets [A]. Units: g m-2 of the whole map (mean over cells) per year; water in mm. */
export interface LedgerYear {
  year: number;
  days: number;
  carbon: { gpp: number; autoResp: number; growthResp: number; litterfall: number; overstoryLitter: number; heteroResp: number; fire: number; grazed: number; propagules: number };
  water: { precip: number; interception: number; evapotranspiration: number; runoffOut: number; percolation: number; seepage: number; storageChange: number };
  nitrogen: { deposition: number; uptake: number; returned: number; mineralized: number; leached: number; fire: number; unmet: number };
  phosphorus: { weathering: number; uptake: number; returned: number; mineralized: number; leached: number; fire: number; unmet: number };
  /** Pools at the start of the year (the previous year's end), for budget closure. */
  startPools: LedgerYear['pools'] | null;
  /** Pools at the end of the year (g m-2 or mm). */
  pools: { plantC: number; litterC: number; soilOrganicC: number; soilWater: number; surfaceWater: number; availableN: number; availableP: number };
}
