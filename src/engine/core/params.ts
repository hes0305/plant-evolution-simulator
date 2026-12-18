/**
 * Scenario settings and global model parameters. Every number here is a model default chosen for
 * playability and testability, not a biological constant (design spec section 9). Units are in
 * the field names. Lineage-specific parameters live in each life-cycle template.
 */
import type { TemplateId } from './types';

export const SIM_VERSION = '0.1.0';
export const SCHEMA_VERSION = 1;

export interface FounderSpec {
  templateId: TemplateId;
  /** Number of founder individuals to place. */
  count: number;
  /** Optional rectangle (cell coordinates, inclusive) to place founders in; whole world if absent. */
  region?: { x0: number; y0: number; x1: number; y1: number };
}

export interface ScenarioSettings {
  name: string;
  width: number;
  height: number;
  cellSize_m: number;
  latitude_deg: number;
  /** Number of Voronoi habitat patches. */
  patchCount: number;
  founders: FounderSpec[];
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
  maxSeedsPerCell: number;
  maxCohortsPerCell: number;
  /** Events kept in the rolling log. */
  eventLogLength: number;
  /** Census records kept. */
  censusLength: number;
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
  };
}

export function defaultParams(): SimParams {
  return {
    climate: defaultClimate(),
    canopyExtinctionK: 0.5,
    seepage_mm_d: 4,
    filmThreshold: 0.5,
    filmMinHours: 2,
    censusInterval: 30,
    mutationRatePerLocus: 1e-3,
    mutationEffectSD: 0.05,
    maxIndividuals: 12000,
    maxSporophytesPerCell: 4,
    maxGametophytesPerCell: 6,
    maxSeedsPerCell: 6,
    maxCohortsPerCell: 6,
    eventLogLength: 400,
    censusLength: 1200,
  };
}

/** The default demonstration scenario: every starter organism placed in suitable habitat. */
export function defaultScenario(): ScenarioSettings {
  return {
    name: 'Five-lineage demonstration meadow',
    width: 48,
    height: 32,
    cellSize_m: 1,
    latitude_deg: 45,
    patchCount: 14,
    founders: [
      { templateId: 'moss', count: 30, region: { x0: 0, y0: 16, x1: 47, y1: 31 } },
      { templateId: 'selaginella', count: 40, region: { x0: 0, y0: 20, x1: 30, y1: 31 } },
      { templateId: 'fern', count: 30, region: { x0: 0, y0: 14, x1: 24, y1: 31 } },
      { templateId: 'conifer', count: 14, region: { x0: 0, y0: 3, x1: 47, y1: 20 } },
      { templateId: 'annualHerb', count: 60, region: { x0: 16, y0: 0, x1: 47, y1: 20 } },
    ],
  };
}
