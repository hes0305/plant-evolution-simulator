/**
 * Hydrology and the surface water film [A].
 *
 * Soil water is a one-layer bucket per cell: rainfall infiltrates (wetter, lower cells receive
 * run-on, scaled by the static wetness index), evapotranspiration removes water in proportion to
 * the bucket's fill, and the wettest cells receive groundwater seepage. Lateral D8 routing arrives
 * with the environment engine (Prompt 5).
 *
 * The surface water film is a separate variable (design spec section 3.1): a 0..1 index plus a
 * duration in hours, set by rain, dew and saturated ground. It gates swimming sperm in bryophytes,
 * lycophytes and ferns and the hydration of poikilohydric gametophytes. It is not soil moisture,
 * and it plays no role in seed-plant fertilization.
 */
import type { World, Weather } from '../core/types';


/** Potential evapotranspiration (mm d-1) from temperature and light [A]. */
export function pet_mm(w: Weather): number {
  return Math.max(0, 0.6 + 0.16 * w.tmean_C) * (w.par_mol / 30);
}

export function updateHydrology(world: World, w: Weather, seepage_mm_d: number): void {
  const L = world.layers;
  const pet = pet_mm(w);
  const n = world.width * world.height;
  for (let c = 0; c < n; c++) {
    const wet = L.wetness[c];
    const whc = L.whc_mm[c];
    let sw = L.soilWater_mm[c];
    sw += w.precip_mm * (0.7 + 0.6 * wet);
    sw -= pet * (sw / whc);
    if (wet > 0.7) sw += (wet - 0.7) / 0.3 * seepage_mm_d;
    sw = Math.max(0, Math.min(whc, sw));
    L.soilWater_mm[c] = (Math.round(sw * 100) / 100 || 0);
    const moist = sw / whc;

    const rainFilm = Math.min(1, w.precip_mm / 3);
    const dewFilm = w.dew ? 0.55 : 0;
    let film = Math.max(rainFilm, dewFilm) * (0.75 + 0.35 * wet);
    let hours = w.wet ? 4 + 14 * Math.min(1, w.precip_mm / 10) : w.dew ? 3 : 0;
    if (moist > 0.85 && L.substrate[c] === 0) { film = Math.max(film, 0.6); hours = Math.max(hours, 6); }
    film = Math.min(1, film);
    L.film[c] = (Math.round(film * 1000) / 1000 || 0);
    L.filmHours[c] = film > 0 ? Math.min(24, (Math.round(hours * (0.7 + 0.6 * wet) * 10) / 10 || 0)) : 0;
  }
}

/** Pollinator activity field [A]: warm, dry, open cells are visited more. */
export function updatePollinators(world: World, w: Weather): void {
  const L = world.layers;
  const warm = Math.max(0, Math.min(1, (w.tmean_C - 8) / 10));
  const rain = w.wet ? 0.3 : 1;
  for (let c = 0; c < L.pollinators.length; c++) {
    L.pollinators[c] = (Math.round(warm * rain * (0.4 + 0.6 * L.canopyOpenness[c]) * 1000) / 1000 || 0);
  }
}

/** Mineral-nutrient resupply [A]: plant-available nutrients relax toward the cell's fertility (mineralization and deposition). */
export function updateNutrients(world: World, rate_d: number): void {
  const L = world.layers;
  for (let c = 0; c < L.soilNutrients.length; c++) {
    const v = L.soilNutrients[c] + rate_d * (L.fertility[c] - L.soilNutrients[c]);
    L.soilNutrients[c] = (Math.round(v * 1e5) / 1e5 || 0);
  }
}
