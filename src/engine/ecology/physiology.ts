/**
 * Daily resource economy [A] (design spec section 3.3; stage 3).
 *
 * Per individual and day, in this order:
 *  1. Signals and the gene-regulatory network (development.ts): the network reads day length,
 *     temperature, water, light, carbon, size, age, chilling and nutrient status.
 *  2. Acquisition. Carbon gain = photosynthetic area x maximum rate x light response x temperature
 *     response x water response x nutrient factor x mineral-stress factor, all multiplicative (no
 *     favourable factor compensates for a missing one). Light is attenuated by taller plants'
 *     leaf area in the cell (Beer-Lambert). Mineral nutrients: vascular sporophytes take them up
 *     through roots (factor 1 - exp(-3 x soil nutrients x root fraction / 0.3 x uptake trait));
 *     bryophyte gametophytes and other rootless stages only by surface and rhizoid uptake from
 *     soil solution and the water film. Mycoheterotrophic stages gain carbon from the fungus.
 *  3. Costs. Maintenance respiration (Q10 = 2) scaled by the respiration trait and by defense;
 *     construction costs (only 75% of invested carbon becomes tissue); a small tissue turnover.
 *  4. Allocation of new growth to roots or rhizoids, leaves and stems (development modules), and
 *     of surplus carbon to storage (storage module). A deficit draws on storage before tissue.
 *  5. Soil nutrients taken up are removed from the cell (resupplied in the fields phase).
 * Trade-offs: allocation fractions sum to 1; the physiology QTLs are pleiotropic with opposing
 * effects (e.g. photosynthesis raises respiration; drought tolerance lowers photosynthesis); defense
 * and storage cost carbon; reproduction draws on the same carbon pool.
 *  6. Stage 5: the same uptake removes nitrogen (tissue C:N 40) and phosphorus (C:P 400) from the
 *     cell's N and P pools (ledger.ts), so growth draws soils down and the fertility index follows;
 *     carbon fluxes (GPP, respiration, construction cost, turnover) are added to the year's ledger.
 *     Facilitation, mycorrhizal benefit and pathogen load modify acquisition (interactions.ts).
 * Simplified: the uptake factor reads one combined nutrient index (fertility from N, P, K, Ca, Mg),
 * no explicit plant water balance (soil moisture sets a water factor), no root competition beyond
 * the shared cell nutrient pool.
 */
import type { Ctx } from '../core/context';
import type { Individual } from '../core/types';
import { stageDef, updateSize } from '../organisms/individual';
import { soilMoistureFraction } from '../environment/world';
import { signalsFor, stepDevelopment, mod, allocation, hasRoots, DEFAULT_ROOT, DEFAULT_RHIZOID } from './development';
import { edaphicFactors, lightHalfSat } from './niche';
import { ledgerNow, mapArea, CN_PLANT, CP_PLANT, N_REF_G, P_REF_G } from './ledger';
import { interactionEffects } from './interactions';

export function tempResponse(t: number, base: number, opt: number, max = 35): number {
  if (t <= base || t >= max) return 0;
  if (t <= opt) return (t - base) / (opt - base);
  return (max - t) / (max - opt);
}

export function isHydrated(ctx: Ctx, ind: Individual): boolean {
  const L = ctx.state.world.layers;
  return L.film[ind.cell] > 0.15 || (L.substrate[ind.cell] === 0 && soilMoistureFraction(ctx.state.world, ind.cell) > 0.55);
}

/** Soil nutrients removed per gC of new structural tissue per m2 of cell [A]. */
const NUTRIENT_PER_GC = 0.0015;
/**
 * The regulatory network is updated every GRN_INTERVAL_D days for active individuals and every
 * GRN_SEED_INTERVAL_D days for dormant seeds, staggered by individual id [A: a performance limit;
 * the network is a slow regulator, so a 2-day step changes little].
 */
export const GRN_INTERVAL_D = 2;
export const GRN_SEED_INTERVAL_D = 5;
/** Daily tissue turnover (fraction of structural biomass) [A]. */
const TURNOVER_D = 0.0002;

const r7 = (x: number) => (Math.round(x * 1e7) / 1e7 || 0);

/** Mineral-nutrient supply factor 0..1 for an individual in a cell. */
export function nutrientFactor(ctx: Ctx, ind: Individual, rooted: boolean): number {
  const L = ctx.state.world.layers;
  const soil = L.soilNutrients[ind.cell];
  const eff = Math.exp(0.2 * (ind.traits.nutrientUptake ?? 0));
  if (rooted) return 1 - Math.exp(-3 * soil * (ind.size.rootFraction / DEFAULT_ROOT) * eff);
  // Surface and rhizoid uptake (bryophytes, prothalli): soil solution plus the water film.
  const surface = 0.5 * soil + 0.5 * Math.min(1, L.film[ind.cell] + 0.3);
  return 1 - Math.exp(-3 * surface * (0.8 + 0.2 * ind.size.rootFraction / DEFAULT_RHIZOID) * eff);
}

export function physiologyPhase(ctx: Ctx): void {
  const state = ctx.state;
  const L = state.world.layers;
  const w = state.weather;
  const k = state.params.canopyExtinctionK;
  const cellArea = state.world.cellSize_m ** 2;
  const chillReset = ctx.cal.dayOfYear === 182;
  const floodDays = state.params.floodToleranceDays;
  const area = mapArea(state);
  let gppSum = 0, respSum = 0, growthRespSum = 0, litterSum = 0, nUp = 0, pUp = 0, nUnmet = 0, pUnmet = 0;

  for (const [cell, members] of ctx.byCell) {
    const moist = soilMoistureFraction(state.world, cell);
    // Microclimate: the station temperature plus the cell's lapse-rate and aspect offset.
    const tCell = w.tmean_C + L.tempOffset_C[cell];
    const q10 = Math.pow(2, (tCell - 15) / 10);
    const cold = tCell < 5;
    // Light: sort by height, accumulate leaf area of taller plants.
    const byHeight: Individual[] = [];
    for (const m of members) {
      if (!m.alive) continue;
      const sd = stageDef(ctx, m);
      if (sd.lifestyle === 'seed') {
        // Dormant seeds respire from their reserves; their network still reads temperature, water and chilling.
        m.health.dormant = true;
        const seedResp = Math.min(Math.max(0, m.resources.carbon_gC), m.size.biomass_gC * sd.physiology.resp_d * 0.1);
        respSum += seedResp;
        m.resources.carbon_gC = Math.max(0, r7(m.resources.carbon_gC - seedResp));
        if ((state.tick + m.id) % GRN_SEED_INTERVAL_D === 0) stepDevelopment(m, signalsFor(ctx, m, sd, { moisture: moist, hydrated: false, lightRel: 0.5, nutrientStatus: 0.5 }));
        continue;
      }
      byHeight.push(m);
    }
    byHeight.sort((a, b) => b.size.height_m - a.size.height_m || a.id - b.id);
    // Light at the top of the simulated layer: overstory openness, slope/aspect radiation, and side
    // shading by tall plants in neighbouring cells.
    const parTop = w.par_mol * L.canopyOpenness[cell] * L.radiation[cell] * Math.exp(-k * L.sideShade[cell]);
    let laiAbove = 0;
    let nutrientDraw = 0;
    let litterIn = 0;
    let cellN = 0, cellP = 0;

    for (const ind of byHeight) {
      const sd = stageDef(ctx, ind);
      const ph = sd.physiology;
      const t = ind.traits;
      const light = parTop * Math.exp(-k * laiAbove);
      if (sd.lifestyle === 'freeLiving' && ind.size.leafArea_m2 > 0) laiAbove += ind.size.leafArea_m2 / cellArea;
      if (cold && !chillReset) ind.reproduction.chillDays++;
      else if (chillReset) ind.reproduction.chillDays = 0;

      // Water.
      const rooted = hasRoots(ind, sd);
      const hydrated = sd.poikilohydric ? isHydrated(ctx, ind) : moist > 0.3;
      let dormant = false;
      let waterF = 1;
      if (sd.poikilohydric) {
        dormant = !hydrated;
      } else if (sd.lifestyle === 'freeLiving') {
        const rootShift = rooted ? 0.08 * (ind.size.rootFraction / DEFAULT_ROOT - 1) : 0;
        const wilt = Math.max(0.02, ph.wilt - 0.05 * (t.waterUse ?? 0) - rootShift);
        waterF = Math.max(0, Math.min(1, (moist - wilt) / Math.max(0.05, 0.5 - wilt)));
      }

      // Biotic interactions (stage 5): nurse-plant facilitation, mycorrhizal benefit and cost.
      const fx = sd.lifestyle === 'freeLiving' ? interactionEffects(ctx, ind, sd, rooted, laiAbove) : null;
      if (fx && !sd.poikilohydric) waterF = Math.min(1, waterF + fx.waterBonus * (1 - waterF));
      // Nutrients: dependants (attached, endosporic) are supplied by host or spore reserves.
      const nF = sd.lifestyle === 'freeLiving' ? Math.min(1, nutrientFactor(ctx, ind, rooted) * (fx ? fx.nutrientMult : 1)) : 1;
      ind.resources.nutrientStatus = (Math.round(nF * 1e4) / 1e4 || 0);

      // Regulatory network.
      if ((state.tick + ind.id) % GRN_INTERVAL_D === 0) {
        stepDevelopment(ind, signalsFor(ctx, ind, sd, { moisture: moist, hydrated, lightRel: parTop > 0 ? light / Math.max(1e-6, w.par_mol) : 0, nutrientStatus: nF }));
      }
      // Plastic stress dormancy (quiescence) of active vascular plants when the dormancy module is very high.
      if (!sd.poikilohydric && sd.lifestyle === 'freeLiving' && mod(ind, 'dormancy') > 0.9) dormant = true;
      ind.health.dormant = dormant;

      // Desiccation and drought stress.
      if (sd.poikilohydric) {
        ind.health.dryDays = dormant ? ind.health.dryDays + 1 : 0;
        if (ind.health.dryDays > ph.desiccationTolerance_d * Math.exp(0.3 * (t.desiccationTolerance ?? 0))) ind.health.stress = Math.min(1, ind.health.stress + 0.02);
      } else if (sd.lifestyle === 'freeLiving' && waterF < 0.15 && tCell > ph.tBase_C) {
        ind.health.stress = Math.min(1, ind.health.stress + 0.01);
      }

      const tOpt = ph.tOpt_C + (t.thermalTolerance ?? 0);
      const tF = tempResponse(tCell, ph.tBase_C, Math.max(ph.tBase_C + 2, tOpt));
      // Edaphic and stress tolerance curves (niche.ts): pH, salinity, metals, flooding, heat.
      let mF = 1;
      if (sd.lifestyle === 'freeLiving') {
        const e = edaphicFactors(state, ind, ctx.tp(ind.templateId), sd.poikilohydric);
        mF = e.pH * e.salinity * e.metals * e.flood * e.heat;
        if (e.heat < 1 && !dormant) ind.health.stress = Math.min(1, ind.health.stress + 0.02 * (1 - e.heat));
        if (!sd.poikilohydric && e.flood < 0.5 && L.floodDays[cell] > floodDays) ind.health.stress = Math.min(1, ind.health.stress + 0.02);
      }
      const photoF = Math.exp(0.12 * (t.photosynthesis ?? 0));
      let gain = 0;
      if (sd.photosynthetic && !dormant) {
        const lightF = light / (light + lightHalfSat(ind));
        gain = ind.size.leafArea_m2 * ph.maxGain_gC_m2_d * photoF * lightF * tF * waterF * nF * mF;
      } else if (sd.mycoheterotrophic && !dormant) {
        // Subterranean gametophyte fed by its mycorrhizal fungus: maxGain is per gram of biomass
        // at full soil inoculum; the gain scales with the local inoculum and temperature.
        gain = ind.size.biomass_gC * ph.maxGain_gC_m2_d * L.mycorrhiza[ind.cell] * tF * photoF;
      }
      const respF = Math.exp(0.12 * (t.respiration ?? 0)) * (1 + 0.05 * Math.max(0, t.defense ?? 0));
      let resp = ind.size.biomass_gC * ph.resp_d * respF * q10 * (dormant ? 0.1 : 1);
      // Mycorrhizal partners take a share of fixed carbon [E: typically a few to 20% of NPP].
      if (fx && fx.carbonCost > 0) resp += gain * fx.carbonCost;
      ind.resources.carbon_gC += gain - resp;
      gppSum += gain;
      respSum += resp;

      // Attached sporophytes draw from their host.
      if (sd.lifestyle === 'attached' && ind.hostId !== null) {
        const host = ctx.byId.get(ind.hostId);
        if (host && host.alive) {
          const demand = resp + ind.size.biomass_gC * 0.03 + 0.0005;
          const tr = Math.min(demand, Math.max(0, host.resources.carbon_gC) * 0.25);
          host.resources.carbon_gC -= tr;
          ind.resources.carbon_gC += tr;
        }
      }

      // Growth and allocation toward the stage ceiling.
      if (ind.resources.carbon_gC > 0 && !dormant && ph.maxBiomass_gC > 0 && sd.lifestyle !== 'endosporic') {
        const room = Math.max(0, 1 - ind.size.biomass_gC / ph.maxBiomass_gC);
        const invest = ind.resources.carbon_gC * 0.8 * room;
        const toStore = sd.lifestyle === 'freeLiving' ? invest * 0.2 * mod(ind, 'storage') : 0;
        const dB = 0.75 * (invest - toStore);
        ind.resources.carbon_gC -= invest;
        ind.resources.storage_gC += 0.9 * toStore;
        growthRespSum += invest - dB - 0.9 * toStore;
        if (dB > 0) {
          const [ra, la] = allocation(ind, sd);
          const B = ind.size.biomass_gC;
          ind.size.rootFraction = (Math.round((ind.size.rootFraction * B + ra * dB) / (B + dB) * 1e4) / 1e4 || 0);
          ind.size.leafFraction = (Math.round((ind.size.leafFraction * B + la * dB) / (B + dB) * 1e4) / 1e4 || 0);
          ind.size.biomass_gC = B + dB;
          if (sd.lifestyle === 'freeLiving') {
            nutrientDraw += dB * NUTRIENT_PER_GC;
            cellN += dB / CN_PLANT;
            cellP += dB / CP_PLANT;
          }
        }
      }
      if (sd.lifestyle === 'freeLiving') { const lost = ind.size.biomass_gC * TURNOVER_D; ind.size.biomass_gC -= lost; litterIn += lost; }
      if (ind.resources.carbon_gC < 0 && sd.lifestyle !== 'endosporic' && sd.lifestyle !== 'seed') {
        // A deficit draws on storage first, then consumes tissue. Only a severe deficit (above 0.2%
        // of biomass per day, e.g. deep shade) counts as starvation stress.
        const fromStore = Math.min(ind.resources.storage_gC, -ind.resources.carbon_gC);
        ind.resources.storage_gC -= fromStore;
        ind.resources.carbon_gC += fromStore;
        const severe = -ind.resources.carbon_gC > 0.002 * ind.size.biomass_gC;
        ind.size.biomass_gC = Math.max(0, ind.size.biomass_gC + ind.resources.carbon_gC);
        ind.resources.carbon_gC = 0;
        if (severe && !dormant) ind.health.stress = Math.min(1, ind.health.stress + 0.005);
      }
      // Storage ceilings: labile carbon <= biomass; reserves <= half the biomass. Carbon above the
      // ceilings is respired (overflow respiration [A]) and booked as plant respiration.
      if (sd.lifestyle !== 'endosporic' && sd.lifestyle !== 'seed') {
        if (ind.resources.carbon_gC > ind.size.biomass_gC) { respSum += ind.resources.carbon_gC - ind.size.biomass_gC; ind.resources.carbon_gC = ind.size.biomass_gC; }
        if (ind.resources.storage_gC > 0.5 * ind.size.biomass_gC) { respSum += ind.resources.storage_gC - 0.5 * ind.size.biomass_gC; ind.resources.storage_gC = 0.5 * ind.size.biomass_gC; }
      }

      if (!dormant && tF > 0) ind.activeDays++;
      if (!dormant && gain > resp) ind.health.stress = Math.max(0, ind.health.stress - 0.01);
      ind.resources.carbon_gC = r7(ind.resources.carbon_gC);
      ind.resources.storage_gC = r7(ind.resources.storage_gC);
      ind.size.biomass_gC = r7(ind.size.biomass_gC);
      ind.health.stress = (Math.round(ind.health.stress * 1e4) / 1e4 || 0);
      updateSize(ctx, ind);
    }
    if (litterIn > 0) L.litter_gC_m2[cell] = (Math.round((L.litter_gC_m2[cell] + litterIn / cellArea) * 1e4) / 1e4 || 0);
    litterSum += litterIn;
    if (nutrientDraw > 0) L.soilNutrients[cell] = Math.max(0, (Math.round((L.soilNutrients[cell] - nutrientDraw / cellArea) * 1e5) / 1e5 || 0));
    if (cellN > 0 || cellP > 0) {
      // N and P taken up leave the cell's available pools (indices; floor 0.01). Demand beyond the
      // pool is recorded as unmet (the growth already happened through the combined index) [A].
      const wantN = cellN / cellArea / N_REF_G, wantP = cellP / cellArea / P_REF_G;
      const gotN = Math.min(wantN, Math.max(0, L.nitrogen[cell] - 0.01));
      const gotP = Math.min(wantP, Math.max(0, L.phosphorus[cell] - 0.01));
      L.nitrogen[cell] -= gotN;
      L.phosphorus[cell] -= gotP;
      nUp += gotN * N_REF_G * cellArea; nUnmet += (wantN - gotN) * N_REF_G * cellArea;
      pUp += gotP * P_REF_G * cellArea; pUnmet += (wantP - gotP) * P_REF_G * cellArea;
    }
  }
  const y = ledgerNow(state);
  y.carbon.gpp += gppSum / area;
  y.carbon.autoResp += respSum / area;
  y.carbon.growthResp += growthRespSum / area;
  y.carbon.litterfall += litterSum / area;
  y.nitrogen.uptake += nUp / area;
  y.nitrogen.unmet += nUnmet / area;
  y.phosphorus.uptake += pUp / area;
  y.phosphorus.unmet += pUnmet / area;
}

/** Light phase: total leaf area per cell (m2), used by the renderer and by stage guards. */
export function lightPhase(ctx: Ctx): void {
  const world = ctx.state.world;
  const L = world.layers;
  const n = L.leafArea_m2.length;
  const cellArea = world.cellSize_m ** 2;
  const tall = new Float64Array(n);
  L.leafArea_m2.fill(0);
  for (const ind of ctx.state.individuals) {
    if (!ind.alive) continue;
    L.leafArea_m2[ind.cell] += ind.size.leafArea_m2;
    // Plants taller than 1 m (and taller than half a cell) cast shade into neighbouring cells.
    if (ind.size.height_m > Math.max(1, 0.5 * world.cellSize_m)) tall[ind.cell] += ind.size.leafArea_m2 / cellArea;
  }
  for (let c = 0; c < n; c++) L.leafArea_m2[c] = (Math.round(L.leafArea_m2[c] * 1e5) / 1e5 || 0);
  // Side shade [A]: half the mean tall-plant leaf-area index of the 8 neighbours.
  const W = world.width, H = world.height;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      let sum = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue;
        const nx = x + dx, ny = y + dy;
        if (nx >= 0 && ny >= 0 && nx < W && ny < H) sum += tall[ny * W + nx];
      }
      L.sideShade[y * W + x] = (Math.round((0.5 * sum / 8) * 1e4) / 1e4 || 0);
    }
  }
}

/**
 * Today's performance breakdown for one individual (for the inspector): the multiplicative factors
 * of carbon gain, each 0..1, recomputed from the current state with the same formulas as the
 * physiology phase. Light uses the leaf area of taller plants in the same cell.
 */
export function performanceBreakdown(ctx: Ctx, ind: Individual): (EnvFactorsAll & { overall: number }) | null {
  const state = ctx.state;
  const sd = stageDef(ctx, ind);
  if (sd.lifestyle !== 'freeLiving') return null;
  const L = state.world.layers;
  const w = state.weather;
  const k = state.params.canopyExtinctionK;
  const cellArea = state.world.cellSize_m ** 2;
  const cell = ind.cell;
  let laiAbove = 0;
  for (const m of ctx.byCell.get(cell) ?? []) {
    if (!m.alive || m.id === ind.id || m.size.height_m <= ind.size.height_m) continue;
    if (stageDef(ctx, m).lifestyle === 'freeLiving') laiAbove += m.size.leafArea_m2 / cellArea;
  }
  const parTop = w.par_mol * L.canopyOpenness[cell] * L.radiation[cell] * Math.exp(-k * L.sideShade[cell]);
  const I = parTop * Math.exp(-k * laiAbove);
  const light = sd.photosynthetic ? I / (I + lightHalfSat(ind)) : 1;
  const ph = sd.physiology;
  const tOpt = ph.tOpt_C + (ind.traits.thermalTolerance ?? 0);
  const temperature = tempResponse(w.tmean_C + L.tempOffset_C[cell], ph.tBase_C, Math.max(ph.tBase_C + 2, tOpt));
  const moist = soilMoistureFraction(state.world, cell);
  let water = 1;
  if (sd.poikilohydric) water = isHydrated(ctx, ind) ? 1 : 0;
  else {
    const rootShift = hasRoots(ind, sd) ? 0.08 * (ind.size.rootFraction / DEFAULT_ROOT - 1) : 0;
    const wilt = Math.max(0.02, ph.wilt - 0.05 * (ind.traits.waterUse ?? 0) - rootShift);
    water = Math.max(0, Math.min(1, (moist - wilt) / Math.max(0.05, 0.5 - wilt)));
  }
  const nutrients = nutrientFactor(ctx, ind, hasRoots(ind, sd));
  const e = edaphicFactors(state, ind, ctx.tp(ind.templateId), sd.poikilohydric);
  const all = { light, temperature, water, nutrients, ...e };
  const overall = Object.values(all).reduce((a, b) => a * b, 1);
  const r3 = (x: number) => Math.round(x * 1000) / 1000 || 0;
  return Object.fromEntries(Object.entries({ ...all, overall }).map(([key, v]) => [key, r3(v)])) as unknown as EnvFactorsAll & { overall: number };
}

type EnvFactorsAll = import('./niche').EnvFactors;
