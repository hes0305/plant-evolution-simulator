/**
 * Stage 4 (Prompt 5): spatial world, climate, soils, hydrology, light and disturbance, niches and
 * editing. Terrain and hydrology are tested on synthetic surfaces written into a small test world;
 * climate on long weather draws; disturbance, niches and editing on running worlds.
 */
import { describe, it, expect } from 'vitest';
import { Rng, initStream } from '../src/engine/core/rng';
import { computeTopography, computeMicroclimate } from '../src/engine/environment/terrain';
import { deriveSoil, soilProcesses, PM_INDEX } from '../src/engine/environment/geology';
import { updateHydrology } from '../src/engine/environment/hydrology';
import { drawWeather, initialWeather } from '../src/engine/environment/weather';
import { climateNormals } from '../src/engine/environment/climate';
import { pHFactor, floodFactor } from '../src/engine/ecology/niche';
import { applyDisturbance, disturbancePhase } from '../src/engine/ecology/disturbance';
import { createContext } from '../src/engine/core/simulation';
import {
  PRESETS, presetParams, createSimulation, queueCommand, applyPendingCommands, runTicks, step, defaultParams, NICHES,
  type SimState, type Weather,
} from '../src/engine';
import { WATER, SUBSTRATE } from '../src/engine/core/types';
import { stateHash } from '../src/engine/core/hash';
import { world } from './helpers';

const empty = (seed = 'env', mutate?: Parameters<typeof world>[2]) => world(seed, [], mutate);

/** Writes a plane z = a*x + b*y (m per cell) into the world and recomputes topography. */
function plane(s: SimState, a: number, b: number): void {
  const W = s.world.width;
  s.world.layers.elevation_m.forEach((_, c) => { s.world.layers.elevation_m[c] = 100 + a * (c % W) + b * Math.floor(c / W); });
  computeTopography(s.world);
  computeMicroclimate(s.world, s.params.climate);
}

const dryDay = (over: Partial<Weather> = {}): Weather => ({ ...initialWeather(45), tmean_C: 15, tmax_C: 20, tmin_C: 10, par_mol: 30, ...over });

describe('terrain and topography', () => {
  it('a plane falling to the south has the expected slope, a south aspect and downhill flow', () => {
    const s = empty();
    plane(s, 0, -0.5); // y grows southward, so elevation falls toward the south
    const L = s.world.layers;
    const W = s.world.width;
    const c = 8 * W + 10;
    expect(L.slope_deg[c]).toBeCloseTo((Math.atan(0.5) * 180) / Math.PI, 1);
    expect(L.aspect_deg[c]).toBeCloseTo(180, 0);
    expect(L.flowTo[c]).toBe(c + W);
    // Contributing area grows downslope: the bottom row collects the column above it.
    expect(L.flowAccum[(s.world.height - 1) * W + 10]).toBe(s.world.height);
    // Equator-facing slopes (northern hemisphere) get more radiation and are warmer.
    expect(L.radiation[c]).toBeGreaterThan(1.3);
    expect(L.tempOffset_C[c]).toBeGreaterThan(-s.params.climate.lapseRate_C_per_m * (L.elevation_m[c] - 100 + 0.5 * 8.5));
  });

  it('north-facing slopes get less radiation than south-facing ones, and higher ground is cooler', () => {
    const s = empty();
    plane(s, 0, 0.5); // rises to the south: faces north
    const c = 8 * s.world.width + 10;
    expect(s.world.layers.aspect_deg[c]).toBeCloseTo(0, 0);
    expect(s.world.layers.radiation[c]).toBeLessThan(0.7);
    plane(s, 20, 0); // steep east-west ramp: temperature falls with elevation (lapse rate)
    const L = s.world.layers;
    expect(L.tempOffset_C[8 * s.world.width + 27]).toBeLessThan(L.tempOffset_C[8 * s.world.width]);
  });

  it('a closed bowl drains to its centre, which is classed as a depression', () => {
    const s = empty();
    const W = s.world.width, H = s.world.height;
    const cx = 14, cy = 9;
    s.world.layers.elevation_m.forEach((_, c) => { s.world.layers.elevation_m[c] = 100 + 0.1 * ((c % W - cx) ** 2 + (Math.floor(c / W) - cy) ** 2); });
    computeTopography(s.world);
    const centre = cy * W + cx;
    expect(s.world.layers.flowTo[centre]).toBe(-1);
    expect(s.world.layers.landform[centre]).toBe(6);
    expect(s.world.layers.flowAccum[centre]).toBe(W * H);
  });

  it('the default world has fine-grained heterogeneity: several parent materials, landforms and pH classes', () => {
    const s = createSimulation({ seed: 'het' });
    const L = s.world.layers;
    expect(new Set(L.parentMaterial).size).toBeGreaterThanOrEqual(2);
    expect(new Set(L.landform).size).toBeGreaterThanOrEqual(4);
    expect(new Set(L.pH.map((v) => Math.round(v))).size).toBeGreaterThanOrEqual(3);
    expect(L.water.some((w) => w === WATER.pond)).toBe(true);
  });
});

describe('hydrology', () => {
  it('runoff is routed downslope: the foot of a slope ends wetter than its crest after heavy rain', () => {
    const s = empty();
    plane(s, 0, -0.3);
    const L = s.world.layers;
    const W = s.world.width;
    for (let c = 0; c < L.elevation_m.length; c++) { L.infiltration_mm_d[c] = 5; L.soilWater_mm[c] = 0.3 * L.whc_mm[c]; L.water[c] = WATER.none; L.substrate[c] = SUBSTRATE.soil; L.leafArea_m2[c] = 0; L.canopyOpenness[c] = 1; }
    updateHydrology(s.world, dryDay({ wet: true, precip_mm: 60 }), s.params);
    const top = 1 * W + 10, foot = (s.world.height - 2) * W + 10;
    expect(L.soilWater_mm[foot] / L.whc_mm[foot]).toBeGreaterThan(L.soilWater_mm[top] / L.whc_mm[top]);
    expect(L.runoff_mm[top]).toBeGreaterThan(0);
  });

  it('water ponds in a closed depression, counts flood days and sets a full free-water film', () => {
    const s = empty();
    const W = s.world.width;
    const L = s.world.layers;
    L.elevation_m.forEach((_, c) => { L.elevation_m[c] = 100 + 0.05 * ((c % W - 14) ** 2 + (Math.floor(c / W) - 9) ** 2); });
    computeTopography(s.world);
    for (let c = 0; c < L.elevation_m.length; c++) { L.water[c] = WATER.none; L.waterTable_m[c] = 3; L.soilWater_mm[c] = L.whc_mm[c]; }
    updateHydrology(s.world, dryDay({ wet: true, precip_mm: 80 }), s.params);
    const centre = 9 * W + 14;
    expect(L.surfaceWater_mm[centre]).toBeGreaterThan(10);
    expect(L.floodDays[centre]).toBe(1);
    expect(L.film[centre]).toBe(1);
  });

  it('soil moisture and the free-water film are different variables', () => {
    const s = empty();
    const L = s.world.layers;
    const c = 5 * s.world.width + 5;
    L.water[c] = WATER.none; L.waterTable_m[c] = 3; L.soilWater_mm[c] = 0.9 * L.whc_mm[c];
    // A dry day with no dew leaves moist soil but no film on dry (non-saturated) ground.
    L.soilWater_mm[c] = 0.5 * L.whc_mm[c];
    updateHydrology(s.world, dryDay({ dew: false }), s.params);
    expect(L.soilWater_mm[c]).toBeGreaterThan(0);
    expect(L.film[c]).toBe(0);
  });

  it('dense canopy intercepts rain', () => {
    const s = empty();
    plane(s, 0, 0.0001);
    const L = s.world.layers;
    const a = 5 * s.world.width + 5, b = 5 * s.world.width + 15;
    for (const c of [a, b]) { L.water[c] = WATER.none; L.waterTable_m[c] = 3; L.soilWater_mm[c] = 0; L.infiltration_mm_d[c] = 200; }
    L.canopyOpenness[a] = 1; L.canopyOpenness[b] = 0;
    updateHydrology(s.world, dryDay({ wet: true, precip_mm: 3, par_mol: 0 }), s.params);
    expect(L.soilWater_mm[b]).toBeLessThan(L.soilWater_mm[a]);
  });
});

describe('soils and geology', () => {
  function soilWorld(pm: string): SimState {
    const s = empty('soil');
    const L = s.world.layers;
    for (let c = 0; c < L.elevation_m.length; c++) {
      L.parentMaterial[c] = PM_INDEX[pm]; L.pH[c] = 6.5; L.calcium[c] = 0.6; L.magnesium[c] = 0.4; L.potassium[c] = 0.4;
      L.water[c] = WATER.none; L.substrate[c] = SUBSTRATE.soil; L.floodDays[c] = 0; L.waterTable_m[c] = 3;
    }
    return s;
  }
  const leach = (s: SimState, steps: number) => {
    for (let i = 0; i < steps; i++) {
      s.world.layers.percolation_mm.fill(300);
      soilProcesses(s.world, s.params, 10);
    }
  };

  it('heavy leaching acidifies granite soils while limestone stays buffered', () => {
    const g = soilWorld('granite'), l = soilWorld('limestone');
    leach(g, 60); leach(l, 60);
    const c = 5 * g.world.width + 5;
    expect(g.world.layers.pH[c]).toBeLessThan(5.6);
    expect(l.world.layers.pH[c]).toBeGreaterThan(7);
    expect(g.world.layers.calcium[c]).toBeLessThan(l.world.layers.calcium[c]);
  });

  it('erosion moves soil from a bare steep slope to the cell downslope', () => {
    const s = soilWorld('shale');
    plane(s, 0, -1.5);
    const L = s.world.layers;
    const W = s.world.width;
    const c = 8 * W + 10, below = L.flowTo[c];
    L.leafArea_m2.fill(0); L.litter_gC_m2.fill(0);
    const d0 = L.soilDepth_cm[c];
    // Only this cell has runoff, so its receiver gains what it loses.
    L.percolation_mm.fill(0); L.runoff_mm.fill(0); L.runoff_mm[c] = 500;
    const b0 = L.soilDepth_cm[below];
    soilProcesses(s.world, s.params, 10);
    expect(L.soilDepth_cm[c]).toBeLessThan(d0);
    expect(L.soilDepth_cm[below]).toBeGreaterThan(b0);
  });

  it('decomposing litter builds soil organic matter and releases nitrogen', () => {
    const s = soilWorld('shale');
    const L = s.world.layers;
    const c = 5 * s.world.width + 5;
    L.litter_gC_m2[c] = 2000; L.organicMatter_pct[c] = 1; L.nitrogen[c] = 0.2;
    L.soilWater_mm[c] = 0.6 * L.whc_mm[c];
    L.percolation_mm.fill(0); L.runoff_mm.fill(0);
    soilProcesses(s.world, s.params, 15);
    expect(L.litter_gC_m2[c]).toBeLessThan(2000);
    expect(L.organicMatter_pct[c]).toBeGreaterThan(1);
    expect(L.nitrogen[c]).toBeGreaterThan(0.2);
  });

  it('texture and depth set water-holding capacity; low Ca:Mg (serpentine) lowers fertility', () => {
    const s = soilWorld('shale');
    const L = s.world.layers;
    const a = 3, b = 4;
    L.sand_pct[a] = 85; L.clay_pct[a] = 5; L.sand_pct[b] = 30; L.clay_pct[b] = 25;
    L.soilDepth_cm[a] = L.soilDepth_cm[b] = 80; L.organicMatter_pct[a] = L.organicMatter_pct[b] = 3;
    L.calcium[a] = L.calcium[b] = 0.5; L.magnesium[a] = L.magnesium[b] = 0.3;
    deriveSoil(s.world, [a, b]);
    expect(L.whc_mm[b]).toBeGreaterThan(L.whc_mm[a]);
    const f0 = L.fertility[b];
    L.calcium[b] = 0.1; L.magnesium[b] = 0.9;
    deriveSoil(s.world, [b]);
    expect(L.fertility[b]).toBeLessThan(f0);
  });
});

describe('weather and climate', () => {
  function year(c: ReturnType<typeof defaultParams>['climate'], seed: string, yearIndex = 0) {
    const rng = new Rng(initStream(seed, 'weather')), ev = new Rng(initStream(seed, 'climate'));
    let w = initialWeather(45);
    const days: Weather[] = [];
    for (let d = 0; d < 365 * 5; d++) { w = drawWeather(w, c, 45, d % 365, rng, ev, yearIndex + d / 365); days.push(w); }
    return days;
  }
  const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

  it('observed weather averages match the climate normals', () => {
    const c = defaultParams().climate;
    const days = year(c, 'w1');
    const normals = climateNormals(c, 45);
    expect(mean(days.map((d) => d.tmean_C))).toBeCloseTo(mean(normals.map((m) => m.meanTemp_C)), 0);
    const obsWet = days.filter((d) => d.wet).length / 5;
    const expWet = normals.reduce((a, m) => a + m.wetDays, 0);
    expect(Math.abs(obsWet - expWet) / expWet).toBeLessThan(0.15);
  });

  it('a warming trend raises the mean temperature in later years (climate), weather stays stochastic', () => {
    const c = { ...defaultParams().climate, tempTrend_C_per_decade: 2 };
    const early = year(c, 'w2', 0), late = year(c, 'w2', 50);
    expect(mean(late.map((d) => d.tmean_C)) - mean(early.map((d) => d.tmean_C))).toBeCloseTo(10, 0);
    expect(new Set(early.slice(0, 30).map((d) => d.tmean_C)).size).toBeGreaterThan(20);
  });

  it('negative rainfall seasonality gives dry summers and wet winters', () => {
    const c = { ...defaultParams().climate, precipSeasonality: -0.7 };
    const days = year(c, 'w3');
    const summer = days.filter((_, i) => { const d = i % 365; return d > 45 && d < 137; });
    const winter = days.filter((_, i) => { const d = i % 365; return d > 228 && d < 320; });
    expect(summer.filter((d) => d.wet).length).toBeLessThan(0.6 * winter.filter((d) => d.wet).length);
  });

  it('drought spells and heat waves occur at about the configured frequency', () => {
    const c = { ...defaultParams().climate, droughtsPerYear: 2, heatWavesPerYear: 2 };
    const days = year(c, 'w4');
    const droughtDays = days.filter((d) => d.droughtDaysLeft > 0).length / 5;
    expect(droughtDays).toBeGreaterThan(10);
    expect(days.some((d) => d.heatDaysLeft > 0)).toBe(true);
  });

  it('the simulation keeps a per-year climate record', () => {
    const s = empty('clim');
    runTicks(s, 400);
    expect(s.climateLog.length).toBe(2);
    expect(s.climateLog[0].days).toBe(365);
    expect(s.climateLog[0].precip_mm).toBeGreaterThan(0);
  });
});

describe('niches and trade-offs', () => {
  it('pH far from the optimum lowers performance; a broad pH niche costs at the optimum', () => {
    const tp = { pHOpt: 6, pHBreadth: 1.5 };
    expect(pHFactor(tp, {}, 6)).toBeCloseTo(1, 5);
    expect(pHFactor(tp, {}, 4)).toBeLessThan(0.5);
    const generalist = { pHBreadth: 2 };
    expect(pHFactor(tp, generalist, 6)).toBeLessThan(pHFactor(tp, {}, 6));
    expect(pHFactor(tp, generalist, 3.8)).toBeGreaterThan(pHFactor(tp, {}, 3.8));
  });

  it('the water fern tolerates waterlogging far better than the conifer', () => {
    expect(floodFactor({ ...NICHES.waterFern }, {}, 1)).toBeGreaterThan(0.95);
    expect(floodFactor({ ...NICHES.conifer }, {}, 1)).toBeLessThan(0.4);
    expect(floodFactor({ ...NICHES.conifer }, { floodTolerance: 2 }, 1)).toBeGreaterThan(floodFactor({ ...NICHES.conifer }, {}, 1));
  });

  it('grazing removes less biomass from well-defended plants', () => {
    const s = world('graze', [{ templateId: 'perennialHerb', count: 40, region: { x0: 0, y0: 0, x1: 27, y1: 17 } }], (p) => { p.fireIgnitionsPerYear = 0; });
    s.world.layers.grazing.fill(1);
    const herbs = s.individuals.filter((i) => i.alive && i.templateId === 'perennialHerb' && i.size.biomass_gC > 0.1);
    const half = Math.floor(herbs.length / 2);
    herbs.forEach((h, k) => { h.traits.defense = k < half ? 3 : 0; h.size.biomass_gC = 1; });
    const before = herbs.map((h) => h.size.biomass_gC);
    for (let d = 0; d < 5; d++) disturbancePhase(createContext(s));
    const lossDef = mean(herbs.slice(0, half).map((h, k) => before[k] - h.size.biomass_gC));
    const lossUndef = mean(herbs.slice(half).map((h, k) => before[half + k] - h.size.biomass_gC));
    expect(lossDef).toBeLessThan(lossUndef);
  });
});

function mean(xs: number[]): number { return xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length); }

describe('disturbance', () => {
  it('fire kills small plants, opens the canopy, adds ash nutrients, and recruitment follows', () => {
    const s = world('fire', [
      { templateId: 'annualHerb', count: 60, region: { x0: 0, y0: 0, x1: 27, y1: 17 } },
      { templateId: 'moss', count: 30, region: { x0: 0, y0: 0, x1: 27, y1: 17 } },
    ], (p) => { p.fireIgnitionsPerYear = 0; });
    runTicks(s, 120);
    const L = s.world.layers;
    const cells = Array.from({ length: L.elevation_m.length }, (_, c) => c).filter((c) => L.water[c] === WATER.none && L.barrier[c] === 0);
    for (const c of cells) { L.soilWater_mm[c] = 0.05 * L.whc_mm[c]; L.litter_gC_m2[c] = 400; L.canopyOpenness[c] = 0.5; }
    const alive0 = s.individuals.filter((i) => i.alive && i.stage !== 'seed').length;
    const p0 = mean(cells.map((c) => L.phosphorus[c]));
    const ctx = createContext(s);
    applyDisturbance(ctx, cells.slice(0, 40), 'fire');
    const burned = cells.filter((c) => L.lastFire[c] === s.tick);
    expect(burned.length).toBeGreaterThan(20);
    expect(mean(burned.map((c) => L.canopyOpenness[c]))).toBeGreaterThan(0.85);
    expect(mean(cells.map((c) => L.phosphorus[c]))).toBeGreaterThan(p0);
    s.individuals = s.individuals.filter((i) => i.alive);
    expect(s.individuals.filter((i) => i.alive && i.stage !== 'seed').length).toBeLessThan(alive0);
    // Seeds in the soil survive more often; the burned area is recolonized within a year.
    runTicks(s, 365);
    const recolonized = burned.filter((c) => s.individuals.some((i) => i.alive && i.cell === c && i.bornTick > s.tick - 365));
    expect(recolonized.length).toBeGreaterThan(0);
  });

  it('erosion strips soil and nutrients from the edited cells only', () => {
    const s = empty('erode');
    const L = s.world.layers;
    const c = 40, other = 200;
    L.soilDepth_cm[c] = 60; L.soilDepth_cm[other] = 60;
    applyDisturbance(createContext(s), [c], 'erode');
    expect(L.soilDepth_cm[c]).toBeLessThan(20);
    expect(L.soilDepth_cm[other]).toBe(60);
  });
});

describe('editing and reproducibility', () => {
  const edits = (s: SimState) => {
    queueCommand(s, { type: 'editCells', cells: [10, 11, 12, 40], layer: 'pH', mode: 'set', value: 4.5 });
    queueCommand(s, { type: 'setWater', cells: [100, 101], water: WATER.pond });
    queueCommand(s, { type: 'setBarrier', cells: [150, 151, 152], value: 1 });
    queueCommand(s, { type: 'editCells', cells: [300], layer: 'elevation_m', mode: 'add', value: 5 });
    queueCommand(s, { type: 'setParam', path: 'climate.meanTemp_C', value: 12 });
  };
  const founders = [{ templateId: 'moss' as const, count: 20, region: { x0: 0, y0: 0, x1: 27, y1: 17 } }, { templateId: 'annualHerb' as const, count: 20, region: { x0: 0, y0: 0, x1: 27, y1: 17 } }];

  it('edits applied immediately while paused equal edits applied at the next tick', () => {
    const a = world('edit', founders), b = world('edit', founders);
    runTicks(a, 20); runTicks(b, 20);
    edits(a); applyPendingCommands(a);
    expect(a.world.layers.pH[10]).toBe(4.5);
    expect(a.world.layers.water[100]).toBe(WATER.pond);
    expect(a.params.climate.meanTemp_C).toBe(12);
    edits(b);
    step(a); step(b);
    runTicks(a, 40); runTicks(b, 40);
    expect(stateHash(a)).toBe(stateHash(b));
  });

  it('a run replays exactly from its seed and command log', () => {
    const a = world('replay', founders);
    runTicks(a, 15); edits(a); applyPendingCommands(a); runTicks(a, 30);
    const b = world('replay', founders);
    const log = [...a.commandLog];
    while (b.tick < a.tick) {
      for (const cmd of log.filter((c) => c.tick === b.tick + 1)) { const { tick: _t, ...rest } = cmd; queueCommand(b, rest as Parameters<typeof queueCommand>[1]); }
      step(b);
    }
    expect(stateHash(b)).toBe(stateHash(a));
  });

  it('parameter edits are clamped to plausible ranges', () => {
    const s = empty('clamp');
    queueCommand(s, { type: 'setParam', path: 'climate.meanTemp_C', value: 1410 });
    applyPendingCommands(s);
    expect(s.params.climate.meanTemp_C).toBe(40);
  });

  it('a barrier line stops establishment on it and seed dispersal across it', () => {
    const s = world('barrier', [{ templateId: 'annualHerb', count: 60, region: { x0: 0, y0: 0, x1: 10, y1: 17 } }], (p) => { p.fireIgnitionsPerYear = 0; });
    const W = s.world.width, H = s.world.height;
    const wall: number[] = [];
    for (let y = 0; y < H; y++) for (const x of [13, 14]) wall.push(y * W + x);
    queueCommand(s, { type: 'setBarrier', cells: wall, value: 1 });
    applyPendingCommands(s);
    runTicks(s, 365 * 2);
    const east = s.individuals.filter((i) => i.alive && i.cell % W > 14);
    const onWall = s.individuals.filter((i) => i.alive && s.world.layers.barrier[i.cell] === 1 && i.stage !== 'seed');
    expect(onWall.length).toBe(0);
    expect(east.length).toBe(0);
    expect(s.individuals.filter((i) => i.alive && i.cell % W < 13).length).toBeGreaterThan(0);
  });
});

describe('presets', () => {
  it('every preset builds a world with founders and runs a month', () => {
    for (const p of PRESETS) {
      const s = createSimulation({ seed: `preset-${p.id}`, scenario: p.scenario, params: presetParams(p) });
      expect(s.individuals.length, p.id).toBeGreaterThan(0);
      runTicks(s, 30);
      expect(s.individuals.filter((i) => i.alive).length, p.id).toBeGreaterThan(0);
    }
  }, 120_000);

  it('presets differ in the conditions they create', () => {
    const get = (id: string) => { const p = PRESETS.find((x) => x.id === id)!; return createSimulation({ seed: 'cmp', scenario: p.scenario, params: presetParams(p) }); };
    const serp = get('serpentine'), coast = get('coastal'), temp = get('temperate');
    expect(mean(serp.world.layers.metals)).toBeGreaterThan(mean(temp.world.layers.metals));
    expect(Math.max(...coast.world.layers.salinity_dSm)).toBeGreaterThan(Math.max(...temp.world.layers.salinity_dSm));
  }, 60_000);
});
