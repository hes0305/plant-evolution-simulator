/**
 * Terrain [A] (stage 4): elevation from a tilted plane, an optional valley and seeded fractal value
 * noise; slope and aspect by finite differences; D8 single-flow-direction drainage (O'Callaghan and
 * Mark 1984); upslope contributing area; a topographic wetness index ln(a / tan b) (Beven and
 * Kirkby 1979); landform classes from relative position and a topographic position index; water
 * bodies (streams where the contributing area exceeds a threshold, ponds with marsh fringes in the
 * lowest ground); and a static microclimate (elevation lapse rate, slope and aspect).
 *
 * Everything here is a pure function of the elevation layer plus settings, so it is recomputed
 * after the editor changes elevation.
 */
import type { World, WorldLayers } from '../core/types';
import { WATER } from '../core/types';
import type { Rng } from '../core/rng';
import type { TerrainSettings, ClimateParams } from '../core/params';

const r3 = (x: number) => (Math.round(x * 1000) / 1000 || 0);
const r2 = (x: number) => (Math.round(x * 100) / 100 || 0);

/** Seeded 2-D value noise with smooth interpolation, summed over octaves; returns values about -1..1. */
export function fractalNoise(width: number, height: number, feature: number, rng: Rng, octaves = 3): number[] {
  const out = new Array(width * height).fill(0);
  let amp = 1, f = Math.max(1, feature), norm = 0;
  for (let o = 0; o < octaves; o++) {
    const gw = Math.ceil(width / f) + 2, gh = Math.ceil(height / f) + 2;
    const grid: number[] = [];
    for (let i = 0; i < gw * gh; i++) grid.push(rng.range(-1, 1));
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const gx = x / f, gy = y / f;
        const x0 = Math.floor(gx), y0 = Math.floor(gy);
        const tx = gx - x0, ty = gy - y0;
        const sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty);
        const v00 = grid[y0 * gw + x0], v10 = grid[y0 * gw + x0 + 1], v01 = grid[(y0 + 1) * gw + x0], v11 = grid[(y0 + 1) * gw + x0 + 1];
        const a = v00 + (v10 - v00) * sx, b = v01 + (v11 - v01) * sx;
        out[y * width + x] += amp * (a + (b - a) * sy);
      }
    }
    norm += amp;
    amp *= 0.5;
    f = Math.max(1, f / 2);
  }
  return out.map((v) => v / norm);
}

/** Elevation (m) for a new world. Consumes draws from the terrain stream only. */
export function generateElevation(width: number, height: number, t: TerrainSettings, rng: Rng): number[] {
  const noise = fractalNoise(width, height, t.featureSize_cells, rng);
  const z: number[] = new Array(width * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const fy = height > 1 ? y / (height - 1) : 0;
      const fx = width > 1 ? x / (width - 1) : 0.5;
      const valley = t.valleyDepth_m * Math.exp(-(((fx - 0.5) / 0.18) ** 2));
      z[y * width + x] = r2(t.tilt_m * (1 - fy) + t.relief_m * noise[y * width + x] - valley + 2);
    }
  }
  return z;
}

const D8: [number, number, number][] = [[-1, -1, Math.SQRT2], [0, -1, 1], [1, -1, Math.SQRT2], [-1, 0, 1], [1, 0, 1], [-1, 1, Math.SQRT2], [0, 1, 1], [1, 1, Math.SQRT2]];

const orderCache = new WeakMap<WorldLayers, number[]>();

/** Cells sorted from highest to lowest elevation (ties by index): the order in which water is routed. */
export function flowOrder(world: World): number[] {
  let o = orderCache.get(world.layers);
  if (!o) {
    const z = world.layers.elevation_m;
    o = z.map((_, i) => i).sort((a, b) => z[b] - z[a] || a - b);
    orderCache.set(world.layers, o);
  }
  return o;
}

/** Equatorward aspect in degrees (180 in the northern hemisphere, 0 in the southern). */
function equatorward(lat: number): number {
  return lat >= 0 ? 180 : 0;
}

/**
 * Recomputes slope, aspect, flow directions, contributing area and landform from elevation. Call
 * after any elevation edit (also clears the cached routing order).
 */
export function computeTopography(world: World): void {
  orderCache.delete(world.layers);
  const { width: W, height: H, cellSize_m: cs } = world;
  const L = world.layers;
  const z = L.elevation_m;
  const at = (x: number, y: number) => z[Math.min(H - 1, Math.max(0, y)) * W + Math.min(W - 1, Math.max(0, x))];
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const c = y * W + x;
      const dx = (at(x + 1, y) - at(x - 1, y)) / ((x > 0 && x < W - 1 ? 2 : 1) * cs);
      const dy = (at(x, y + 1) - at(x, y - 1)) / ((y > 0 && y < H - 1 ? 2 : 1) * cs);
      const g = Math.hypot(dx, dy);
      L.slope_deg[c] = r2((Math.atan(g) * 180) / Math.PI);
      // Downhill direction: east component -dx, north component +dy (y grows southward).
      L.aspect_deg[c] = g < 1e-6 ? -1 : r2((((Math.atan2(-dx, dy) * 180) / Math.PI) + 360) % 360);
      // D8 receiver.
      let best = -1, bestDrop = 0;
      for (const [ox, oy, d] of D8) {
        const nx = x + ox, ny = y + oy;
        if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
        const drop = (z[c] - z[ny * W + nx]) / (d * cs);
        if (drop > bestDrop) { bestDrop = drop; best = ny * W + nx; }
      }
      L.flowTo[c] = best;
    }
  }
  // Contributing area: route one unit per cell from high to low.
  const acc = new Array(W * H).fill(1);
  for (const c of flowOrder(world)) if (L.flowTo[c] >= 0) acc[L.flowTo[c]] += acc[c];
  for (let c = 0; c < W * H; c++) L.flowAccum[c] = acc[c];
  // Landform from relative elevation, slope and a topographic position index (radius 2).
  let zmin = Infinity, zmax = -Infinity;
  for (const v of z) { if (v < zmin) zmin = v; if (v > zmax) zmax = v; }
  const span = Math.max(0.01, zmax - zmin);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const c = y * W + x;
      let sum = 0, n = 0;
      for (let oy = -2; oy <= 2; oy++) for (let ox = -2; ox <= 2; ox++) {
        if (!ox && !oy) continue;
        const nx = x + ox, ny = y + oy;
        if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
        sum += z[ny * W + nx]; n++;
      }
      const tpi = z[c] - sum / n;
      const rel = (z[c] - zmin) / span;
      const interior = x > 0 && y > 0 && x < W - 1 && y < H - 1;
      let lf: number;
      if (L.flowTo[c] < 0 && interior) lf = 6;
      else if (L.slope_deg[c] < 2) lf = tpi < -0.1 ? 6 : rel < 0.25 ? 5 : 0;
      else if (tpi > 0.15) lf = 1;
      else lf = rel > 0.66 ? 2 : rel > 0.33 ? 3 : 4;
      L.landform[c] = lf;
    }
  }
}

/** Topographic wetness index ln(a / tan b) per cell, normalized to 0..1 across the world. */
export function wetnessIndex(world: World): number[] {
  const L = world.layers;
  const cs = world.cellSize_m;
  const twi = L.flowAccum.map((a, c) => Math.log((a * cs) / Math.tan((Math.max(0.5, L.slope_deg[c]) * Math.PI) / 180)));
  let lo = Infinity, hi = -Infinity;
  for (const v of twi) { if (v < lo) lo = v; if (v > hi) hi = v; }
  return twi.map((v) => (hi > lo ? (v - lo) / (hi - lo) : 0.5));
}

/** Places ponds (with marsh fringes) in the lowest ground and streams along high-accumulation cells. */
export function placeWaterBodies(world: World, t: TerrainSettings, rng: Rng): void {
  const { width: W, height: H } = world;
  const L = world.layers;
  if (t.ponds > 0) {
    const low = L.elevation_m.map((_, i) => i).sort((a, b) => L.elevation_m[a] - L.elevation_m[b] || a - b);
    const pool = low.slice(0, Math.max(t.ponds * 6, Math.ceil(low.length * 0.08)));
    const centres: number[] = [];
    for (let k = 0; k < 200 && centres.length < t.ponds; k++) {
      const c = pool[rng.int(pool.length)];
      const cx = c % W, cy = Math.floor(c / W);
      if (cx < 2 || cy < 1 || cx > W - 3 || cy > H - 2) continue;
      if (centres.some((o) => Math.hypot((o % W) - cx, Math.floor(o / W) - cy) < 6)) continue;
      centres.push(c);
    }
    for (const c of centres) {
      const cx = c % W, cy = Math.floor(c / W);
      const r = 1 + rng.int(2);
      for (let y = cy - r - 1; y <= cy + r + 1; y++) for (let x = cx - r - 1; x <= cx + r + 1; x++) {
        if (x < 0 || y < 0 || x >= W || y >= H) continue;
        const d = Math.hypot(x - cx, y - cy);
        const i = y * W + x;
        if (d <= r) { L.water[i] = WATER.pond; L.elevation_m[i] = r2(L.elevation_m[i] - 0.4); }
        else if (d <= r + 1.2 && L.water[i] === WATER.none) L.water[i] = WATER.marsh;
      }
    }
  }
  if (t.streamThreshold_cells > 0) {
    computeTopography(world);
    for (let c = 0; c < W * H; c++) if (L.flowAccum[c] >= t.streamThreshold_cells && L.water[c] === WATER.none) L.water[c] = WATER.stream;
  }
}

/**
 * Static microclimate [A]: temperature offset = -lapse rate x (elevation - mean elevation) + up to
 * 1.5 degC on slopes facing the equator (cooler on poleward slopes); relative radiation = 1 + 0.9 x
 * sin(slope) x cos(aspect - equatorward), clamped 0.4..1.4. Simplified: no cold-air pooling, no
 * canopy buffering.
 */
export function computeMicroclimate(world: World, c: ClimateParams): void {
  const L = world.layers;
  const n = L.elevation_m.length;
  let mean = 0;
  for (const v of L.elevation_m) mean += v;
  mean /= n;
  const eq = equatorward(world.latitude_deg);
  for (let i = 0; i < n; i++) {
    const s = Math.sin((L.slope_deg[i] * Math.PI) / 180);
    const facing = L.aspect_deg[i] < 0 ? 0 : Math.cos(((L.aspect_deg[i] - eq) * Math.PI) / 180);
    L.tempOffset_C[i] = r2(-c.lapseRate_C_per_m * (L.elevation_m[i] - mean) + 1.5 * s * facing);
    L.radiation[i] = r3(Math.max(0.4, Math.min(1.4, 1 + 0.9 * s * facing)));
  }
}

export { r2 as round2, r3 as round3 };
