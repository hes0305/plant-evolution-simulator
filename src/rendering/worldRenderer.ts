/**
 * Canvas renderer for the landscape view. Pure drawing from state; it never changes the state and
 * nothing it draws feeds back into the simulation.
 */
import type { Individual, PatchKind, SimState, TemplateId } from '../engine/core/types';
import { TEMPLATES } from '../engine/lifecycles/registry';
import type { Glyph, StageDef } from '../engine/lifecycles/types';

export type MapLayer = 'habitat' | 'moisture' | 'film' | 'light' | 'nutrients' | 'mineral' | 'mycorrhiza' | 'elevation';

export const LAYER_LABELS: Record<MapLayer, string> = {
  habitat: 'Habitat patches and substrate',
  moisture: 'Soil moisture (fraction of capacity)',
  film: 'Surface water film today (0 to 1)',
  light: 'Light at ground level (relative)',
  nutrients: 'Available soil nutrients (relative, 0 to 1)',
  mineral: 'Mineral or salinity stress (0 to 1)',
  mycorrhiza: 'Mycorrhizal soil fungus (0 to 1)',
  elevation: 'Elevation (m)',
};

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
function stageOf(ind: Individual): StageDef {
  let m = stageMaps.get(ind.templateId);
  if (!m) { m = new Map(TEMPLATES[ind.templateId].stages.map((s) => [s.id, s])); stageMaps.set(ind.templateId, m); }
  return m.get(ind.stage)!;
}

export function cellColor(state: SimState, cell: number, layer: MapLayer): string {
  const L = state.world.layers;
  switch (layer) {
    case 'habitat': {
      const kind = state.world.patches[L.patchId[cell]].kind;
      const base = PATCH_COLORS[kind];
      return rgb(L.substrate[cell] === 1 && kind !== 'rockOutcrop' ? mix(base, [150, 146, 140], 0.6) : base);
    }
    case 'moisture':
      return rgb(mix([236, 220, 180], [40, 110, 190], L.soilWater_mm[cell] / L.whc_mm[cell]));
    case 'film':
      return rgb(mix([240, 236, 226], [0, 150, 200], L.film[cell]));
    case 'light': {
      const ground = L.canopyOpenness[cell] * Math.exp(-state.params.canopyExtinctionK * L.leafArea_m2[cell] / (state.world.cellSize_m ** 2));
      return rgb(mix([40, 50, 40], [250, 236, 150], ground));
    }
    case 'nutrients':
      return rgb(mix([246, 238, 214], [60, 120, 40], L.soilNutrients[cell]));
    case 'mineral':
      return rgb(mix([240, 240, 236], [170, 60, 140], L.mineralStress[cell] / 0.6));
    case 'mycorrhiza':
      return rgb(mix([240, 236, 226], [120, 70, 30], L.mycorrhiza[cell]));
    case 'elevation':
      return rgb(mix([90, 100, 110], [245, 245, 240], L.elevation_m[cell] / 45));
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
function glyphRadius(ind: Individual, sd: StageDef, cellPx: number): number {
  const base = cellPx / 16;
  if (sd.lifestyle === 'seed') return 1.4 * base;
  if (sd.phase === 'gametophyte') return 2 * base;
  if (sd.lifestyle === 'attached') return 2 * base;
  const rel = sd.physiology.hMax_m > 0 ? ind.size.height_m / sd.physiology.hMax_m : 0.5;
  return (2.2 + 3.2 * Math.min(1, rel)) * base;
}

export function renderWorld(g: CanvasRenderingContext2D, state: SimState, o: RenderOptions): void {
  const { width, height } = state.world;
  const px = o.cellPx;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const c = y * width + x;
      g.fillStyle = cellColor(state, c, o.layer);
      g.fillRect(x * px, y * px, px, px);
    }
  }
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
    const order = (ind: Individual) => {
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
