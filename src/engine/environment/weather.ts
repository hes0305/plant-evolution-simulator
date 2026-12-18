/**
 * Daily weather generator [A], after Richardson (1981): a two-state (wet/dry) Markov chain for
 * precipitation occurrence, gamma-distributed wet-day amounts, and temperature as a seasonal
 * sinusoid plus an AR(1) anomaly, cooler on wet days. One weather draw per day is shared by the
 * whole world in this stage (the default world is 48 m x 32 m, where spatial weather variation is
 * negligible); elevation lapse-rate corrections arrive with the environment engine (Prompt 5).
 */
import type { Weather } from '../core/types';
import type { ClimateParams } from '../core/params';
import type { Rng } from '../core/rng';
import { DAYS_PER_YEAR, dayLength_h } from '../core/clock';

/** Mean daily temperature normal for a day of year (day 0 = spring equinox). */
export function normalTemp_C(c: ClimateParams, dayOfYear: number): number {
  // sin peaks a quarter-year after day 0 (summer solstice), shifted by the seasonal lag.
  return c.meanTemp_C + c.tempAmplitude_C * Math.sin((2 * Math.PI * (dayOfYear - c.tempLag_d)) / DAYS_PER_YEAR);
}

export function initialWeather(latitude_deg: number): Weather {
  return {
    wet: false, precip_mm: 0, tmin_C: 0, tmax_C: 0, tmean_C: 0, anomaly_C: 0, rh_pct: 70,
    dew: false, dayLength_h: dayLength_h(latitude_deg, 0), par_mol: 0, windDir_rad: 0, windSpeed_ms: 2,
  };
}

export function drawWeather(prev: Weather, c: ClimateParams, latitude_deg: number, dayOfYear: number, rng: Rng): Weather {
  const pWet = prev.wet ? c.wetAfterWet : c.wetAfterDry;
  const wet = rng.chance(pWet);
  const precip = wet ? (Math.round(rng.gamma(c.rainShape, c.rainScale_mm) * c.precipScale * 10) / 10 || 0) : 0;
  const anomaly = c.tempAnomalyAR * prev.anomaly_C + Math.sqrt(1 - c.tempAnomalyAR ** 2) * rng.normal(0, c.tempAnomalySD_C);
  const tmean = normalTemp_C(c, dayOfYear) + anomaly - (wet ? 1.5 : 0);
  const range = wet ? rng.range(4, 7) : rng.range(8, 13);
  const rhBase = wet ? 92 : 66 + rng.normal(0, 9) + (dayOfYear > 180 && dayOfYear < 300 ? 8 : 0);
  const rh = Math.max(25, Math.min(100, rhBase));
  const dew = c.dewEnabled && !wet && rh > 78 && range > 8;
  const dl = dayLength_h(latitude_deg, dayOfYear);
  // PAR [A]: scales with day length and a seasonal solar-elevation term; cloud cover on wet days.
  const solar = 0.55 + 0.45 * Math.sin((2 * Math.PI * dayOfYear) / DAYS_PER_YEAR); // peaks at the solstice
  const parClear = 2.2 * dl * solar + 4;
  const par = parClear * (wet ? 0.45 : rng.range(0.8, 1));
  const windDir = (prev.windDir_rad + rng.normal(0, 0.6) + 2 * Math.PI) % (2 * Math.PI);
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
  };
}
