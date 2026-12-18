/**
 * Disturbance [A] (stage 4): fire, grazing, trampling, flooding, erosion and clearing. Each
 * disturbance both kills (or damages) individuals and creates opportunities: freed establishment
 * slots, more light (fire opens the unsimulated overstory, which then recovers over about 8 years),
 * nutrient pulses (ash, flood sediment) and bare ground.
 *
 * Fire: ignitions arrive at `fireIgnitionsPerYear` x dryness (hot, dry days, dry soil). From the
 * ignition cell fire spreads to the 8 neighbours with probability fireSpread x fuel x dryness x a
 * wind factor; water bodies and barriers stop it. Fuel = 1 - exp(-(litter + live biomass) / 150 gC m-2).
 * In burned cells: seeds in the soil mostly survive (85%), gametophytes rarely (25%), sporophytes
 * survive with a probability that rises with height (bark), stored reserves (resprouting), defense
 * and thermal tolerance; survivors lose 60% of their biomass. Litter burns; ash adds available
 * nutrients, K and Ca, returns the burned tissue's P (C:P 400) and raises pH; tissue N and 10% of
 * the available N volatilize (stage 5 ledger).
 * Grazing: plants under 2 m lose 1% x intensity x palatability of their biomass per day,
 * palatability = exp(-0.5 x defense); small seedlings can be killed. Bryophytes are not grazed.
 * Trampling: individuals under 30 cm are killed at 0.2% x intensity per day (bryophytes half), and
 * trampled soil infiltrates less water (geology.ts).
 */
import type { Ctx } from '../core/context';
import type { DisturbanceKind, Individual } from '../core/types';
import { WATER } from '../core/types';
import { kill, stageDef } from '../organisms/individual';
import { logEvent, count } from '../core/events';
import { deriveSoil } from '../environment/geology';
import { currentClimateYear } from '../environment/climate';
import { ledgerNow, mapArea, CN_PLANT, N_REF_G, P_REF_G, CP_PLANT } from './ledger';

const FIRE_MAX_CELLS = 5000;

/** Dryness 0..1 of a cell today: hot, dry weather and dry soil. */
export function dryness(ctx: Ctx, cell: number): number {
  const s = ctx.state;
  const L = s.world.layers;
  const w = s.weather;
  if (w.wet || L.water[cell] !== WATER.none || L.floodDays[cell] > 0) return 0;
  const moist = L.soilWater_mm[cell] / Math.max(1, L.whc_mm[cell]);
  const heat = Math.max(0, Math.min(1, (w.tmax_C + L.tempOffset_C[cell] - 5) / 25));
  const air = Math.max(0, Math.min(1, (100 - w.rh_pct) / 60));
  return Math.max(0, 1 - moist * 1.2) * heat * (0.5 + 0.5 * air) * (w.droughtDaysLeft > 0 ? 1.5 : 1);
}

function liveBiomass(ctx: Ctx, cell: number): number {
  let b = 0;
  for (const m of ctx.byCell.get(cell) ?? []) if (m.alive && m.stage !== 'seed') b += m.size.biomass_gC;
  return b;
}

export function fuel(ctx: Ctx, cell: number): number {
  const L = ctx.state.world.layers;
  const area = ctx.state.world.cellSize_m ** 2;
  return 1 - Math.exp(-(L.litter_gC_m2[cell] + liveBiomass(ctx, cell) / area) / 150);
}

function fireSurvival(ctx: Ctx, ind: Individual): number {
  const sd = stageDef(ctx, ind);
  if (sd.lifestyle === 'seed') return 0.85;
  if (sd.phase === 'gametophyte' || sd.lifestyle !== 'freeLiving') return 0.25;
  const t = ind.traits;
  let p = 0.3;
  if (ind.size.height_m >= 2) p = 0.75;
  if (ind.resources.storage_gC > 0.05 * ind.size.biomass_gC) p = Math.max(p, 0.6);
  return Math.min(0.95, p * Math.exp(0.15 * ((t.defense ?? 0) + (t.thermalTolerance ?? 0))));
}

function burnCell(ctx: Ctx, cell: number): number {
  const s = ctx.state;
  const L = s.world.layers;
  const rng = ctx.rng('disturbance');
  let killed = 0;
  let burnedLive = 0;
  for (const m of ctx.byCell.get(cell) ?? []) {
    if (!m.alive) continue;
    if (!rng.chance(fireSurvival(ctx, m))) { kill(ctx, m, 'fire'); killed++; continue; }
    const sd = stageDef(ctx, m);
    if (sd.lifestyle === 'freeLiving') {
      const after = Math.round(m.size.biomass_gC * 0.4 * 1e7) / 1e7 || 0;
      burnedLive += m.size.biomass_gC - after;
      m.size.biomass_gC = after;
      m.health.stress = Math.min(1, m.health.stress + 0.2);
    }
  }
  for (const c of s.cohorts) if (c.cell === cell) c.count = c.kind === 'pollen' ? 0 : Math.floor(c.count * 0.5);
  // Stage 5 ledger: burned carbon (litter, which now includes the dead, and 60% of survivors'
  // tissue) goes to the air; its N volatilizes with 10% of the available N; its P stays as ash.
  const area = s.world.cellSize_m ** 2;
  const burnedC_m2 = L.litter_gC_m2[cell] + burnedLive / area;
  const y = ledgerNow(s);
  const mapA = mapArea(s);
  y.carbon.fire += (burnedC_m2 * area) / mapA;
  y.nitrogen.fire += (L.nitrogen[cell] * 0.1 * N_REF_G * area) / mapA;
  const ashP = Math.min(1 - L.phosphorus[cell], burnedC_m2 / CP_PLANT / P_REF_G);
  y.phosphorus.fire -= (ashP * P_REF_G * area) / mapA;
  void CN_PLANT;
  L.litter_gC_m2[cell] = 0;
  L.soilNutrients[cell] = Math.min(1, L.soilNutrients[cell] + 0.15);
  L.nitrogen[cell] = Math.round(L.nitrogen[cell] * 0.9 * 1000) / 1000;
  L.phosphorus[cell] = Math.min(1, Math.round((L.phosphorus[cell] + ashP) * 1000) / 1000);
  L.potassium[cell] = Math.min(1, Math.round((L.potassium[cell] + 0.05) * 1000) / 1000);
  L.calcium[cell] = Math.min(1, Math.round((L.calcium[cell] + 0.05) * 1000) / 1000);
  L.pH[cell] = Math.min(10, Math.round((L.pH[cell] + 0.2) * 100) / 100);
  L.organicMatter_pct[cell] = Math.round(L.organicMatter_pct[cell] * 0.95 * 100) / 100;
  L.canopyOpenness[cell] = Math.max(L.canopyOpenness[cell], 0.92);
  L.lastFire[cell] = s.tick;
  L.lastDisturbance[cell] = s.tick;
  return killed;
}

/** Spreads a fire from an ignition cell; returns cells burned and individuals killed. */
export function spreadFire(ctx: Ctx, start: number | number[], minDryness = 0): { cells: number; killed: number } {
  const s = ctx.state;
  const world = s.world;
  const L = world.layers;
  const rng = ctx.rng('disturbance');
  const W = world.width, H = world.height;
  const starts = Array.isArray(start) ? start : [start];
  const burned = new Set<number>(starts);
  const queue = [...starts];
  const wind = s.weather.windDir_rad;
  const windF = Math.min(1, s.weather.windSpeed_ms / 6);
  let killed = 0;
  while (queue.length && burned.size < FIRE_MAX_CELLS) {
    const c = queue.shift()!;
    killed += burnCell(ctx, c);
    const x = c % W, y = (c - x) / W;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dy) continue;
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
      const nc = ny * W + nx;
      if (burned.has(nc) || L.water[nc] !== WATER.none || L.barrier[nc] === 1) continue;
      const along = Math.cos(Math.atan2(dy, dx) - wind);
      const p = s.params.fireSpread * fuel(ctx, nc) * Math.max(minDryness, dryness(ctx, nc)) * 2 * (1 + 0.8 * windF * along) * (dx && dy ? 0.7 : 1);
      if (rng.chance(Math.min(0.95, p))) { burned.add(nc); queue.push(nc); }
    }
  }
  deriveSoil(world, burned);
  const rec = currentClimateYear(s);
  rec.fires += 1;
  rec.burnedCells += burned.size;
  count(s, 'fires');
  count(s, 'burnedCells', burned.size);
  logEvent(s, { type: 'fire', level: 'notable', message: `Fire burned ${burned.size} cell(s) and killed ${killed} individual(s)` });
  return { cells: burned.size, killed };
}

/** Daily disturbance phase: canopy recovery, grazing and trampling, fire ignition. */
export function disturbancePhase(ctx: Ctx): void {
  const s = ctx.state;
  const world = s.world;
  const L = world.layers;
  const rng = ctx.rng('disturbance');
  const n = L.canopyOpenness.length;
  // The unsimulated overstory regrows toward its base openness (about 8 years).
  for (let c = 0; c < n; c++) {
    if (L.canopyOpenness[c] > L.canopyBase[c]) L.canopyOpenness[c] = Math.round((L.canopyOpenness[c] - (L.canopyOpenness[c] - L.canopyBase[c]) / (365 * 8)) * 1e5) / 1e5 || 0;
    else if (L.canopyOpenness[c] < L.canopyBase[c]) L.canopyOpenness[c] = L.canopyBase[c];
  }
  // Grazing and trampling. Grazed carbon leaves with the (unsimulated) herbivores; half of its N
  // returns to the cell's available pool as dung and urine [A] (stage 5 ledger).
  let grazedC = 0;
  const dungN: Record<number, number> = {};
  for (const ind of s.individuals) {
    if (!ind.alive) continue;
    const c = ind.cell;
    const g = L.grazing[c], t = L.trampling[c];
    if (g <= 0 && t <= 0) continue;
    const sd = stageDef(ctx, ind);
    if (sd.lifestyle === 'seed' || sd.lifestyle === 'attached' || sd.lifestyle === 'endosporic') continue;
    if (g > 0 && sd.phase === 'sporophyte' && ind.size.height_m < 2) {
      const palat = Math.exp(-0.5 * (ind.traits.defense ?? 0));
      const after = Math.round(ind.size.biomass_gC * (1 - 0.01 * g * palat) * 1e7) / 1e7 || 0;
      grazedC += ind.size.biomass_gC - after;
      dungN[c] = (dungN[c] ?? 0) + (ind.size.biomass_gC - after) / CN_PLANT * 0.5;
      ind.size.biomass_gC = after;
      if (ind.size.biomass_gC < 0.05 && rng.chance(0.003 * g * palat)) { kill(ctx, ind, 'grazed'); L.lastDisturbance[c] = s.tick; continue; }
    }
    if (t > 0 && ind.size.height_m < 0.3 && rng.chance(0.002 * t * (sd.phase === 'gametophyte' ? 0.5 : 1))) { kill(ctx, ind, 'trampled'); L.lastDisturbance[c] = s.tick; }
  }
  if (grazedC > 0) {
    const y = ledgerNow(s);
    const mapA = mapArea(s);
    const area = world.cellSize_m ** 2;
    y.carbon.grazed += grazedC / mapA;
    for (const [c, nG] of Object.entries(dungN)) {
      L.nitrogen[Number(c)] = Math.min(1, L.nitrogen[Number(c)] + nG / area / N_REF_G);
      y.nitrogen.mineralized += nG / mapA;
    }
  }
  // Fire ignition.
  if (s.params.fireIgnitionsPerYear > 0 && !s.weather.wet) {
    const cell = rng.int(n);
    const d = dryness(ctx, cell);
    if (rng.chance((s.params.fireIgnitionsPerYear / 365) * Math.min(1, 2 * d))) {
      if (rng.chance(fuel(ctx, cell))) spreadFire(ctx, cell);
      else count(s, 'fireFizzled');
    }
  }
}

/** Applies a user disturbance to a set of cells. */
export function applyDisturbance(ctx: Ctx, cells: number[], kind: DisturbanceKind): void {
  const s = ctx.state;
  const L = s.world.layers;
  const rng = ctx.rng('disturbance');
  const set = new Set(cells);
  if (kind === 'fire') {
    // A user-lit fire starts in every brush cell at once and spreads as one fire.
    const starts = cells.filter((c) => L.water[c] === WATER.none && L.barrier[c] !== 1);
    if (starts.length) spreadFire(ctx, starts, 0.5);
    return;
  }
  let killed = 0;
  for (const c of cells) {
    for (const m of ctx.byCell.get(c) ?? []) {
      if (!m.alive) continue;
      if (kind === 'clear' || (kind === 'erode' && rng.chance(0.7))) { kill(ctx, m, kind === 'clear' ? 'cleared' : 'erosion'); killed++; }
    }
    if (kind === 'clear') { s.cohorts = s.cohorts.filter((co) => co.cell !== c); L.litter_gC_m2[c] = 0; }
    if (kind === 'flood') { L.surfaceWater_mm[c] = Math.max(L.surfaceWater_mm[c], 150); L.floodDays[c] = Math.max(1, L.floodDays[c]); L.soilWater_mm[c] = L.whc_mm[c]; L.film[c] = 1; L.filmHours[c] = 24; }
    if (kind === 'erode') {
      L.soilDepth_cm[c] = Math.round(L.soilDepth_cm[c] * 0.2 * 10) / 10;
      L.litter_gC_m2[c] = 0;
      L.nitrogen[c] = Math.round(L.nitrogen[c] * 0.5 * 1000) / 1000;
      L.phosphorus[c] = Math.round(L.phosphorus[c] * 0.5 * 1000) / 1000;
      L.organicMatter_pct[c] = Math.round(L.organicMatter_pct[c] * 0.4 * 100) / 100;
      for (const co of s.cohorts) if (co.cell === c) co.count = Math.floor(co.count * 0.3);
    }
    L.lastDisturbance[c] = s.tick;
  }
  if (kind === 'erode' || kind === 'clear') deriveSoil(s.world, set);
  logEvent(s, { type: 'disturbance', level: 'notable', message: `${kind === 'clear' ? 'Clearing' : kind === 'flood' ? 'Flood' : 'Erosion'} applied to ${cells.length} cell(s); ${killed} individual(s) killed` });
}
