/**
 * Daily weather generator [A], after Richardson (1981): a two-state (wet/dry) Markov chain for
 * precipitation occurrence, gamma-distributed wet-day amounts, and temperature as a seasonal
 * sinusoid plus an AR(1) anomaly, cooler on wet days.
 *
 * Weather versus climate (stage 4): `ClimateParams` are the long-term statistics (means,
 * seasonality, persistence, extreme-event frequencies, trends); the weather is one random daily
 * draw from them. Climate trends shift the statistics year by year; the observed climate of each
 * simulated year is recorded in `state.climateLog` (climate.ts), so a run's realized climate can be
 * compared with the climate it was drawn from.
 *
 * Additions in stage 4: rainfall seasonality (wet-day probability x (1 + s x sin(season))), drought
 * spells (wet-day probability x 0.15 for an exponential number of days), summer heat waves (an extra
 * anomaly for a few days), long-term temperature and rainfall trends, and a prevailing wind toward
 * which the daily wind direction is pulled. One weather draw per day is shared by the whole world;
 * cells differ through the static microclimate (terrain.ts: lapse rate, slope and aspect).
 */
import type { Weather } from '../core/types';
import type { ClimateParams } from '../core/params';
import type { Rng } from '../core/rng';
import { DAYS_PER_YEAR, dayLength_h } from '../core/clock';

/** Climate statistics in force in a given (fractional) year of the run, after applying trends. */
export function climateAt(c: ClimateParams, year: number): { meanTemp_C: number; precipFactor: number } {
  return {
    meanTemp_C: c.meanTemp_C + c.tempTrend_C_per_decade * (year / 10),
    precipFactor: Math.max(0, c.precipScale * (1 + (c.precipTrend_pct_per_decade / 100) * (year / 10))),
  };
}

/** Mean daily temperature normal for a day of year (day 0 = spring equinox), in a given year of the run. */
export function normalTemp_C(c: ClimateParams, dayOfYear: number, year = 0): number {
  // sin peaks a quarter-year after day 0 (summer solstice), shifted by the seasonal lag.
  return climateAt(c, year).meanTemp_C + c.tempAmplitude_C * Math.sin((2 * Math.PI * (dayOfYear - c.tempLag_d)) / DAYS_PER_YEAR);
}

/** Wet-day probability multiplier from rainfall seasonality (peaks at midsummer when s > 0). */
export function seasonalWetFactor(c: ClimateParams, dayOfYear: number): number {
  return Math.max(0.05, 1 + c.precipSeasonality * Math.sin((2 * Math.PI * dayOfYear) / DAYS_PER_YEAR));
}

/** Prevailing wind direction in screen radians (x east, y south) from degrees clockwise from north. */
export function prevailingWind_rad(c: ClimateParams): number {
  return ((c.prevailingWindToward_deg - 90) * Math.PI) / 180;
}

export function initialWeather(latitude_deg: number): Weather {
  return {
    wet: false, precip_mm: 0, tmin_C: 0, tmax_C: 0, tmean_C: 0, anomaly_C: 0, rh_pct: 70,
    dew: false, dayLength_h: dayLength_h(latitude_deg, 0), par_mol: 0, windDir_rad: 0, windSpeed_ms: 2,
    droughtDaysLeft: 0, heatDaysLeft: 0,
  };
}

/**
 * Draws one day of weather. `rng` is the weather stream; `events` (the climate stream) draws the
 * starts and lengths of drought spells and heat waves, so changing their frequency does not shift
 * the day-to-day sequence. `year` is the fractional year of the run (for trends).
 */
export function drawWeather(prev: Weather, c: ClimateParams, latitude_deg: number, dayOfYear: number, rng: Rng, events?: Rng, year = 0): Weather {
  let droughtLeft = Math.max(0, (prev.droughtDaysLeft ?? 0) - 1);
  let heatLeft = Math.max(0, (prev.heatDaysLeft ?? 0) - 1);
  const normal = normalTemp_C(c, dayOfYear, year);
  if (events) {
    if (droughtLeft === 0 && c.droughtsPerYear > 0 && events.chance(c.droughtsPerYear / DAYS_PER_YEAR)) droughtLeft = Math.max(3, Math.round(events.exponential(c.droughtLength_d)));
    // Heat waves start only in the warm half of the year (rate doubled there to keep the annual expectation).
    const warmHalf = normal > climateAt(c, year).meanTemp_C;
    if (heatLeft === 0 && warmHalf && c.heatWavesPerYear > 0 && events.chance((2 * c.heatWavesPerYear) / DAYS_PER_YEAR)) heatLeft = Math.max(2, Math.round(events.exponential(c.heatWaveLength_d)));
  }
  const pWet0 = (prev.wet ? c.wetAfterWet : c.wetAfterDry) * seasonalWetFactor(c, dayOfYear) * (droughtLeft > 0 ? 0.15 : 1);
  const wet = rng.chance(Math.min(0.97, pWet0));
  const precipF = climateAt(c, year).precipFactor;
  const precip = wet ? (Math.round(rng.gamma(c.rainShape, c.rainScale_mm) * precipF * 10) / 10 || 0) : 0;
  const anomaly = c.tempAnomalyAR * prev.anomaly_C + Math.sqrt(1 - c.tempAnomalyAR ** 2) * rng.normal(0, c.tempAnomalySD_C);
  const tmean = normal + anomaly - (wet ? 1.5 : 0) + (heatLeft > 0 ? c.heatWaveAnomaly_C : 0) + (droughtLeft > 0 ? 1 : 0);
  const range = wet ? rng.range(4, 7) : rng.range(8, 13) + (heatLeft > 0 || droughtLeft > 0 ? 2 : 0);
  const rhBase = wet ? 92 : 66 + rng.normal(0, 9) + (dayOfYear > 180 && dayOfYear < 300 ? 8 : 0) - (droughtLeft > 0 ? 15 : 0) - (heatLeft > 0 ? 10 : 0);
  const rh = Math.max(15, Math.min(100, rhBase));
  const dew = c.dewEnabled && !wet && rh > 78 && range > 8;
  const dl = dayLength_h(latitude_deg, dayOfYear);
  // PAR [A]: scales with day length and a seasonal solar-elevation term; cloud cover on wet days.
  const solar = 0.55 + 0.45 * Math.sin((2 * Math.PI * dayOfYear) / DAYS_PER_YEAR); // peaks at the solstice
  const parClear = 2.2 * dl * solar + 4;
  const par = parClear * (wet ? 0.45 : rng.range(0.8, 1));
  // Wind direction: a random walk pulled toward the prevailing direction.
  const pw = prevailingWind_rad(c);
  const diff = Math.atan2(Math.sin(pw - prev.windDir_rad), Math.cos(pw - prev.windDir_rad));
  const windDir = (prev.windDir_rad + rng.normal(0, 0.6) + c.prevailingWindStrength * diff + 4 * Math.PI) % (2 * Math.PI);
  const windSpeed = Math.max(0.2, Math.min(12, prev.windSpeed_ms * 0.6 + rng.exponential(1.4)));
  const r2 = (x: number) => (Math.round(x * 100) / 100 || 0);
  return {
    wet,
    precip_mm: precip,
    tmin_C: r2(tmean - range / 2),
    tmax_C: r2(tmean + range / 2),
    tmean_C: r2(tmean),
    anomaly_C: r2(anomaly),
    rh_pct: r2(rh),
    dew,
    dayLength_h: r2(dl),
    par_mol: r2(par),
    windDir_rad: r2(windDir),
    windSpeed_ms: r2(windSpeed),
    droughtDaysLeft: droughtLeft,
    heatDaysLeft: heatLeft,
  };
}
