/**
 * World editing commands (stage 4). All edits go through the command queue (simulation.ts), are
 * applied at the start of a tick and are logged with that tick, so an edited experiment replays
 * exactly from its seed and command log. After an edit, the derived layers are recomputed:
 * elevation -> slope, aspect, drainage, wetness and microclimate; soil -> water capacity,
 * infiltration and fertility; water bodies -> wetness.
 */
import type { Ctx } from '../core/context';
import type { Command, EditableLayer, PatchKind } from '../core/types';
import { SUBSTRATE, WATER } from '../core/types';
import { seedAnimals } from '../ecology/animals';
import { logEvent } from '../core/events';
import { computeMicroclimate, computeTopography } from './terrain';
import { deriveSoil, PARENT_MATERIALS } from './geology';
import { computeWetness, MYC } from './world';
import { applyDisturbance } from '../ecology/disturbance';
import { TEMPLATES } from '../lifecycles/registry';

/** Editable layers with their valid range and a label (units in the label). */
export const EDITABLE_LAYERS: Record<EditableLayer, { label: string; min: number; max: number; step: number; integer?: boolean }> = {
  elevation_m: { label: 'Elevation (m)', min: -50, max: 3000, step: 0.5 },
  parentMaterial: { label: 'Parent material (code)', min: 0, max: PARENT_MATERIALS.length - 1, step: 1, integer: true },
  substrate: { label: 'Substrate (0 soil, 1 rock)', min: 0, max: 1, step: 1, integer: true },
  soilDepth_cm: { label: 'Soil depth (cm)', min: 0.5, max: 250, step: 5 },
  sand_pct: { label: 'Sand (%)', min: 1, max: 98, step: 5 },
  clay_pct: { label: 'Clay (%)', min: 1, max: 90, step: 5 },
  pH: { label: 'Soil pH', min: 3, max: 10, step: 0.25 },
  organicMatter_pct: { label: 'Organic matter (%)', min: 0.2, max: 95, step: 1 },
  nitrogen: { label: 'Available nitrogen (0 to 1)', min: 0.01, max: 1, step: 0.05 },
  phosphorus: { label: 'Available phosphorus (0 to 1)', min: 0.01, max: 1, step: 0.05 },
  potassium: { label: 'Available potassium (0 to 1)', min: 0.01, max: 1, step: 0.05 },
  calcium: { label: 'Available calcium (0 to 1)', min: 0.01, max: 1, step: 0.05 },
  magnesium: { label: 'Available magnesium (0 to 1)', min: 0.01, max: 1, step: 0.05 },
  salinity_dSm: { label: 'Salinity (dS/m)', min: 0, max: 60, step: 1 },
  metals: { label: 'Toxic metals (0 to 1)', min: 0, max: 1, step: 0.05 },
  canopyBase: { label: 'Overstory openness (0 shaded to 1 open)', min: 0, max: 1, step: 0.05 },
  grazing: { label: 'Grazing pressure (0 to 1)', min: 0, max: 1, step: 0.1 },
  trampling: { label: 'Trampling pressure (0 to 1)', min: 0, max: 1, step: 0.1 },
  mycorrhiza: { label: 'Mycorrhizal fungus (0 to 1)', min: 0, max: 1, step: 0.1 },
};

/** Cells within a radius (cells, Chebyshev distance) of a centre cell. */
export function brushCells(world: { width: number; height: number }, cell: number, radius: number): number[] {
  const W = world.width, H = world.height;
  const cx = cell % W, cy = Math.floor(cell / W);
  const out: number[] = [];
  for (let y = cy - radius; y <= cy + radius; y++) for (let x = cx - radius; x <= cx + radius; x++) {
    if (x < 0 || y < 0 || x >= W || y >= H) continue;
    if (Math.hypot(x - cx, y - cy) > radius + 0.5) continue;
    out.push(y * W + x);
  }
  return out;
}

const r = (x: number, d: number) => (Math.round(x * 10 ** d) / 10 ** d || 0);

function refreshTerrain(ctx: Ctx): void {
  const world = ctx.state.world;
  computeTopography(world);
  computeWetness(world);
  computeMicroclimate(world, ctx.state.params.climate);
}

function patchOfKind(ctx: Ctx, kind: PatchKind, cell: number): number {
  const world = ctx.state.world;
  // Painted habitat gets its own patch record (patch ids are indexes into world.patches).
  const existing = world.patches.find((p) => p.kind === kind && p.painted);
  if (existing) return existing.id;
  const id = world.patches.length;
  world.patches.push({ id, kind, x: cell % world.width, y: Math.floor(cell / world.width), painted: true });
  return id;
}

/** Applies one editing command (not 'introduce', which simulation.ts handles). Returns true if handled. */
export function applyEditCommand(ctx: Ctx, cmd: Command): boolean {
  const s = ctx.state;
  const world = s.world;
  const L = world.layers;
  switch (cmd.type) {
    case 'editCells': {
      const def = EDITABLE_LAYERS[cmd.layer];
      if (!def) return true;
      const arr = L[cmd.layer] as number[];
      for (const c of cmd.cells) {
        let v = cmd.mode === 'add' ? arr[c] + cmd.value : cmd.value;
        v = Math.max(def.min, Math.min(def.max, v));
        arr[c] = def.integer ? Math.round(v) : r(v, 3);
        if (cmd.layer === 'clay_pct' && L.sand_pct[c] + L.clay_pct[c] > 99) L.sand_pct[c] = 99 - L.clay_pct[c];
        if (cmd.layer === 'sand_pct' && L.sand_pct[c] + L.clay_pct[c] > 99) L.clay_pct[c] = 99 - L.sand_pct[c];
        if (cmd.layer === 'canopyBase') L.canopyOpenness[c] = L.canopyBase[c];
      }
      if (cmd.layer === 'elevation_m') refreshTerrain(ctx);
      if (cmd.layer === 'substrate') computeWetness(world);
      deriveSoil(world, cmd.cells);
      logEvent(s, { type: 'edit', level: 'info', message: `${def.label} ${cmd.mode === 'add' ? `changed by ${cmd.value}` : `set to ${cmd.value}`} in ${cmd.cells.length} cell(s)` });
      return true;
    }
    case 'setWater': {
      for (const c of cmd.cells) {
        L.water[c] = cmd.water;
        if (cmd.water === WATER.pond) L.surfaceWater_mm[c] = Math.max(L.surfaceWater_mm[c], 300);
        if (cmd.water === WATER.stream) L.surfaceWater_mm[c] = Math.max(L.surfaceWater_mm[c], 30);
        if (cmd.water === WATER.none || cmd.water === WATER.marsh) L.surfaceWater_mm[c] = 0;
        if (cmd.water !== WATER.none) { L.substrate[c] = SUBSTRATE.soil; L.soilWater_mm[c] = L.whc_mm[c]; }
      }
      computeWetness(world);
      const label = ['dry ground', 'stream', 'pond', 'marsh'][cmd.water] ?? 'water';
      logEvent(s, { type: 'edit', level: 'info', message: `Set ${cmd.cells.length} cell(s) to ${label}` });
      return true;
    }
    case 'setBarrier': {
      for (const c of cmd.cells) L.barrier[c] = cmd.value;
      logEvent(s, { type: 'edit', level: 'info', message: `${cmd.value ? 'Barrier built on' : 'Barrier removed from'} ${cmd.cells.length} cell(s)` });
      return true;
    }
    case 'paintHabitat': {
      const pid = patchOfKind(ctx, cmd.kind, cmd.cells[0] ?? 0);
      for (const c of cmd.cells) {
        L.patchId[c] = pid;
        L.barrier[c] = 0;
        const fx = world.width > 1 ? (c % world.width) / (world.width - 1) : 0;
        let open = 0.55 + 0.45 * fx;
        if (cmd.kind === 'woodland') open *= 0.5;
        if (cmd.kind === 'rockOutcrop') open = Math.max(open, 0.9);
        L.canopyBase[c] = r(open, 3);
        L.canopyOpenness[c] = L.canopyBase[c];
        L.substrate[c] = cmd.kind === 'rockOutcrop' ? SUBSTRATE.rock : SUBSTRATE.soil;
        if (cmd.kind === 'rockOutcrop') L.soilDepth_cm[c] = Math.min(L.soilDepth_cm[c], 4);
        L.mycorrhiza[c] = MYC[cmd.kind];
      }
      computeWetness(world);
      deriveSoil(world, cmd.cells);
      logEvent(s, { type: 'edit', level: 'info', message: `Painted ${cmd.cells.length} cell(s) as ${cmd.kind}` });
      return true;
    }
    case 'disturb':
      applyDisturbance(ctx, cmd.cells, cmd.kind);
      return true;
    case 'setParam':
      setParam(ctx, cmd.path, cmd.value);
      return true;
    default:
      return false;
  }
}

/**
 * Sets a parameter by path: 'climate.<name>', '<global name>', 'tp.<templateId>.<name>' or
 * 'world.latitude_deg'. Unknown paths and type mismatches are ignored (and logged).
 */
/** Plausible ranges for parameters edited by hand; values outside are clamped [A]. */
export const PARAM_LIMITS: Record<string, [number, number]> = {
  'climate.meanTemp_C': [-30, 40], 'climate.tempAmplitude_C': [0, 30], 'climate.tempAnomalySD_C': [0, 10], 'climate.tempAnomalyAR': [0, 0.99],
  'climate.wetAfterWet': [0, 0.99], 'climate.wetAfterDry': [0, 0.99], 'climate.precipScale': [0, 10], 'climate.precipSeasonality': [-1, 1],
  'climate.tempTrend_C_per_decade': [-5, 5], 'climate.precipTrend_pct_per_decade': [-50, 50], 'climate.droughtsPerYear': [0, 10],
  'climate.droughtLength_d': [1, 200], 'climate.heatWavesPerYear': [0, 10], 'climate.heatWaveLength_d': [1, 60], 'climate.heatWaveAnomaly_C': [0, 20],
  'climate.lapseRate_C_per_m': [0, 0.012], 'climate.prevailingWindToward_deg': [0, 360], 'climate.prevailingWindStrength': [0, 1],
  'climate.rainShape': [0.1, 5], 'climate.rainScale_mm': [0.1, 100], 'climate.tempLag_d': [0, 90],
  fireIgnitionsPerYear: [0, 50], fireSpread: [0, 1], soilTimeAcceleration: [0, 1000], soilStep_d: [1, 365], maxIndividuals: [100, 50000],
  censusInterval: [1, 365],
  'interactions.facilitation': [0, 3], 'interactions.pathogens': [0, 3], 'interactions.seedPredation': [0, 3], 'interactions.mycorrhizalFeedback': [0, 3], 'interactions.decomposers': [0, 5],
  'animals.pollinators': [0, 500], 'animals.grazers': [0, 200], 'animals.frugivores': [0, 200], nDeposition_gN_m2_yr: [0, 10],
};

export function setParam(ctx: Ctx, path: string, value: number | boolean): void {
  const s = ctx.state;
  const parts = path.split('.');
  let ok = false;
  const lim = PARAM_LIMITS[path];
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) value = NaN;
    else if (lim) value = Math.max(lim[0], Math.min(lim[1], value));
    if (Number.isNaN(value)) { logEvent(s, { type: 'edit', level: 'info', message: `Ignored a non-numeric value for ${path}` }); return; }
  }
  if (parts[0] === 'climate' && parts.length === 2 && parts[1] in s.params.climate) {
    const c = s.params.climate as unknown as Record<string, number | boolean>;
    if (typeof c[parts[1]] === typeof value) { c[parts[1]] = value; ok = true; }
    if (parts[1] === 'lapseRate_C_per_m') computeMicroclimate(s.world, s.params.climate);
  } else if (parts[0] === 'tp' && parts.length === 3 && parts[1] in TEMPLATES) {
    const tp = s.templateParams[parts[1] as keyof typeof TEMPLATES];
    if (typeof value === 'number' && parts[2] in tp) { tp[parts[2]] = value; ok = true; }
  } else if (parts[0] === 'world' && parts[1] === 'latitude_deg' && typeof value === 'number') {
    s.world.latitude_deg = Math.max(-80, Math.min(80, value));
    s.scenario.latitude_deg = s.world.latitude_deg;
    computeMicroclimate(s.world, s.params.climate);
    ok = true;
  } else if ((parts[0] === 'interactions' || parts[0] === 'animals') && parts.length === 2 && parts[1] in s.params[parts[0]] && typeof value === 'number') {
    const grp = s.params[parts[0]] as unknown as Record<string, number>;
    grp[parts[1]] = parts[0] === 'animals' ? Math.round(value) : value;
    // Raising an animal number releases the extra animals now (lowering it lets numbers fall naturally).
    if (parts[0] === 'animals') seedAnimals(ctx);
    ok = true;
  } else if (parts.length === 1 && parts[0] in s.params) {
    const p = s.params as unknown as Record<string, unknown>;
    if (typeof p[parts[0]] === typeof value) { p[parts[0]] = value; ok = true; }
  }
  logEvent(s, { type: 'edit', level: ok ? 'notable' : 'info', message: ok ? `Parameter ${path} set to ${value}` : `Ignored unknown parameter ${path}` });
}
