/**
 * Propagule dispersal [A]. A released cohort is split into up to `PACKETS` packets; each packet
 * travels a distance drawn from a fat-tailed mixture (95% exponential with the kernel mean, 5%
 * exponential with 20x the mean, standing in for the 2Dt kernel of the design spec) in a direction
 * that is uniform, or centred on the wind direction for wind-dispersed propagules. Packets landing
 * outside the world are lost. Packets landing in the same cell are merged.
 */
import type { Ctx } from '../core/context';
import type { PropaguleCohort, World } from '../core/types';
import { count } from '../core/events';
import { stageDef } from '../organisms/individual';
import { cellXY, inBounds } from '../environment/world';

const PACKETS = 24;

let barrierCache: { arr: number[]; tick: number; value: boolean } | null = null;
/** True if any cell is a barrier (computed once per tick). */
function hasBarriers(w: World, tick: number): boolean {
  if (!barrierCache || barrierCache.arr !== w.layers.barrier || barrierCache.tick !== tick) {
    barrierCache = { arr: w.layers.barrier, tick, value: w.layers.barrier.includes(1) };
  }
  return barrierCache.value;
}

export function sampleDestination(ctx: Ctx, fromCell: number, kernelMean_m: number, windBiased: boolean): number | null {
  const rng = ctx.rng('dispersal');
  const w = ctx.state.world;
  const longTail = rng.chance(0.05);
  const d = rng.exponential(kernelMean_m * (longTail ? 20 : 1)) / w.cellSize_m;
  const angle = windBiased ? ctx.state.weather.windDir_rad + rng.normal(0, 0.9) : rng.range(0, 2 * Math.PI);
  const [x0, y0] = cellXY(w, fromCell);
  const x = Math.floor(x0 + 0.5 + d * Math.cos(angle));
  const y = Math.floor(y0 + 0.5 + d * Math.sin(angle));
  if (!inBounds(w, x, y)) return null;
  // Barriers stop propagules whose straight path crosses them (checked in half-cell steps).
  if (d >= 1 && hasBarriers(w, ctx.state.tick)) {
    const steps = Math.ceil(d * 2);
    for (let i = 1; i <= steps; i++) {
      const px = Math.floor(x0 + 0.5 + (d * i / steps) * Math.cos(angle));
      const py = Math.floor(y0 + 0.5 + (d * i / steps) * Math.sin(angle));
      if (inBounds(w, px, py) && w.layers.barrier[py * w.width + px] === 1) { count(ctx.state, 'dispersalBlockedByBarrier'); return null; }
    }
  }
  return y * w.width + x;
}

export function dispersalPhase(ctx: Ctx): void {
  const state = ctx.state;
  const out: PropaguleCohort[] = [];
  const touched = new Set<number>();
  for (const c of state.cohorts) {
    if (!c.pendingDispersal) { out.push(c); continue; }
    const packets = Math.min(PACKETS, c.count);
    const per = Math.floor(c.count / packets);
    let rem = c.count - per * packets;
    const byDest = new Map<number, number>();
    let lost = 0;
    for (let i = 0; i < packets; i++) {
      const units = per + (rem > 0 ? 1 : 0);
      if (rem > 0) rem--;
      const dest = sampleDestination(ctx, c.cell, c.kernelMean_m, c.windBiased);
      if (dest === null) { lost += units; continue; }
      byDest.set(dest, (byDest.get(dest) ?? 0) + units);
    }
    if (lost) count(state, `dispersalLost:${c.templateId}:${c.kind}`, lost);
    const dests = [...byDest.keys()].sort((a, b) => a - b);
    dests.forEach((dest, i) => {
      touched.add(dest);
      out.push({ ...c, id: i === 0 ? c.id : state.nextId++, cell: dest, count: byDest.get(dest)!, pendingDispersal: false });
    });
  }
  state.cohorts = out;

  // Seeds released this tick are individuals in the 'seed' stage.
  for (const ind of state.individuals) {
    if (!ind.alive || !ind.dispersing) continue;
    const dest = sampleDestination(ctx, ind.cell, ind.dispersing.kernelMean_m, ind.dispersing.windBiased);
    ind.dispersing = null;
    ctx.moved = true;
    const slot = stageDef(ctx, ind).slot;
    if (slot === 'none') continue;
    const old = ctx.counts.get(ind.cell); if (old) old[slot]--;
    if (dest === null) { ind.alive = false; ctx.deaths++; count(state, `death:${ind.templateId}:dispersedOutOfWorld`); continue; }
    const cc = ctx.counts.get(dest) ?? { small: 0, large: 0, seed: 0 };
    if (slot === 'seed' && cc.seed >= state.params.maxSeedsPerCell) { ind.alive = false; ctx.deaths++; count(state, `death:${ind.templateId}:seedPredationOrCrowding`); continue; }
    cc[slot]++; ctx.counts.set(dest, cc);
    ind.cell = dest;
  }

  // Cap cohorts per cell, separately for each template and propagule kind, keeping the largest.
  // (A shared cap let abundant small spores crowd out the few large megaspores of another lineage.)
  // Only cells that received new packets this tick can be over the cap.
  if (touched.size === 0) return;
  const perCell = new Map<string, PropaguleCohort[]>();
  for (const c of state.cohorts) {
    if (!touched.has(c.cell)) continue;
    const key = `${c.cell}|${c.templateId}|${c.kind}`;
    const arr = perCell.get(key) ?? [];
    arr.push(c); perCell.set(key, arr);
  }
  const cap = state.params.maxCohortsPerCellPerKind;
  const drop = new Set<number>();
  for (const arr of perCell.values()) {
    if (arr.length <= cap) continue;
    const sorted = arr.slice().sort((a, b) => b.count - a.count || a.id - b.id);
    for (const c of sorted.slice(cap)) drop.add(c.id);
  }
  if (drop.size) state.cohorts = state.cohorts.filter((c) => !drop.has(c.id));
}
