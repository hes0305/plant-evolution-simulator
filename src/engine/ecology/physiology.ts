/**
 * Daily carbon and water physiology [A] (design spec section 3.3).
 *
 * Carbon gain = photosynthetic area x maximum rate x light response x temperature response x water
 * response x (1 + 0.2 x vigour), where vigour is the phase-specific vigour gene.
 * Mycoheterotrophic stages (clubmoss gametophytes) gain carbon from the soil fungus instead. Limitation is multiplicative, not additive, so no single favourable
 * factor compensates for a missing one. Light reaching an individual is attenuated by the leaf area
 * of taller individuals in the same cell (Beer–Lambert, k = canopyExtinctionK).
 * Respiration = biomass x resp_d x Q10^((T - 15)/10), Q10 = 2.
 * Poikilohydric stages (bryophyte gametophytes, fern prothalli) are active only while hydrated by
 * the film or wet ground; otherwise they are dormant and count desiccated days.
 * Non-photosynthetic stages draw carbon from their host (attached sporophytes) or from stored
 * reserves (endosporic gametophytes, seeds).
 * Simplified: no nitrogen or phosphorus budget, no plant water depletion of the soil bucket, no
 * explicit allocation to organs (that is the regulatory network of Prompt 4).
 */
import type { Ctx } from '../core/context';
import type { Individual } from '../core/types';
import { stageDef, updateSize } from '../organisms/individual';
import { soilMoistureFraction } from '../environment/world';

export function tempResponse(t: number, base: number, opt: number, max = 35): number {
  if (t <= base || t >= max) return 0;
  if (t <= opt) return (t - base) / (opt - base);
  return (max - t) / (max - opt);
}

export function isHydrated(ctx: Ctx, ind: Individual): boolean {
  const L = ctx.state.world.layers;
  return L.film[ind.cell] > 0.15 || (L.substrate[ind.cell] === 0 && soilMoistureFraction(ctx.state.world, ind.cell) > 0.55);
}

/**
 * Heritable vigour multiplier. Vigour genes are phase-specific: sporophytes express `vigour`,
 * gametophytes `gametophyteVigour` (the other is 0 in that phase; see genetics/genome.ts).
 */
export function vigourFactor(ind: Individual): number {
  const v = ind.phase === 'gametophyte' ? (ind.traits.gametophyteVigour ?? 0) : (ind.traits.vigour ?? 0);
  return Math.max(0.2, 1 + 0.2 * v);
}

export function physiologyPhase(ctx: Ctx): void {
  const state = ctx.state;
  const L = state.world.layers;
  const w = state.weather;
  const k = state.params.canopyExtinctionK;
  const cellArea = state.world.cellSize_m ** 2;
  const q10 = Math.pow(2, (w.tmean_C - 15) / 10);

  for (const [cell, members] of ctx.byCell) {
    // Light: sort by height, accumulate leaf area of taller plants.
    const byHeight: Individual[] = [];
    for (const m of members) {
      if (!m.alive) continue;
      if (stageDef(ctx, m).lifestyle === 'seed') {
        // Dormant seeds only respire from their reserves.
        m.health.dormant = true;
        m.resources.carbon_gC = Math.max(0, Math.round((m.resources.carbon_gC - m.size.biomass_gC * stageDef(ctx, m).physiology.resp_d * 0.1) * 1e7) / 1e7);
        continue;
      }
      byHeight.push(m);
    }
    byHeight.sort((a, b) => b.size.height_m - a.size.height_m || a.id - b.id);
    let laiAbove = 0;
    const parTop = w.par_mol * L.canopyOpenness[cell];
    const moist = soilMoistureFraction(state.world, cell);
    for (const ind of byHeight) {
      const sd = stageDef(ctx, ind);
      const ph = sd.physiology;
      const light = parTop * Math.exp(-k * laiAbove);
      if (sd.lifestyle === 'freeLiving' && ind.size.leafArea_m2 > 0) laiAbove += ind.size.leafArea_m2 / cellArea;

      let dormant = false;
      let waterF = 1;
      if (sd.poikilohydric) {
        dormant = !isHydrated(ctx, ind);
      } else if (sd.lifestyle === 'freeLiving') {
        const wilt = Math.max(0.02, ph.wilt - 0.05 * (ind.traits.droughtTolerance ?? 0));
        waterF = Math.max(0, Math.min(1, (moist - wilt) / Math.max(0.05, 0.5 - wilt)));
      }
      if (sd.lifestyle === 'seed') dormant = true;
      ind.health.dormant = dormant;

      // Desiccation and drought stress.
      if (sd.poikilohydric) {
        ind.health.dryDays = dormant ? ind.health.dryDays + 1 : 0;
        if (ind.health.dryDays > ph.desiccationTolerance_d) ind.health.stress = Math.min(1, ind.health.stress + 0.02);
      } else if (sd.lifestyle === 'freeLiving' && waterF < 0.15 && w.tmean_C > ph.tBase_C) {
        ind.health.stress = Math.min(1, ind.health.stress + 0.01);
      }

      const tF = tempResponse(w.tmean_C, ph.tBase_C, ph.tOpt_C);
      let gain = 0;
      if (sd.photosynthetic && !dormant) {
        const lightF = light / (light + 10);
        gain = ind.size.leafArea_m2 * ph.maxGain_gC_m2_d * lightF * tF * waterF * vigourFactor(ind);
      } else if (sd.mycoheterotrophic && !dormant) {
        // Subterranean gametophyte fed by its mycorrhizal fungus [A]: maxGain is per gram of biomass
        // at full soil inoculum; the gain scales with the local inoculum and temperature.
        gain = ind.size.biomass_gC * ph.maxGain_gC_m2_d * L.mycorrhiza[ind.cell] * tF * vigourFactor(ind);
      }
      const resp = ind.size.biomass_gC * ph.resp_d * q10 * (dormant ? 0.1 : 1);
      ind.resources.carbon_gC += gain - resp;

      // Attached sporophytes draw from their host.
      if (sd.lifestyle === 'attached' && ind.hostId !== null) {
        const host = ctx.byId.get(ind.hostId);
        if (host && host.alive) {
          const demand = resp + ind.size.biomass_gC * 0.03 + 0.0005;
          const t = Math.min(demand, Math.max(0, host.resources.carbon_gC) * 0.25);
          host.resources.carbon_gC -= t;
          ind.resources.carbon_gC += t;
        }
      }

      // Growth toward the stage ceiling; deficits consume tissue.
      if (ind.resources.carbon_gC > 0 && !dormant && ph.maxBiomass_gC > 0 && sd.lifestyle !== 'endosporic') {
        const room = Math.max(0, 1 - ind.size.biomass_gC / ph.maxBiomass_gC);
        const g = ind.resources.carbon_gC * 0.8 * room;
        ind.size.biomass_gC += 0.75 * g;
        ind.resources.carbon_gC -= g;
      }
      if (ind.resources.carbon_gC < 0 && sd.lifestyle !== 'endosporic' && sd.lifestyle !== 'seed') {
        // A deficit consumes tissue. Only a severe deficit (above 0.2% of biomass per day, e.g. deep
        // shade) counts as starvation stress; a slow winter deficit in an evergreen does not.
        const severe = -ind.resources.carbon_gC > 0.002 * ind.size.biomass_gC;
        ind.size.biomass_gC = Math.max(0, ind.size.biomass_gC + ind.resources.carbon_gC);
        ind.resources.carbon_gC = 0;
        if (severe && !dormant) ind.health.stress = Math.min(1, ind.health.stress + 0.005);
      }
      // Storage ceiling: labile carbon cannot exceed biomass (excess is lost as turnover).
      if (ind.resources.carbon_gC > ind.size.biomass_gC && sd.lifestyle !== 'endosporic' && sd.lifestyle !== 'seed') ind.resources.carbon_gC = ind.size.biomass_gC;

      if (!dormant && tF > 0) ind.activeDays++;
      if (!dormant && gain > resp) ind.health.stress = Math.max(0, ind.health.stress - 0.01);
      ind.resources.carbon_gC = Math.round(ind.resources.carbon_gC * 1e7) / 1e7;
      ind.size.biomass_gC = Math.round(ind.size.biomass_gC * 1e7) / 1e7;
      ind.health.stress = Math.round(ind.health.stress * 1e4) / 1e4;
      updateSize(ctx, ind);
    }
  }
}

/** Light phase: total leaf area per cell (m2), used by the renderer and by stage guards. */
export function lightPhase(ctx: Ctx): void {
  const L = ctx.state.world.layers;
  L.leafArea_m2.fill(0);
  for (const ind of ctx.state.individuals) {
    if (ind.alive) L.leafArea_m2[ind.cell] += ind.size.leafArea_m2;
  }
  for (let c = 0; c < L.leafArea_m2.length; c++) L.leafArea_m2[c] = Math.round(L.leafArea_m2[c] * 1e5) / 1e5;
}
