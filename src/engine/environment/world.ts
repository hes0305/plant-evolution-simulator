/**
 * World construction: a raster of square cells (default 1 m x 1 m) with patch identifiers and
 * static environmental layers.
 *
 * Structure [A]: two continuous gradients (moisture increases from the dry upland at y = 0 to the
 * valley floor at y = height-1; canopy openness increases from a shaded west edge to an open east
 * edge) overlaid by a Voronoi patch mosaic (meadow, woodland, rock outcrop, wet hollow) and scattered
 * boulders. Two substrates: mineral soil and rock.
 */
import type { Patch, PatchKind, SubstrateCode, World, WorldLayers } from '../core/types';
import { SUBSTRATE } from '../core/types';
import type { Rng } from '../core/rng';
import type { ScenarioSettings } from '../core/params';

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

export function createWorld(sc: ScenarioSettings, rng: Rng): World {
  const { width, height } = sc;
  const n = width * height;

  // Patch seeds: the first four patches take one of each kind so every habitat exists.
  const patches: Patch[] = [];
  for (let i = 0; i < sc.patchCount; i++) {
    const r = rng.next();
    const kind: PatchKind = i < PATCH_KINDS.length
      ? PATCH_KINDS[i]
      : r < 0.45 ? 'meadow' : r < 0.7 ? 'woodland' : r < 0.85 ? 'rockOutcrop' : 'wetHollow';
    patches.push({ id: i, kind, x: rng.range(0, width), y: rng.range(0, height) });
  }

  const L: WorldLayers = {
    patchId: new Array(n),
    substrate: new Array(n),
    elevation_m: new Array(n),
    wetness: new Array(n),
    canopyOpenness: new Array(n),
    whc_mm: new Array(n),
    soilWater_mm: new Array(n),
    film: new Array(n).fill(0),
    filmHours: new Array(n).fill(0),
    leafArea_m2: new Array(n).fill(0),
    pollinators: new Array(n).fill(0),
    mycorrhiza: new Array(n).fill(0),
    fertility: new Array(n).fill(0),
    soilNutrients: new Array(n).fill(0),
    mineralStress: new Array(n).fill(0),
  };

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
      const fy = height > 1 ? y / (height - 1) : 0;
      const fx = width > 1 ? x / (width - 1) : 0;
      const boulder = kind !== 'rockOutcrop' && kind !== 'wetHollow' && rng.chance(0.04);
      const substrate: SubstrateCode = kind === 'rockOutcrop' || boulder ? SUBSTRATE.rock : SUBSTRATE.soil;
      L.substrate[c] = substrate;
      L.elevation_m[c] = (Math.round((40 * (1 - fy) + rng.range(-1.5, 1.5) + (kind === 'rockOutcrop' ? 3 : 0) - (kind === 'wetHollow' ? 1.5 : 0)) * 100) / 100 || 0);
      let wet = 0.12 + 0.6 * fy + (kind === 'wetHollow' ? 0.35 : 0) + (kind === 'woodland' ? 0.05 : 0) - (substrate === SUBSTRATE.rock ? 0.1 : 0);
      wet += rng.range(-0.04, 0.04);
      L.wetness[c] = (Math.round(clamp01(wet) * 1000) / 1000 || 0);
      let open = 0.55 + 0.45 * fx;
      if (kind === 'woodland') open *= 0.5;
      if (kind === 'rockOutcrop') open = Math.max(open, 0.9);
      L.canopyOpenness[c] = (Math.round(clamp01(open) * 1000) / 1000 || 0);
      L.whc_mm[c] = substrate === SUBSTRATE.rock ? 6 : Math.round(45 + 70 * L.wetness[c]);
      L.soilWater_mm[c] = (Math.round(L.whc_mm[c] * 0.6 * 10) / 10 || 0);
    }
  }

  // Mycorrhizal soil inoculum 0..1 [A]: a static field, highest under woodland, low on rock. It
  // gates germination and feeds the subterranean, mycoheterotrophic clubmoss gametophyte.
  const MYC: Record<PatchKind, number> = { woodland: 0.8, meadow: 0.4, wetHollow: 0.3, rockOutcrop: 0.1 };
  for (let c = 0; c < n; c++) {
    const base = L.substrate[c] === SUBSTRATE.rock ? 0.05 : MYC[patches[L.patchId[c]].kind];
    L.mycorrhiza[c] = (Math.round(clamp01(base + rng.range(-0.15, 0.15)) * 1000) / 1000 || 0);
  }

  // Soil fertility and mineral stress [A]: fertile woodland and wet hollows, poor thin soil on rock;
  // wet hollows are mildly saline and rock outcrops metal-rich (both read as mineral stress).
  const FERT: Record<PatchKind, number> = { woodland: 0.8, meadow: 0.65, wetHollow: 0.85, rockOutcrop: 0.25 };
  const MIN: Record<PatchKind, number> = { woodland: 0.02, meadow: 0.05, wetHollow: 0.3, rockOutcrop: 0.45 };
  for (let c = 0; c < n; c++) {
    const kind = patches[L.patchId[c]].kind;
    const f = L.substrate[c] === SUBSTRATE.rock ? 0.15 : FERT[kind];
    L.fertility[c] = (Math.round(clamp01(f + rng.range(-0.1, 0.1)) * 1000) / 1000 || 0);
    L.soilNutrients[c] = L.fertility[c];
    L.mineralStress[c] = (Math.round(clamp01(MIN[kind] + rng.range(-0.05, 0.05)) * 1000) / 1000 || 0);
  }

  return { width, height, cellSize_m: sc.cellSize_m, latitude_deg: sc.latitude_deg, patches, layers: L };
}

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
