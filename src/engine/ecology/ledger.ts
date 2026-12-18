/**
 * Ecosystem budgets: carbon, water, nitrogen and phosphorus (stage 5).
 *
 * The ledger records, for each simulated calendar year, the fluxes that the model's processes
 * actually compute, as means over the whole map (g m-2 per year for elements, mm per year for
 * water), and the pools at the end of the year. It is an accounting layer: every number is summed
 * from the place in the code where the flux happens, so a budget that does not close shows a
 * modelling gap rather than hiding it.
 *
 * Carbon inputs are the simulated plants' GPP and the litterfall of the unsimulated overstory
 * (woodland trees represented only by canopy cover): (1 - canopy openness) x 300 gC m-2 yr-1
 * [E order of magnitude: temperate forest litterfall 200-400 gC m-2 yr-1; Chapin et al. 2011].
 *
 * Energy and matter are kept apart [E]. Plants acquire energy only from light (gross primary
 * production, GPP). Carbon fixed by photosynthesis returns to the air through plant respiration,
 * decomposer (heterotrophic) respiration, animal respiration and fire; the energy it carried is
 * dissipated as heat on the way and is never recycled to plants. Mineral nutrients (N, P) and
 * water do cycle: uptake, return in dead tissue, mineralization by decomposers, losses by leaching,
 * runoff and fire, inputs by deposition and rock weathering.
 *
 * Stoichiometry [A, typical values]: plant tissue and litter C:N 40 and C:P 400; soil organic matter
 * C:N 12 and C:P 100 (Cleveland & Liptzin 2007: soil C:N:P about 186:13:1, microbial biomass 60:7:1;
 * plant litter is much wider). Decomposers immobilize nutrients while turning wide-ratio litter into
 * narrow-ratio soil organic matter and mineralize them when that organic matter decays (Chapin,
 * Matson & Vitousek 2011, Principles of Terrestrial Ecosystem Ecology, ch. 7 and 9).
 *
 * Unit conversions of the map's soil indices [A]: nitrogen index 1 = 10 g available N m-2;
 * phosphorus index 1 = 2 g labile P m-2; organic matter 1% = 400 gC m-2 (top 30 cm).
 */
import type { LedgerYear, SimState } from '../core/types';
import { DAYS_PER_YEAR } from '../core/clock';
import type { Ctx } from '../core/context';

export const N_REF_G = 10;
export const P_REF_G = 2;
export const OM_GC_PER_PCT = 400;
export const CN_PLANT = 40;
export const CP_PLANT = 400;
export const CN_SOM = 12;
export const CP_SOM = 100;
/** Share of decomposed litter carbon that becomes soil organic matter; the rest is respired. */
export const LITTER_TO_SOM = 0.3;
const MAX_YEARS = 300;

export function emptyLedgerYear(year: number, startPools: LedgerYear['pools'] | null = null): LedgerYear {
  return {
    year, days: 0, startPools,
    carbon: { gpp: 0, autoResp: 0, growthResp: 0, litterfall: 0, overstoryLitter: 0, heteroResp: 0, fire: 0, grazed: 0, propagules: 0 },
    water: { precip: 0, interception: 0, evapotranspiration: 0, runoffOut: 0, percolation: 0, seepage: 0, storageChange: 0 },
    nitrogen: { deposition: 0, uptake: 0, returned: 0, mineralized: 0, leached: 0, fire: 0, unmet: 0 },
    phosphorus: { weathering: 0, uptake: 0, returned: 0, mineralized: 0, leached: 0, fire: 0, unmet: 0 },
    pools: { plantC: 0, litterC: 0, soilOrganicC: 0, soilWater: 0, surfaceWater: 0, availableN: 0, availableP: 0 },
  };
}

/** The ledger entry of the current calendar year (created on first use). */
export function ledgerNow(state: SimState): LedgerYear {
  const year = Math.floor(Math.max(0, state.tick - 1) / DAYS_PER_YEAR);
  const last = state.ledger[state.ledger.length - 1];
  if (last && last.year === year) return last;
  const y = emptyLedgerYear(year, last ? { ...last.pools } : null);
  // Until this year's first measurement, its pools are the previous year's end pools.
  if (last) y.pools = { ...last.pools };
  state.ledger.push(y);
  if (state.ledger.length > MAX_YEARS) state.ledger.splice(0, state.ledger.length - MAX_YEARS);
  return y;
}

/** Map area in m2. */
export function mapArea(state: SimState): number {
  const w = state.world;
  return w.width * w.height * w.cellSize_m ** 2;
}

/** Pools, as map means: plant carbon (structural, labile and stored, seeds included), litter, soil organic carbon, soil and surface water, available N and P. */
export function measurePools(ctx: Ctx): LedgerYear['pools'] {
  const s = ctx.state;
  const L = s.world.layers;
  const area = mapArea(s);
  const cellArea = s.world.cellSize_m ** 2;
  let plantC = 0;
  for (const ind of s.individuals) {
    if (!ind.alive) continue;
    plantC += ind.size.biomass_gC + Math.max(0, ind.resources.carbon_gC) + ind.resources.storage_gC;
  }
  const n = L.litter_gC_m2.length;
  let litter = 0, som = 0, sw = 0, surf = 0, N = 0, P = 0;
  for (let c = 0; c < n; c++) {
    litter += L.litter_gC_m2[c];
    som += L.organicMatter_pct[c] * OM_GC_PER_PCT;
    sw += L.soilWater_mm[c];
    surf += L.surfaceWater_mm[c];
    N += L.nitrogen[c] * N_REF_G;
    P += L.phosphorus[c] * P_REF_G;
  }
  const r = (x: number) => Math.round(x * 1000) / 1000;
  return { plantC: r(plantC / area), litterC: r((litter * cellArea) / area), soilOrganicC: r(som / n), soilWater: r(sw / n), surfaceWater: r(surf / n), availableN: r(N / n), availableP: r(P / n) };
}

/** Closes the current year's record: day count and end-of-day pools. Called daily (cheap enough at the census interval, so only then and at year end). */
export function ledgerDay(ctx: Ctx): void {
  const y = ledgerNow(ctx.state);
  y.days++;
  const doy = (ctx.state.tick - 1) % DAYS_PER_YEAR;
  if (doy === DAYS_PER_YEAR - 1 || ctx.state.tick % ctx.state.params.censusInterval === 0) y.pools = measurePools(ctx);
}

/** Budget residuals by element (null before start pools are known). */
export interface Closure { carbon: number | null; water: number | null; nitrogen: number | null; phosphorus: number | null }

/**
 * Budget residuals of a completed year, as (change in pools) - (inputs - outputs). A residual near
 * 0 means the fluxes account for the change; the rest is what processes outside the ledger did
 * (introductions of founders, spores and pollen leaving the map, soil acceleration, rounding).
 */
export function closure(y: LedgerYear): Closure {
  const prev = y.startPools ? { pools: y.startPools } : null;
  if (!prev) return { carbon: null, water: null, nitrogen: null, phosphorus: null };
  const c = y.carbon;
  const dC = (y.pools.plantC + y.pools.litterC + y.pools.soilOrganicC) - (prev.pools.plantC + prev.pools.litterC + prev.pools.soilOrganicC);
  const carbon = dC - (c.gpp + c.overstoryLitter - c.autoResp - c.growthResp - c.heteroResp - c.fire - c.grazed - c.propagules);
  const w = y.water;
  const dW = (y.pools.soilWater + y.pools.surfaceWater) - (prev.pools.soilWater + prev.pools.surfaceWater);
  const water = dW - (w.precip + w.seepage - w.interception - w.evapotranspiration - w.runoffOut - w.percolation);
  const n = y.nitrogen;
  const dN = y.pools.availableN - prev.pools.availableN;
  const nitrogen = dN - (n.deposition + n.mineralized - n.uptake - n.leached - n.fire);
  const p = y.phosphorus;
  const dP = y.pools.availableP - prev.pools.availableP;
  const phosphorus = dP - (p.weathering + p.mineralized - p.uptake - p.leached - p.fire);
  const r = (x: number) => Math.round(x * 100) / 100;
  return { carbon: r(carbon), water: r(water), nitrogen: r(nitrogen), phosphorus: r(phosphorus) };
}
