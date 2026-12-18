/**
 * Hydrology and the surface water film [A] (stage 4).
 *
 * Daily water balance per cell, routed from the highest cell to the lowest (D8 receivers from
 * terrain.ts), so water moves downslope within the day:
 *  1. Interception: rain held on leaves (simulated plants plus the unsimulated overstory) and
 *     evaporated: min(rain, interception_mm_per_LAI x LAI).
 *  2. Infiltration up to the cell's infiltration capacity (texture, organic matter, trampling);
 *     the rest is infiltration-excess runoff. Water beyond the water-holding capacity is
 *     saturation-excess runoff. Runoff flows to the receiver cell (run-on) and infiltrates there;
 *     at the world edge it leaves; in a closed depression it ponds.
 *  3. Evapotranspiration in proportion to soil-water fill, scaled by the cell's relative radiation.
 *  4. Drainage above 75% of capacity (faster in sand); `interflowShare` moves downslope as
 *     interflow, the rest percolates below the root zone (recorded for leaching).
 *  5. Groundwater: where the water table is within 0.9 m of the surface, capillary rise and
 *     seepage add water (`seepage_mm_d` at the surface).
 *  6. Ponds and streams hold surface water; ponds overflow above 400 mm, streams pass water on.
 *     Ground with more than 10 mm standing water is flooded (floodDays counts consecutive days).
 *
 * The surface water film is a separate variable (design spec section 3.1): a 0..1 index plus a
 * duration in hours, set by rain, dew, saturated soil and standing water. It gates swimming sperm
 * in bryophytes, lycophytes and ferns and the hydration of poikilohydric gametophytes. It is not
 * soil moisture, and it plays no role in seed-plant fertilization.
 */
import type { World, Weather } from '../core/types';
import { SUBSTRATE, WATER } from '../core/types';
import type { SimParams } from '../core/params';
import { flowOrder } from './terrain';

/** Potential evapotranspiration (mm d-1) from temperature and light [A]. */
export function pet_mm(w: Weather): number {
  return Math.max(0, 0.6 + 0.16 * w.tmean_C) * (w.par_mol / 30);
}

const POND_CAPACITY_MM = 400;
const STREAM_BASE_MM = 40;

/** Daily water fluxes summed over cells (mm x cells; divide by the cell count for map means). Stage 5 ledger. */
export interface WaterFluxes { precip: number; interception: number; evapotranspiration: number; runoffOut: number; percolation: number; seepage: number }

export function updateHydrology(world: World, w: Weather, p: SimParams): WaterFluxes {
  const L = world.layers;
  const fx: WaterFluxes = { precip: 0, interception: 0, evapotranspiration: 0, runoffOut: 0, percolation: 0, seepage: 0 };
  const pet0 = pet_mm(w);
  const n = world.width * world.height;
  const runon = new Float64Array(n);
  const sub = new Float64Array(n);
  const cellArea = world.cellSize_m ** 2;
  const W = world.width, H = world.height;
  const r2 = (x: number) => (Math.round(x * 100) / 100 || 0);
  for (const c of flowOrder(world)) {
    const to = L.flowTo[c];
    const pet = pet0 * L.radiation[c];
    const wcode = L.water[c];
    fx.precip += w.precip_mm;
    if (wcode === WATER.pond || wcode === WATER.stream) {
      const avail = L.surfaceWater_mm[c] + w.precip_mm + runon[c] + sub[c];
      const evap = Math.min(avail, pet * 1.1);
      fx.evapotranspiration += evap;
      let sw = avail - evap;
      const cap = wcode === WATER.pond ? POND_CAPACITY_MM : STREAM_BASE_MM;
      if (sw > cap) { if (to >= 0) runon[to] += sw - cap; else fx.runoffOut += sw - cap; sw = cap; }
      const swR = r2(Math.max(0, sw));
      L.surfaceWater_mm[c] = swR;
      // Water bodies keep their soil saturated; the change is booked as seepage from groundwater.
      fx.seepage += L.whc_mm[c] - L.soilWater_mm[c];
      L.soilWater_mm[c] = L.whc_mm[c];
      L.floodDays[c] = L.surfaceWater_mm[c] > 10 ? L.floodDays[c] + 1 : 0;
      L.film[c] = 1;
      L.filmHours[c] = 24;
      continue;
    }
    const whc = L.whc_mm[c];
    const lai = L.leafArea_m2[c] / cellArea + 4 * (1 - L.canopyOpenness[c]);
    const intercepted = Math.min(w.precip_mm, p.interception_mm_per_LAI * lai);
    fx.interception += intercepted;
    const input = w.precip_mm - intercepted + runon[c] + L.surfaceWater_mm[c];
    const inf = Math.min(input, L.infiltration_mm_d[c]);
    let excess = input - inf;
    let sw = L.soilWater_mm[c] + inf + sub[c];
    const et = Math.min(sw, pet * (sw / whc));
    sw -= et;
    fx.evapotranspiration += et;
    const wt = L.waterTable_m[c];
    if (wt < 0.9) { const sp = p.seepage_mm_d * (1 - Math.max(0, wt) / 0.9); sw += sp; fx.seepage += sp; }
    // Drainage above 75% of capacity.
    const drain = Math.max(0, sw - 0.75 * whc) * p.drainage_d * (0.4 + L.sand_pct[c] / 100);
    sw -= drain;
    const inter = to >= 0 ? drain * p.interflowShare : 0;
    if (to >= 0) sub[to] += inter;
    L.percolation_mm[c] += drain - inter;
    fx.percolation += drain - inter;
    if (sw > whc) { excess += sw - whc; sw = whc; }
    sw = Math.max(0, sw);
    // Excess water: routed downslope, lost at the world edge, or ponded in a closed depression.
    const x = c % W, y = (c - x) / W;
    const edge = x === 0 || y === 0 || x === W - 1 || y === H - 1;
    let ponded = 0;
    if (excess > 0) {
      if (to >= 0) { runon[to] += excess; L.runoff_mm[c] += excess; }
      else if (!edge || wt < 0.2) ponded = excess;
      else fx.runoffOut += excess;
    }
    if (ponded > 0) { const ev = Math.min(ponded, pet); fx.evapotranspiration += ev; ponded -= ev; }
    L.surfaceWater_mm[c] = r2(ponded);
    L.floodDays[c] = ponded > 10 ? L.floodDays[c] + 1 : 0;
    L.soilWater_mm[c] = r2(sw);
    const moist = sw / whc;

    const wet = L.wetness[c];
    const rainFilm = Math.min(1, w.precip_mm / 3);
    const dewFilm = w.dew ? 0.55 : 0;
    let film = Math.max(rainFilm, dewFilm) * (0.75 + 0.35 * wet);
    let hours = w.wet ? 4 + 14 * Math.min(1, w.precip_mm / 10) : w.dew ? 3 : 0;
    if (moist > 0.85 && L.substrate[c] === SUBSTRATE.soil) { film = Math.max(film, 0.6); hours = Math.max(hours, 6); }
    if (wcode === WATER.marsh) { film = Math.max(film, 0.7); hours = Math.max(hours, 12); }
    if (ponded > 5) { film = 1; hours = 24; }
    film = Math.min(1, film);
    L.film[c] = (Math.round(film * 1000) / 1000 || 0);
    L.filmHours[c] = film > 0 ? Math.min(24, (Math.round(hours * (0.7 + 0.6 * wet) * 10) / 10 || 0)) : 0;
  }
  return fx;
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
