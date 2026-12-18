/**
 * World construction: a raster of square cells (default 1 m x 1 m) with patch identifiers and
 * static environmental layers.
 *
 * Structure [A]: continuous gradients (terrain falls from the north edge, so moisture rises toward
 * the valley floor at y = height-1; canopy openness increases from a shaded west edge to an open
 * east edge) overlaid by a Voronoi patch mosaic (meadow, woodland, rock outcrop, wet hollow),
 * scattered boulders, terrain noise, water bodies, parent materials and soils (terrain.ts,
 * geology.ts). Two substrates: mineral soil and rock.
 */
import type { Patch, PatchKind, SubstrateCode, World, WorldLayers } from '../core/types';
import { SUBSTRATE, WATER } from '../core/types';
import type { Rng } from '../core/rng';
import { defaultGeology, defaultTerrain, type ScenarioSettings, type SimParams } from '../core/params';
import { computeMicroclimate, computeTopography, generateElevation, placeWaterBodies, wetnessIndex } from './terrain';
import { assignParentMaterial, deriveSoil, initialSoils } from './geology';

export const PATCH_KINDS: PatchKind[] = ['meadow', 'woodland', 'rockOutcrop', 'wetHollow'];

export function cellIndex(world: { width: number }, x: number, y: number): number {
  return y * world.width + x;
}

export function cellXY(world: { width: number }, cell: number): [number, number] {
  return [cell % world.width, Math.floor(cell / world.width)];
}

/** Human-readable cell identifier, e.g. "C12-07" (column 12, row 7). */
export function cellLabel(world: { width: number }, cell: number): string {
  const [x, y] = cellXY(world, cell);
  return `C${String(x).padStart(2, '0')}-${String(y).padStart(2, '0')}`;
}

export function inBounds(world: { width: number; height: number }, x: number, y: number): boolean {
  return x >= 0 && y >= 0 && x < world.width && y < world.height;
}

function clamp01(x: number): number {
  return x < 0 ? 0 : x > 1 ? 1 : x;
}

/** Allocates every layer of an n-cell world, zero-filled. */
function emptyLayers(n: number): WorldLayers {
  const z = () => new Array(n).fill(0);
  return {
    patchId: z(), substrate: z(), elevation_m: z(), wetness: z(), canopyOpenness: z(), whc_mm: z(), soilWater_mm: z(),
    film: z(), filmHours: z(), leafArea_m2: z(), pollinators: z(), mycorrhiza: z(), fertility: z(), soilNutrients: z(), mineralStress: z(),
    slope_deg: z(), aspect_deg: z(), flowTo: new Array(n).fill(-1), flowAccum: new Array(n).fill(1), landform: z(), water: z(), barrier: z(),
    tempOffset_C: z(), radiation: new Array(n).fill(1), canopyBase: z(), sideShade: z(),
    parentMaterial: z(), soilDepth_cm: z(), sand_pct: z(), clay_pct: z(), pH: new Array(n).fill(6.5), organicMatter_pct: z(),
    nitrogen: z(), phosphorus: z(), potassium: z(), calcium: z(), magnesium: z(), salinity_dSm: z(), metals: z(), litter_gC_m2: z(),
    surfaceWater_mm: z(), waterTable_m: new Array(n).fill(3), floodDays: z(), percolation_mm: z(), runoff_mm: z(), infiltration_mm_d: z(),
    grazing: z(), trampling: z(), lastFire: new Array(n).fill(-1), lastDisturbance: new Array(n).fill(-1),
  };
}

/**
 * Static wetness index 0..1 [A]: relative low position in the landscape (the dominant term),
 * the topographic wetness index, habitat (wet hollows, woodland) and water bodies; rock sheds water.
 */
/** Small fixed per-cell noise for the wetness index (deterministic from the cell index, so recomputation after edits keeps it). */
export function wetnessNoise(c: number): number {
  return ((((c + 1) * 2654435761) >>> 0) % 1000) / 1000 * 0.08 - 0.04;
}

export function computeWetness(world: World): void {
  const L = world.layers;
  const twi = wetnessIndex(world);
  let zmin = Infinity, zmax = -Infinity;
  for (const v of L.elevation_m) { if (v < zmin) zmin = v; if (v > zmax) zmax = v; }
  const span = Math.max(0.01, zmax - zmin);
  for (let c = 0; c < L.elevation_m.length; c++) {
    const kind = world.patches[L.patchId[c]].kind;
    const rel = (zmax - L.elevation_m[c]) / span;
    let wet = 0.12 + 0.6 * rel + 0.2 * (twi[c] - 0.5) + (kind === 'wetHollow' ? 0.35 : 0) + (kind === 'woodland' ? 0.05 : 0) - (L.substrate[c] === SUBSTRATE.rock ? 0.1 : 0);
    if (L.water[c] === WATER.pond || L.water[c] === WATER.stream) wet = 1;
    else if (L.water[c] === WATER.marsh) wet = Math.max(wet, 0.92);
    wet += wetnessNoise(c);
    L.wetness[c] = (Math.round(clamp01(wet) * 1000) / 1000 || 0);
    // Static depth to the water table (m) [A]: shallow under wet ground.
    L.waterTable_m[c] = (Math.round((3 * (1 - L.wetness[c]) - (L.water[c] === WATER.pond ? 0.5 : 0)) * 100) / 100 || 0);
  }
}

export function createWorld(sc: ScenarioSettings, rng: Rng, params: SimParams, streams: { terrain: Rng; soil: Rng }): World {
  const { width, height } = sc;
  const n = width * height;
  const terrain = { ...defaultTerrain(), ...(sc.terrain ?? {}) };
  const geology = { ...defaultGeology(), ...(sc.geology ?? {}) };

  // Patch seeds: the first four patches take one of each kind so every habitat exists.
  const pw = { meadow: 0.45, woodland: 0.25, rockOutcrop: 0.15, wetHollow: 0.15, ...(sc.patchWeights ?? {}) };
  const pwTotal = pw.meadow + pw.woodland + pw.rockOutcrop + pw.wetHollow;
  const patches: Patch[] = [];
  for (let i = 0; i < sc.patchCount; i++) {
    const r = rng.next() * pwTotal;
    const kind: PatchKind = i < PATCH_KINDS.length
      ? PATCH_KINDS[i]
      : r < pw.meadow ? 'meadow' : r < pw.meadow + pw.woodland ? 'woodland' : r < pw.meadow + pw.woodland + pw.rockOutcrop ? 'rockOutcrop' : 'wetHollow';
    patches.push({ id: i, kind, x: rng.range(0, width), y: rng.range(0, height) });
  }

  const L = emptyLayers(n);
  const world: World = { width, height, cellSize_m: sc.cellSize_m, latitude_deg: sc.latitude_deg, patches, layers: L };
  const elev = generateElevation(width, height, terrain, streams.terrain);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const c = y * width + x;
      // Nearest patch seed (Voronoi tessellation).
      let best = 0, bestD = Infinity;
      for (const p of patches) {
        const d = (p.x - x - 0.5) ** 2 + (p.y - y - 0.5) ** 2;
        if (d < bestD) { bestD = d; best = p.id; }
      }
      const kind = patches[best].kind;
      L.patchId[c] = best;
      const fx = width > 1 ? x / (width - 1) : 0;
      const boulder = kind !== 'rockOutcrop' && kind !== 'wetHollow' && rng.chance(terrain.boulderChance);
      const substrate: SubstrateCode = kind === 'rockOutcrop' || boulder ? SUBSTRATE.rock : SUBSTRATE.soil;
      L.substrate[c] = substrate;
      L.elevation_m[c] = (Math.round((elev[c] + (kind === 'rockOutcrop' ? 0.6 : 0) - (kind === 'wetHollow' ? 0.3 : 0)) * 100) / 100 || 0);
      let open = 0.55 + 0.45 * fx;
      if (kind === 'woodland') open *= 0.5;
      if (kind === 'rockOutcrop') open = Math.max(open, 0.9);
      L.canopyBase[c] = (Math.round(clamp01(open) * 1000) / 1000 || 0);
      L.canopyOpenness[c] = L.canopyBase[c];
      L.grazing[c] = kind === 'meadow' ? params.meadowGrazing : 0;
    }
  }
  computeTopography(world);
  placeWaterBodies(world, terrain, streams.terrain);
  computeTopography(world);
  computeWetness(world);

  // Mycorrhizal soil inoculum 0..1 [A]: a static field, highest under woodland, low on rock. It
  // gates germination and feeds the subterranean, mycoheterotrophic clubmoss gametophyte.
  for (let c = 0; c < n; c++) {
    const base = L.substrate[c] === SUBSTRATE.rock ? 0.05 : MYC[patches[L.patchId[c]].kind];
    L.mycorrhiza[c] = (Math.round(clamp01(base + rng.range(-0.15, 0.15)) * 1000) / 1000 || 0);
  }

  // Geology and soils (geology.ts), then derived water capacity and fertility.
  assignParentMaterial(world, geology, streams.soil);
  initialSoils(world, geology, streams.soil);
  deriveSoil(world);
  for (let c = 0; c < n; c++) {
    L.soilWater_mm[c] = (Math.round(L.whc_mm[c] * 0.6 * 10) / 10 || 0);
    L.soilNutrients[c] = L.fertility[c];
    if (L.water[c] === WATER.pond) L.surfaceWater_mm[c] = 300;
  }
  for (const b of sc.barriers ?? []) {
    for (let y = Math.max(0, b.y0); y <= Math.min(height - 1, b.y1); y++) for (let x = Math.max(0, b.x0); x <= Math.min(width - 1, b.x1); x++) L.barrier[y * width + x] = 1;
  }
  computeMicroclimate(world, params.climate);
  return world;
}

export const MYC: Record<PatchKind, number> = { woodland: 0.8, meadow: 0.4, wetHollow: 0.3, rockOutcrop: 0.1 };

export function soilMoistureFraction(world: World, cell: number): number {
  return world.layers.soilWater_mm[cell] / world.layers.whc_mm[cell];
}

/** Moore neighbourhood (8 cells) plus the cell itself, clipped to the world. */
export function neighbourhood(world: World, cell: number, radius = 1): number[] {
  const [cx, cy] = cellXY(world, cell);
  const out: number[] = [];
  for (let dy = -radius; dy <= radius; dy++) {
    for (let dx = -radius; dx <= radius; dx++) {
      const x = cx + dx, y = cy + dy;
      if (inBounds(world, x, y)) out.push(y * world.width + x);
    }
  }
  return out;
}
