/**
 * Scenario settings and global model parameters. Every number here is a model default chosen for
 * playability and testability, not a biological constant (design spec section 9). Units are in
 * the field names. Lineage-specific parameters live in each life-cycle template.
 */
import type { TemplateId } from './types';

export const SIM_VERSION = '0.5.0';
export const SCHEMA_VERSION = 3;

export interface FounderSpec {
  templateId: TemplateId;
  /** Number of founder individuals to place. */
  count: number;
  /** Optional rectangle (cell coordinates, inclusive) to place founders in; whole world if absent. */
  region?: { x0: number; y0: number; x1: number; y1: number };
  /** Sporophyte ploidy of the founding lineage (even, >= 2; default 2). Gametophytes carry half. */
  ploidy?: number;
  /** 'suitable' places founders preferentially where the lineage's niche fits (presets use this). */
  placement?: 'random' | 'suitable';
}

/** Terrain generation settings [A]. */
export interface TerrainSettings {
  /** Elevation drop from the north (y = 0) edge to the south edge (m). */
  tilt_m: number;
  /** Amplitude of rolling relief from seeded fractal noise (m). */
  relief_m: number;
  /** Noise feature size (cells); smaller = rougher. */
  featureSize_cells: number;
  /** Depth of a valley running north-south through the centre (m); 0 = none. */
  valleyDepth_m: number;
  /** Streams form where the upslope area exceeds this many cells; 0 = no streams. */
  streamThreshold_cells: number;
  /** Ponds placed in the lowest ground (each with a marsh fringe). */
  ponds: number;
  /** Probability of a scattered boulder in a non-rock cell. */
  boulderChance: number;
}

/** Geology settings: which parent materials occur and how they are laid out [A]. */
export interface GeologySettings {
  /** Parent-material ids (see PARENT_MATERIALS) with relative weights. */
  materials: Partial<Record<string, number>>;
  /** 'bands' = north-south strata, 'patches' = noise-based outcrops, 'uniform' = the first material everywhere. */
  layout: 'bands' | 'patches' | 'uniform';
  /** Mean soil depth on gentle ground (cm). */
  meanDepth_cm: number;
}

export interface ScenarioSettings {
  name: string;
  width: number;
  height: number;
  cellSize_m: number;
  latitude_deg: number;
  /** Number of Voronoi habitat patches. */
  patchCount: number;
  /** Relative weights of habitat kinds for patches beyond the first four (meadow, woodland, rockOutcrop, wetHollow). */
  patchWeights?: Partial<Record<'meadow' | 'woodland' | 'rockOutcrop' | 'wetHollow', number>>;
  terrain?: Partial<TerrainSettings>;
  geology?: Partial<GeologySettings>;
  /** Rectangles (cell coordinates, inclusive) built as barriers at creation. */
  barriers?: { x0: number; y0: number; x1: number; y1: number }[];
  founders: FounderSpec[];
}

export function defaultTerrain(): TerrainSettings {
  return { tilt_m: 4, relief_m: 0.8, featureSize_cells: 8, valleyDepth_m: 0, streamThreshold_cells: 0, ponds: 0, boulderChance: 0.04 };
}

export function defaultGeology(): GeologySettings {
  return { materials: { shale: 0.5, granite: 0.3, limestone: 0.2 }, layout: 'patches', meanDepth_cm: 70 };
}

export interface ClimateParams {
  meanTemp_C: number;
  /** Half the difference between warmest and coldest month means (degC). */
  tempAmplitude_C: number;
  /** Days by which the temperature peak lags the summer solstice. */
  tempLag_d: number;
  /** Standard deviation of daily temperature anomaly (degC) and its day-to-day autocorrelation. */
  tempAnomalySD_C: number;
  tempAnomalyAR: number;
  /** Two-state Markov chain for wet days (Richardson 1981). */
  wetAfterWet: number;
  wetAfterDry: number;
  /** Gamma distribution of wet-day rainfall (mm). */
  rainShape: number;
  rainScale_mm: number;
  /** Multiplies all rainfall (0 = drought scenario; used by the no-water-film tests). */
  precipScale: number;
  /** Dew forms on dry days when humidity is high; set false to remove dew. */
  dewEnabled: boolean;
  /** Seasonality of rainfall, -1..1: positive = wetter summers, negative = dry summers (Mediterranean). */
  precipSeasonality: number;
  /** Long-term trends (climate change scenarios): degC per decade and % rainfall change per decade. */
  tempTrend_C_per_decade: number;
  precipTrend_pct_per_decade: number;
  /** Extreme events: expected drought spells and heat waves per year, their mean lengths (d) and the heat-wave anomaly (degC). */
  droughtsPerYear: number;
  droughtLength_d: number;
  heatWavesPerYear: number;
  heatWaveLength_d: number;
  heatWaveAnomaly_C: number;
  /** Atmospheric lapse rate (degC per m of elevation). */
  lapseRate_C_per_m: number;
  /** Prevailing wind: direction it blows toward (degrees clockwise from north) and its strength 0..1. */
  prevailingWindToward_deg: number;
  prevailingWindStrength: number;
}

export interface SimParams {
  climate: ClimateParams;
  /** Beer–Lambert light extinction per unit leaf area index (dimensionless). */
  canopyExtinctionK: number;
  /** Groundwater seepage into the wettest cells (mm d-1 at wetness 1); 0 removes it. */
  seepage_mm_d: number;
  /** Minimum film index for flagellated sperm to swim (0..1). */
  filmThreshold: number;
  /** Minimum film duration for a fertilization attempt (h). */
  filmMinHours: number;
  /** Census interval (ticks). */
  censusInterval: number;
  /** Mutation rate per trait locus per meiosis (accelerated for playability). */
  mutationRatePerLocus: number;
  mutationEffectSD: number;
  /** Performance caps. */
  maxIndividuals: number;
  maxSporophytesPerCell: number;
  maxGametophytesPerCell: number;
  /** Soil-moisture fraction needed for sperm to swim to subterranean gametophytes. */
  soilWaterFertilization: number;
  /** Daily relaxation of plant-available soil nutrients toward the cell's fertility. */
  nutrientResupply_d: number;
  maxSeedsPerCell: number;
  /** Propagule cohorts kept per cell for each template and propagule kind (largest kept). */
  maxCohortsPerCellPerKind: number;
  /** Events kept in the rolling log. */
  eventLogLength: number;
  /** Census records kept. */
  censusLength: number;

  // ---- Stage 4: soils, hydrology, disturbance ----
  /** Days between slow soil-process steps (weathering, leaching, organic matter, erosion). */
  soilStep_d: number;
  /** Acceleration of soil processes relative to the documented per-year rates [S: playability]. */
  soilTimeAcceleration: number;
  /** Rain intercepted per unit leaf-area index (mm). */
  interception_mm_per_LAI: number;
  /** Fraction of water above field capacity that drains per day (sand drains faster). */
  drainage_d: number;
  /** Share of drainage that moves downslope as interflow (the rest recharges deep groundwater). */
  interflowShare: number;
  /** Fire: ignitions per year in the whole world under hot, dry conditions; spread probability scale. */
  fireIgnitionsPerYear: number;
  fireSpread: number;
  /** Background grazing intensity on meadow cells at world creation (0..1). */
  meadowGrazing: number;
  /** Days of continuous flooding after which non-tolerant vascular plants start to die. */
  floodToleranceDays: number;

  // ---- Stage 5: community interactions, animals, nutrient cycling ----
  interactions: InteractionParams;
  animals: AnimalParams;
  /** Atmospheric nitrogen deposition (g N m-2 yr-1) [E order of magnitude: 0.1 to 2 in temperate regions]. */
  nDeposition_gN_m2_yr: number;
}

/**
 * Plant interaction modules (stage 5). Each is a strength from 0 (off) to about 1 (default) or
 * more; all are optional and documented in docs/biological-model.md section 10.
 */
export interface InteractionParams {
  /** Nurse-plant facilitation: seedlings and juveniles under taller cover suffer less drought and heat stress. */
  facilitation: number;
  /** Host-specific soil pathogens: seedling and juvenile hazard rises with the number of conspecific adults nearby (Janzen-Connell). */
  pathogens: number;
  /** Predation of seeds and spores in the bank by unsimulated small animals; rises with local seed density. */
  seedPredation: number;
  /** Mycorrhizal feedback: inoculum builds up under host plants and decays without them; it raises rooted nutrient uptake at a carbon cost. */
  mycorrhizalFeedback: number;
  /** Decomposer activity: multiplier on litter decomposition and soil organic-matter mineralization (1 = reference rates). */
  decomposers: number;
}

/** Animal agents (stage 5): starting numbers; 0 switches a species off. */
export interface AnimalParams {
  /** Insect pollinators. With 0, the abiotic pollinator-activity field of stages 1 to 4 is used. */
  pollinators: number;
  /** Large grazing mammals. */
  grazers: number;
  /** Fruit-eating birds that disperse and destroy seeds of fleshy-fruited plants. */
  frugivores: number;
}

export function defaultClimate(): ClimateParams {
  return {
    meanTemp_C: 10,
    tempAmplitude_C: 10,
    tempLag_d: 28,
    tempAnomalySD_C: 2.5,
    tempAnomalyAR: 0.7,
    wetAfterWet: 0.62,
    wetAfterDry: 0.32,
    rainShape: 0.8,
    rainScale_mm: 6,
    precipScale: 1,
    dewEnabled: true,
    precipSeasonality: 0,
    tempTrend_C_per_decade: 0,
    precipTrend_pct_per_decade: 0,
    droughtsPerYear: 0.3,
    droughtLength_d: 20,
    heatWavesPerYear: 0.3,
    heatWaveLength_d: 5,
    heatWaveAnomaly_C: 6,
    lapseRate_C_per_m: 0.0065,
    prevailingWindToward_deg: 90,
    prevailingWindStrength: 0.3,
  };
}

export function defaultParams(): SimParams {
  return {
    climate: defaultClimate(),
    canopyExtinctionK: 0.5,
    seepage_mm_d: 4,
    filmThreshold: 0.5,
    filmMinHours: 2,
    soilWaterFertilization: 0.6,
    nutrientResupply_d: 0.01,
    censusInterval: 30,
    mutationRatePerLocus: 1e-3,
    mutationEffectSD: 0.05,
    maxIndividuals: 12000,
    maxSporophytesPerCell: 4,
    maxGametophytesPerCell: 6,
    maxSeedsPerCell: 6,
    maxCohortsPerCellPerKind: 2,
    eventLogLength: 400,
    censusLength: 1200,
    soilStep_d: 30,
    soilTimeAcceleration: 10,
    interception_mm_per_LAI: 0.3,
    drainage_d: 0.25,
    interflowShare: 0.6,
    fireIgnitionsPerYear: 0.1,
    fireSpread: 0.35,
    meadowGrazing: 0,
    floodToleranceDays: 10,
    interactions: { facilitation: 0.5, pathogens: 0.5, seedPredation: 0.5, mycorrhizalFeedback: 0.5, decomposers: 1 },
    animals: { pollinators: 0, grazers: 0, frugivores: 0 },
    nDeposition_gN_m2_yr: 1,
  };
}

/** The default demonstration scenario: every starter organism placed in suitable habitat. */
export function defaultScenario(): ScenarioSettings {
  return {
    name: 'Fourteen-lineage demonstration landscape',
    width: 48,
    height: 32,
    cellSize_m: 1,
    latitude_deg: 45,
    patchCount: 14,
    terrain: { tilt_m: 4, relief_m: 0.8, featureSize_cells: 10, valleyDepth_m: 0, streamThreshold_cells: 0, ponds: 1, boulderChance: 0.04 },
    // Dry, open ground is at the top (low y), wet ground at the bottom (high y).
    founders: [
      { templateId: 'moss', count: 20, region: { x0: 0, y0: 16, x1: 47, y1: 31 } },
      { templateId: 'liverwort', count: 14, region: { x0: 0, y0: 20, x1: 47, y1: 31 } },
      { templateId: 'hornwort', count: 14, region: { x0: 0, y0: 18, x1: 47, y1: 31 } },
      { templateId: 'clubmoss', count: 16, region: { x0: 0, y0: 8, x1: 47, y1: 31 } },
      { templateId: 'selaginella', count: 32, region: { x0: 0, y0: 18, x1: 30, y1: 31 } },
      { templateId: 'fern', count: 18, region: { x0: 0, y0: 14, x1: 24, y1: 31 } },
      { templateId: 'waterFern', count: 14, region: { x0: 0, y0: 25, x1: 47, y1: 31 } },
      { templateId: 'conifer', count: 10, region: { x0: 0, y0: 3, x1: 47, y1: 20 } },
      { templateId: 'cycad', count: 10, region: { x0: 0, y0: 0, x1: 30, y1: 14 } },
      { templateId: 'ginkgo', count: 10, region: { x0: 0, y0: 4, x1: 47, y1: 22 } },
      { templateId: 'ephedra', count: 12, region: { x0: 20, y0: 0, x1: 47, y1: 10 } },
      { templateId: 'annualHerb', count: 40, region: { x0: 16, y0: 0, x1: 47, y1: 20 } },
      { templateId: 'perennialHerb', count: 16, region: { x0: 16, y0: 2, x1: 47, y1: 24 } },
      { templateId: 'windShrub', count: 12, region: { x0: 0, y0: 20, x1: 47, y1: 31 } },
    ],
  };
}
