/**
 * Canvas renderer for the landscape view. Pure drawing from state; it never changes the state and
 * nothing it draws feeds back into the simulation.
 */
import type { PatchKind, TemplateId } from '../engine/core/types';
import type { SimView, LiteIndividual } from '../sync/view';
import { TEMPLATES } from '../engine/lifecycles/registry';
import type { Glyph, StageDef } from '../engine/lifecycles/types';

export type MapLayer =
  | 'habitat' | 'elevation' | 'slope' | 'aspect' | 'landform' | 'water' | 'moisture' | 'film' | 'waterTable'
  | 'light' | 'microclimate' | 'radiation' | 'parentMaterial' | 'soilDepth' | 'sand' | 'pH' | 'organicMatter'
  | 'nitrogen' | 'phosphorus' | 'calcium' | 'salinity' | 'metals' | 'fertility' | 'nutrients' | 'mineral' | 'litter'
  | 'mycorrhiza' | 'grazing' | 'trampling' | 'fire' | 'disturbance';

/** Layer labels, grouped for the layer menu (group name before the first colon). */
export const LAYER_LABELS: Record<MapLayer, string> = {
  habitat: 'Habitat: patches, substrate, water and barriers',
  elevation: 'Terrain: elevation (m, shaded relief)',
  slope: 'Terrain: slope (degrees)',
  aspect: 'Terrain: aspect (direction the slope faces)',
  landform: 'Terrain: landform class',
  water: 'Water: water bodies and standing water',
  moisture: 'Water: soil moisture (fraction of capacity)',
  film: 'Water: surface water film today (0 to 1)',
  waterTable: 'Water: depth to water table (m)',
  light: 'Climate: light at ground level (relative)',
  microclimate: 'Climate: temperature offset (degC, lapse rate and aspect)',
  radiation: 'Climate: relative solar radiation (slope and aspect)',
  parentMaterial: 'Geology: parent material',
  soilDepth: 'Soil: depth (cm)',
  sand: 'Soil: sand (%)',
  pH: 'Soil: pH',
  organicMatter: 'Soil: organic matter (%)',
  nitrogen: 'Soil: available nitrogen (0 to 1)',
  phosphorus: 'Soil: available phosphorus (0 to 1)',
  calcium: 'Soil: calcium to magnesium balance',
  salinity: 'Soil: salinity (dS/m)',
  metals: 'Soil: toxic metals (0 to 1)',
  fertility: 'Soil: fertility (nutrient supply, 0 to 1)',
  nutrients: 'Soil: available nutrients today (0 to 1)',
  mineral: 'Soil: combined mineral stress (0 to 1)',
  litter: 'Disturbance: litter and fuel (gC/m2)',
  mycorrhiza: 'Biota: mycorrhizal soil fungus (0 to 1)',
  grazing: 'Disturbance: grazing pressure (0 to 1)',
  trampling: 'Disturbance: trampling pressure (0 to 1)',
  fire: 'Disturbance: years since fire',
  disturbance: 'Disturbance: years since any disturbance',
};

export const PM_COLORS: [number, number, number][] = [
  [230, 190, 190], [235, 235, 205], [240, 215, 160], [170, 160, 150], [120, 160, 120], [205, 185, 145], [110, 85, 60], [190, 215, 235],
];
export const LANDFORM_COLORS: [number, number, number][] = [
  [235, 235, 220], [200, 120, 90], [225, 170, 120], [230, 205, 150], [190, 215, 160], [150, 200, 190], [110, 160, 200],
];

export interface RenderOptions {
  cellPx: number;
  layer: MapLayer;
  showIndividuals: boolean;
  hidden: Set<TemplateId>;
  selectedCell: number | null;
}

const PATCH_COLORS: Record<PatchKind, [number, number, number]> = {
  meadow: [214, 226, 178],
  woodland: [170, 190, 150],
  rockOutcrop: [196, 192, 184],
  wetHollow: [178, 210, 214],
};

function rgb(c: [number, number, number]): string {
  return `rgb(${c[0] | 0},${c[1] | 0},${c[2] | 0})`;
}

function mix(a: [number, number, number], b: [number, number, number], t: number): [number, number, number] {
  const u = Math.max(0, Math.min(1, t));
  return [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u];
}

const stageMaps = new Map<TemplateId, Map<string, StageDef>>();
function stageOf(ind: LiteIndividual): StageDef {
  let m = stageMaps.get(ind.templateId);
  if (!m) { m = new Map(TEMPLATES[ind.templateId].stages.map((s) => [s.id, s])); stageMaps.set(ind.templateId, m); }
  return m.get(ind.stage)!;
}

let elevRange: { arr: number[]; tick: number; min: number; max: number } | null = null;
function rangeOf(arr: number[], tick: number) {
  let min = Infinity, max = -Infinity;
  for (const v of arr) { if (v < min) min = v; if (v > max) max = v; }
  return { arr, tick, min, max };
}
/** Forces the elevation colour range to be recomputed (after an edit within the same tick). */
export function invalidateRenderCaches(): void { elevRange = null; }

const WATER_RGB: [number, number, number] = [80, 140, 210];
const seq = (lo: [number, number, number], hi: [number, number, number], v: number, min: number, max: number) => rgb(mix(lo, hi, (v - min) / (max - min || 1)));

export function cellColor(state: SimView, cell: number, layer: MapLayer): string {
  const L = state.world.layers;
  const yrs = (t: number) => (t < 0 ? 99 : (state.tick - t) / 365);
  switch (layer) {
    case 'habitat': {
      if (L.barrier[cell] === 1) return 'rgb(60,60,60)';
      if (L.water[cell] === 2 || L.water[cell] === 1) return rgb(WATER_RGB);
      const kind = state.world.patches[L.patchId[cell]].kind;
      let base = PATCH_COLORS[kind];
      if (L.water[cell] === 3) base = mix(base, [120, 170, 160], 0.5);
      if (L.lastFire[cell] >= 0 && state.tick - L.lastFire[cell] < 365) base = mix(base, [70, 60, 55], 0.5);
      return rgb(L.substrate[cell] === 1 && kind !== 'rockOutcrop' ? mix(base, [150, 146, 140], 0.6) : base);
    }
    case 'elevation': {
      if (!elevRange || elevRange.arr !== L.elevation_m || elevRange.tick !== state.tick) elevRange = rangeOf(L.elevation_m, state.tick);
      const t = (L.elevation_m[cell] - elevRange.min) / Math.max(0.01, elevRange.max - elevRange.min);
      const base = mix([95, 140, 95], [235, 225, 200], t);
      // Hillshade from the northwest.
      const asp = L.aspect_deg[cell];
      const shade = asp < 0 ? 1 : 1 + 0.6 * Math.sin((L.slope_deg[cell] * Math.PI) / 180) * Math.cos(((asp - 315) * Math.PI) / 180);
      return rgb([base[0] * shade, base[1] * shade, base[2] * shade].map((v) => Math.min(255, v)) as [number, number, number]);
    }
    case 'slope': return seq([245, 245, 235], [150, 60, 40], L.slope_deg[cell], 0, 40);
    case 'aspect': {
      const a = L.aspect_deg[cell];
      if (a < 0) return 'rgb(235,235,235)';
      const southness = Math.cos(((a - 180) * Math.PI) / 180);
      return rgb(mix([90, 120, 200], [230, 140, 60], (southness + 1) / 2));
    }
    case 'landform': return rgb(LANDFORM_COLORS[L.landform[cell]] ?? [200, 200, 200]);
    case 'water': {
      if (L.water[cell] === 2 || L.water[cell] === 1) return rgb(WATER_RGB);
      if (L.water[cell] === 3) return 'rgb(120,175,170)';
      if (L.floodDays[cell] > 0) return 'rgb(110,160,220)';
      return seq([245, 240, 225], [150, 190, 230], L.surfaceWater_mm[cell] + L.wetness[cell] * 10, 0, 20);
    }
    case 'moisture':
      return rgb(mix([236, 220, 180], [40, 110, 190], L.soilWater_mm[cell] / L.whc_mm[cell]));
    case 'film':
      return rgb(mix([240, 236, 226], [0, 150, 200], L.film[cell]));
    case 'waterTable': return seq([40, 90, 180], [240, 230, 210], L.waterTable_m[cell], 0, 3);
    case 'light': {
      const ground = L.canopyOpenness[cell] * L.radiation[cell] * Math.exp(-state.params.canopyExtinctionK * (L.leafArea_m2[cell] / (state.world.cellSize_m ** 2) + L.sideShade[cell]));
      return rgb(mix([40, 50, 40], [250, 236, 150], ground));
    }
    case 'microclimate': {
      const v = L.tempOffset_C[cell];
      return v >= 0 ? seq([245, 245, 245], [220, 80, 50], v, 0, 3) : seq([245, 245, 245], [60, 110, 210], -v, 0, 3);
    }
    case 'radiation': return seq([70, 80, 120], [255, 220, 120], L.radiation[cell], 0.4, 1.4);
    case 'parentMaterial': return rgb(PM_COLORS[L.parentMaterial[cell]] ?? [200, 200, 200]);
    case 'soilDepth': return seq([235, 225, 200], [110, 75, 45], L.soilDepth_cm[cell], 0, 120);
    case 'sand': return seq([150, 110, 90], [245, 225, 150], L.sand_pct[cell], 0, 100);
    case 'pH': {
      const v = L.pH[cell];
      return v < 6.5 ? rgb(mix([210, 60, 60], [235, 235, 210], (v - 3.5) / 3)) : rgb(mix([235, 235, 210], [60, 90, 200], (v - 6.5) / 2.5));
    }
    case 'organicMatter': return seq([235, 225, 200], [60, 45, 30], Math.log1p(L.organicMatter_pct[cell]), 0, Math.log1p(60));
    case 'nitrogen': return seq([245, 240, 220], [40, 120, 50], L.nitrogen[cell], 0, 1);
    case 'phosphorus': return seq([245, 240, 220], [150, 60, 150], L.phosphorus[cell], 0, 1);
    case 'calcium': {
      const r = L.calcium[cell] / Math.max(0.02, L.magnesium[cell]);
      return r < 1 ? rgb(mix([110, 160, 110], [240, 240, 225], r)) : rgb(mix([240, 240, 225], [200, 200, 240], (r - 1) / 2));
    }
    case 'salinity': return seq([245, 245, 240], [200, 120, 40], L.salinity_dSm[cell], 0, 12);
    case 'metals': return seq([245, 245, 240], [90, 130, 90], L.metals[cell], 0, 0.8);
    case 'fertility': return seq([240, 230, 210], [60, 120, 40], L.fertility[cell], 0, 1);
    case 'nutrients':
      return rgb(mix([246, 238, 214], [60, 120, 40], L.soilNutrients[cell]));
    case 'mineral':
      return rgb(mix([240, 240, 236], [170, 60, 140], L.mineralStress[cell] / 0.6));
    case 'litter': return seq([245, 240, 225], [120, 80, 40], L.litter_gC_m2[cell], 0, 400);
    case 'mycorrhiza':
      return rgb(mix([240, 236, 226], [120, 70, 30], L.mycorrhiza[cell]));
    case 'grazing': return seq([245, 245, 235], [190, 120, 40], L.grazing[cell], 0, 1);
    case 'trampling': return seq([245, 245, 235], [120, 90, 70], L.trampling[cell], 0, 1);
    case 'fire': return L.lastFire[cell] < 0 ? 'rgb(235,235,225)' : seq([40, 30, 25], [235, 200, 150], yrs(L.lastFire[cell]), 0, 10);
    case 'disturbance': return L.lastDisturbance[cell] < 0 ? 'rgb(235,235,225)' : seq([150, 40, 40], [235, 225, 200], yrs(L.lastDisturbance[cell]), 0, 5);
  }
}

function drawGlyph(g: CanvasRenderingContext2D, glyph: Glyph, x: number, y: number, r: number, color: string, filled: boolean): void {
  g.fillStyle = color;
  g.strokeStyle = color;
  g.lineWidth = 1;
  g.beginPath();
  switch (glyph) {
    case 'dot': g.arc(x, y, Math.max(0.8, r * 0.5), 0, Math.PI * 2); g.fill(); return;
    case 'ring': g.arc(x, y, r, 0, Math.PI * 2); if (filled) g.fill(); else g.stroke(); return;
    case 'cross': g.moveTo(x - r, y); g.lineTo(x + r, y); g.moveTo(x, y - r); g.lineTo(x, y + r); g.stroke(); return;
    case 'diamond': g.moveTo(x, y - r); g.lineTo(x + r, y); g.lineTo(x, y + r); g.lineTo(x - r, y); g.closePath(); if (filled) g.fill(); else g.stroke(); return;
    case 'square': g.rect(x - r, y - r, 2 * r, 2 * r); if (filled) g.fill(); else g.stroke(); return;
    case 'triangle': g.moveTo(x, y - r); g.lineTo(x + r, y + r); g.lineTo(x - r, y + r); g.closePath(); g.fill(); return;
    case 'star': {
      for (let i = 0; i < 10; i++) {
        const a = -Math.PI / 2 + (i * Math.PI) / 5;
        const rr = i % 2 === 0 ? r : r * 0.45;
        if (i === 0) g.moveTo(x + rr * Math.cos(a), y + rr * Math.sin(a)); else g.lineTo(x + rr * Math.cos(a), y + rr * Math.sin(a));
      }
      g.closePath(); g.fill(); g.strokeStyle = 'rgba(0,0,0,0.5)'; g.stroke(); return;
    }
    case 'stalk': g.moveTo(x, y); g.lineTo(x, y - r * 2.2); g.stroke(); g.beginPath(); g.arc(x, y - r * 2.2, Math.max(1, r * 0.45), 0, Math.PI * 2); g.fill(); return;
  }
}

/** Glyph size in pixels for an individual, scaled by height relative to its stage maximum. */
function glyphRadius(ind: LiteIndividual, sd: StageDef, cellPx: number): number {
  const base = cellPx / 16;
  if (sd.lifestyle === 'seed') return 1.4 * base;
  if (sd.phase === 'gametophyte') return 2 * base;
  if (sd.lifestyle === 'attached') return 2 * base;
  const rel = sd.physiology.hMax_m > 0 ? ind.size.height_m / sd.physiology.hMax_m : 0.5;
  return (2.2 + 3.2 * Math.min(1, rel)) * base;
}

export function renderWorld(g: CanvasRenderingContext2D, state: SimView, o: RenderOptions): void {
  elevRange = null;
  const { width, height } = state.world;
  const px = o.cellPx;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const c = y * width + x;
      g.fillStyle = cellColor(state, c, o.layer);
      g.fillRect(x * px, y * px, px, px);
    }
  }
  // Barriers are drawn on every layer (dark cross-hatch).
  const L = state.world.layers;
  g.strokeStyle = 'rgba(20,20,20,0.85)';
  g.lineWidth = 1.5;
  g.beginPath();
  for (let c = 0; c < L.barrier.length; c++) {
    if (L.barrier[c] !== 1 || o.layer === 'habitat') continue;
    const x = (c % width) * px, y = Math.floor(c / width) * px;
    g.moveTo(x, y); g.lineTo(x + px, y + px); g.moveTo(x + px, y); g.lineTo(x, y + px);
  }
  g.stroke();
  if (px >= 10) {
    g.strokeStyle = 'rgba(0,0,0,0.05)';
    g.lineWidth = 1;
    g.beginPath();
    for (let x = 0; x <= width; x++) { g.moveTo(x * px + 0.5, 0); g.lineTo(x * px + 0.5, height * px); }
    for (let y = 0; y <= height; y++) { g.moveTo(0, y * px + 0.5); g.lineTo(width * px, y * px + 0.5); }
    g.stroke();
  }
  if (o.showIndividuals) {
    // Draw in order: seeds, gametophytes, sporophytes by height, attached sporophytes last.
    const order = (ind: LiteIndividual) => {
      const sd = stageOf(ind);
      return sd.lifestyle === 'seed' ? 0 : sd.phase === 'gametophyte' ? 1 : sd.lifestyle === 'attached' ? 3 : 2;
    };
    const list = state.individuals.filter((i) => i.alive && !o.hidden.has(i.templateId));
    list.sort((a, b) => order(a) - order(b) || a.size.height_m - b.size.height_m || a.id - b.id);
    const cs = state.world.cellSize_m;
    for (const ind of list) {
      const sd = stageOf(ind);
      const x0 = (ind.cell % width) * px, y0 = Math.floor(ind.cell / width) * px;
      const x = x0 + (ind.pos[0] / cs) * px, y = y0 + (ind.pos[1] / cs) * px;
      const color = sd.lifestyle === 'seed' ? '#6b4f2a' : TEMPLATES[ind.templateId].color;
      drawGlyph(g, sd.glyph, x, y, glyphRadius(ind, sd, px), color, sd.phase === 'sporophyte' || ind.reproduction.gametangiaMature);
    }
  }
  if (o.selectedCell !== null) {
    const x = (o.selectedCell % width) * px, y = Math.floor(o.selectedCell / width) * px;
    g.strokeStyle = '#d6336c';
    g.lineWidth = 2;
    g.strokeRect(x + 1, y + 1, px - 2, px - 2);
  }
}

/** Draws a single glyph into a small canvas for legends. */
export function drawLegendGlyph(g: CanvasRenderingContext2D, templateId: TemplateId, stageId: string, size: number): void {
  const sd = TEMPLATES[templateId].stages.find((s) => s.id === stageId)!;
  g.clearRect(0, 0, size, size);
  const color = sd.lifestyle === 'seed' ? '#6b4f2a' : TEMPLATES[templateId].color;
  drawGlyph(g, sd.glyph, size / 2, sd.glyph === 'stalk' ? size * 0.8 : size / 2, size * 0.32, color, true);
}
