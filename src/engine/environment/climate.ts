/**
 * Climate (long-term statistics) and its record [A]. `climateNormals` gives the expected monthly
 * conditions implied by the climate parameters (for the in-app climate table); `recordClimate`
 * accumulates the realized daily weather into one record per simulated year (state.climateLog),
 * so weather (what happened) and climate (what was expected) can be compared.
 */
import type { ClimateYear, SimState } from '../core/types';
import type { ClimateParams } from '../core/params';
import { DAYS_PER_YEAR, dayLength_h } from '../core/clock';
import { climateAt, normalTemp_C, seasonalWetFactor } from './weather';

export interface MonthNormal {
  month: number;
  meanTemp_C: number;
  precip_mm: number;
  wetDays: number;
  dayLength_h: number;
}

/** Expected monthly normals (12 months of 365/12 days, month 0 starting at the spring equinox). */
export function climateNormals(c: ClimateParams, latitude_deg: number, year = 0): MonthNormal[] {
  const out: MonthNormal[] = [];
  const len = DAYS_PER_YEAR / 12;
  // Drought spells remove about 85% of wet days for droughtsPerYear x droughtLength_d days a year.
  const droughtShare = Math.min(1, (c.droughtsPerYear * c.droughtLength_d) / DAYS_PER_YEAR);
  const heatShare = Math.min(1, (c.heatWavesPerYear * c.heatWaveLength_d) / DAYS_PER_YEAR);
  for (let m = 0; m < 12; m++) {
    let t = 0, wet = 0, dl = 0;
    for (let d = 0; d < len; d++) {
      const day = Math.floor(m * len + d);
      const f = seasonalWetFactor(c, day);
      const ww = Math.min(0.97, c.wetAfterWet * f), wd = Math.min(0.97, c.wetAfterDry * f);
      const pWet = wd / (1 - ww + wd); // stationary wet-day probability of the Markov chain
      wet += pWet;
      // Expected daily mean: the normal, minus 1.5 degC on wet days, plus drought (+1) and heat-wave
      // days (warm half of the year only), as drawn in drawWeather.
      const normal = normalTemp_C(c, day, year);
      const warm = normal > climateAt(c, year).meanTemp_C;
      t += normal - 1.5 * pWet * (1 - 0.85 * droughtShare) + droughtShare + (warm ? 2 * heatShare * c.heatWaveAnomaly_C : 0);
      dl += dayLength_h(latitude_deg, day);
    }
    const meanAmount = c.rainShape * c.rainScale_mm * climateAt(c, year).precipFactor;
    const wetDays = wet * (1 - 0.85 * droughtShare);
    out.push({ month: m, meanTemp_C: Math.round((t / len) * 10) / 10, precip_mm: Math.round(wetDays * meanAmount), wetDays: Math.round(wetDays * 10) / 10, dayLength_h: Math.round((dl / len) * 10) / 10 });
  }
  return out;
}

function newYear(year: number): ClimateYear {
  return { year, days: 0, meanTemp_C: 0, precip_mm: 0, wetDays: 0, frostDays: 0, hotDays: 0, droughtDays: 0, heatWaveDays: 0, minTemp_C: 999, maxTemp_C: -999, fires: 0, burnedCells: 0 };
}

/** Current year's climate record (created on first use). */
export function currentClimateYear(state: SimState): ClimateYear {
  const year = Math.floor((state.tick - 1) / DAYS_PER_YEAR);
  let rec = state.climateLog[state.climateLog.length - 1];
  if (!rec || rec.year !== year) {
    rec = newYear(year);
    state.climateLog.push(rec);
    if (state.climateLog.length > 500) state.climateLog.shift();
  }
  return rec;
}

/** Adds today's weather to the current year's record. */
export function recordClimate(state: SimState): void {
  const w = state.weather;
  const rec = currentClimateYear(state);
  rec.meanTemp_C = Math.round(((rec.meanTemp_C * rec.days + w.tmean_C) / (rec.days + 1)) * 100) / 100;
  rec.days += 1;
  rec.precip_mm = Math.round((rec.precip_mm + w.precip_mm) * 10) / 10;
  if (w.wet) rec.wetDays++;
  if (w.tmin_C < 0) rec.frostDays++;
  if (w.tmax_C >= 30) rec.hotDays++;
  if (w.droughtDaysLeft > 0) rec.droughtDays++;
  if (w.heatDaysLeft > 0) rec.heatWaveDays++;
  if (w.tmin_C < rec.minTemp_C) rec.minTemp_C = w.tmin_C;
  if (w.tmax_C > rec.maxTemp_C) rec.maxTemp_C = w.tmax_C;
}
