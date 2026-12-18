/**
 * Simulation construction and the deterministic update pipeline.
 *
 * One tick = one day. Phases run in the fixed order of PIPELINE (design spec section 8). Each
 * phase gets a fresh context built from the state at the phase start; births are appended and
 * deaths swept at the end of each phase. Individuals are visited in id order; where a contest
 * needs an order (several females in one cell) it is shuffled from the 'order' stream. Every
 * random draw comes from a named stream stored in the state, so the same seed, version and settings
 * reproduce the same run, including after a save and load.
 */
import { STREAM_NAMES, initStream, Rng } from './rng';
import { calendarView, nextSeasonStartTick, nextYearStartTick, isYearStart, isSeasonStart, formatDate } from './clock';
import type { Ctx } from './context';
import { makeRngAccessor } from './context';
import type { Command, CommandInput, Individual, SimState } from './types';
import { SIM_VERSION, SCHEMA_VERSION, defaultParams, defaultScenario, type ScenarioSettings, type SimParams } from './params';
import { logEvent, count } from './events';
import { createWorld, cellIndex } from '../environment/world';
import { drawWeather, initialWeather, normalTemp_C } from '../environment/weather';
import { updateHydrology, updatePollinators, updateNutrients } from '../environment/hydrology';
import { recordClimate } from '../environment/climate';
import { soilProcesses } from '../environment/geology';
import { applyEditCommand } from '../environment/editing';
import { disturbancePhase } from '../ecology/disturbance';
import { placementSuitability } from '../ecology/niche';
import { physiologyPhase, lightPhase } from '../ecology/physiology';
import { mortalityPhase, killOrphans } from '../ecology/mortality';
import { waterFilmFertilizationPhase } from '../reproduction/waterFilmFertilization';
import { dispersalPhase } from '../reproduction/dispersal';
import { recruitmentPhase } from '../reproduction/recruitment';
import { censusPhase } from '../ecology/census';
import { ledgerNow, ledgerDay, measurePools } from '../ecology/ledger';
import { updateMycorrhiza } from '../ecology/interactions';
import { animalPhase, seedAnimals } from '../ecology/animals';
import { applyTraitShift, describeShift } from '../ecology/sandbox';
import { createLineage, checkExtinctions } from '../speciation/lineages';
import { TEMPLATES, TEMPLATE_ORDER } from '../lifecycles/registry';
import { stageDef } from '../organisms/individual';

export interface PhaseDef {
  id: string;
  label: string;
  /** Design-spec phase it implements, for the architecture docs and the in-app pipeline panel. */
  spec: string;
  run(ctx: Ctx): void;
}

function forEachAlive(ctx: Ctx, fn: (ind: Individual) => void): void {
  for (const ind of ctx.state.individuals) if (ind.alive) fn(ind);
}

export const PIPELINE: PhaseDef[] = [
  { id: 'commands', label: 'Apply queued user commands', spec: '1 Commands', run: applyCommands },
  { id: 'calendar', label: 'Advance calendar', spec: '2 Calendar', run: (ctx) => {
    if (isYearStart(ctx.state.tick) && ctx.state.tick > 0) logEvent(ctx.state, { type: 'calendar', level: 'info', message: `Year ${ctx.cal.year + 1} begins` });
    else if (isSeasonStart(ctx.state.tick) && ctx.state.tick > 0) logEvent(ctx.state, { type: 'calendar', level: 'info', message: `${ctx.cal.seasonName} begins` });
  } },
  { id: 'weather', label: 'Draw daily weather', spec: '3 Weather', run: (ctx) => {
    const s = ctx.state;
    s.weather = drawWeather(s.weather, s.params.climate, s.world.latitude_deg, ctx.cal.dayOfYear, ctx.rng('weather'), ctx.rng('climate'), (s.tick - 1) / 365);
    recordClimate(s);
  } },
  { id: 'hydrology', label: 'Water balance: interception, infiltration, runoff routing, groundwater, ponds, flooding; water film', spec: '5 Hydrology', run: (ctx) => {
    const s = ctx.state;
    const fx = updateHydrology(s.world, s.weather, s.params);
    const y = ledgerNow(s).water;
    const n = s.world.width * s.world.height;
    y.precip += fx.precip / n; y.interception += fx.interception / n; y.evapotranspiration += fx.evapotranspiration / n;
    y.runoffOut += fx.runoffOut / n; y.percolation += fx.percolation / n; y.seepage += fx.seepage / n;
  } },
  { id: 'light', label: 'Leaf area, side shading and light per cell', spec: '6 Light', run: lightPhase },
  { id: 'fields', label: 'Biotic fields (pollinators, mycorrhizal inoculum), nutrient resupply, soil processes and nutrient cycling', spec: '7 Signals and biotic fields', run: (ctx) => {
    const s = ctx.state;
    updatePollinators(s.world, s.weather);
    updateMycorrhiza(ctx);
    updateNutrients(s.world, s.params.nutrientResupply_d);
    if (s.tick % s.params.soilStep_d === 0) {
      const fx = soilProcesses(s.world, s.params, normalTemp_C(s.params.climate, ctx.cal.dayOfYear, (s.tick - 1) / 365));
      const y = ledgerNow(s);
      const n = s.world.width * s.world.height;
      y.carbon.heteroResp += fx.heteroResp_gC / n; y.carbon.overstoryLitter += fx.overstoryLitter_gC / n;
      y.nitrogen.mineralized += fx.nMineralized_g / n; y.nitrogen.leached += fx.nLeached_g / n; y.nitrogen.deposition += fx.nDeposition_g / n;
      y.phosphorus.mineralized += fx.pMineralized_g / n; y.phosphorus.weathering += fx.pWeathering_g / n; y.phosphorus.leached += fx.pLeached_g / n;
    }
  } },
  { id: 'animals', label: 'Animal agents: pollinators, grazers, frugivores (move, feed, reproduce, die)', spec: '7b Animal agents (stage 5)', run: animalPhase },
  { id: 'disturbance', label: 'Disturbance: fire, grazing, trampling; overstory recovery', spec: '4 Disturbance events', run: disturbancePhase },
  { id: 'physiology', label: 'Regulatory network, acquisition, allocation, growth', spec: '8 Development signals; 9 Acquisition; 10 Allocation and growth', run: physiologyPhase },
  { id: 'development', label: 'Stage transitions', spec: '11 Stage transitions', run: (ctx) => forEachAlive(ctx, (i) => ctx.templates[i.templateId].develop(ctx, i)) },
  { id: 'mortality', label: 'Mortality', spec: '12 Mortality', run: (ctx) => { mortalityPhase(ctx); killOrphans(ctx); } },
  { id: 'gameteTransfer', label: 'Male gamete transfer (water-film sperm; pollination)', spec: '13 Male gamete transfer', run: (ctx) => {
    waterFilmFertilizationPhase(ctx);
    forEachAlive(ctx, (i) => ctx.templates[i.templateId].pollinate?.(ctx, i));
  } },
  { id: 'fertilization', label: 'Seed-plant fertilization and seed maturation', spec: '14 Fertilization and embryo development', run: (ctx) => forEachAlive(ctx, (i) => ctx.templates[i.templateId].fertilize?.(ctx, i)) },
  { id: 'sporogenesis', label: 'Spore, pollen and organ production; clonal growth', spec: '14 (sporangia) and 15 Asexual reproduction', run: (ctx) => { forEachAlive(ctx, (i) => ctx.templates[i.templateId].reproduce(ctx, i)); killOrphans(ctx); } },
  { id: 'dispersal', label: 'Propagule dispersal', spec: '16 Dispersal', run: dispersalPhase },
  { id: 'recruitment', label: 'Propagule bank and establishment', spec: '17 Propagule bank and establishment', run: recruitmentPhase },
  { id: 'statistics', label: 'Census and lineage statistics', spec: '18 Logging; census', run: (ctx) => {
    const s = ctx.state;
    ledgerDay(ctx);
    if (s.tick % s.params.censusInterval === 0) censusPhase(ctx);
    if (isYearStart(s.tick)) checkExtinctions(s);
  } },
];

/** Builds a phase context over the current state (used by the pipeline, tools and tests). */
export function createContext(state: SimState): Ctx {
  return buildCtx(state, makeRngAccessor(state));
}

function buildCtx(state: SimState, rngFor: ReturnType<typeof makeRngAccessor>): Ctx {
  const byCell = new Map<number, Individual[]>();
  const byId = new Map<number, Individual>();
  const counts: Ctx['counts'] = new Map();
  const ctx: Ctx = {
    state, cal: calendarView(state.tick), templates: TEMPLATES, byCell, byId, counts, births: [], newCohorts: [], deaths: 0, moved: false,
    rng: rngFor, tp: (id) => state.templateParams[id],
  };
  for (const ind of state.individuals) {
    if (!ind.alive) continue;
    byId.set(ind.id, ind);
    let arr = byCell.get(ind.cell);
    if (!arr) { arr = []; byCell.set(ind.cell, arr); }
    arr.push(ind);
    const slot = stageDef(ctx, ind).slot;
    if (slot !== 'none') {
      const cc = counts.get(ind.cell) ?? { small: 0, large: 0, seed: 0 };
      cc[slot]++;
      counts.set(ind.cell, cc);
    }
  }
  return ctx;
}

function finishPhase(ctx: Ctx): void {
  const s = ctx.state;
  if (ctx.births.length) {
    s.individuals.push(...ctx.births);
    // Keep the per-tick indexes current; new ids are larger, so per-cell arrays stay in id order.
    for (const b of ctx.births) {
      let arr = ctx.byCell.get(b.cell);
      if (!arr) { arr = []; ctx.byCell.set(b.cell, arr); }
      arr.push(b);
    }
    ctx.births = [];
  }
  if (ctx.newCohorts.length) { s.cohorts.push(...ctx.newCohorts); ctx.newCohorts = []; }
  if (ctx.deaths > 0) { s.individuals = s.individuals.filter((i) => i.alive); ctx.deaths = 0; }
}
/** Advances the simulation by exactly one tick (one day). */
export function step(state: SimState): void {
  state.tick += 1;
  const rngFor = makeRngAccessor(state);
  // Indexes are built once per tick and updated as phases add births. Dead individuals stay in
  // the indexes with alive = false until the next tick, and every reader checks `alive`.
  let ctx = buildCtx(state, rngFor);
  for (const phase of PIPELINE) {
    phase.run(ctx);
    finishPhase(ctx);
    // Dispersal moves seeds between cells, so rebuild the indexes after it.
    if (ctx.moved) ctx = buildCtx(state, rngFor);
  }
}

export function runTicks(state: SimState, n: number): void {
  for (let i = 0; i < n; i++) step(state);
}

export function runUntil(state: SimState, tick: number): void {
  while (state.tick < tick) step(state);
}

export function advanceSeason(state: SimState): void { runUntil(state, nextSeasonStartTick(state.tick)); }
export function advanceYear(state: SimState): void { runUntil(state, nextYearStartTick(state.tick)); }

export function queueCommand(state: SimState, cmd: CommandInput): void {
  state.commandQueue.push({ ...cmd, tick: state.tick + 1 } as Command);
}

/**
 * Applies queued commands immediately, between ticks (used by the editor so changes show at once
 * while paused). Equivalent to the commands phase at the start of the next tick: nothing else runs
 * in between, and the log records the next tick, so a replay that applies the queue at the start
 * of that tick reaches the same state.
 */
export function applyPendingCommands(state: SimState): void {
  if (!state.commandQueue.length) return;
  state.tick += 1;
  try {
    const ctx = buildCtx(state, makeRngAccessor(state));
    applyCommands(ctx);
    finishPhase(ctx);
  } finally {
    state.tick -= 1;
  }
}

function applyCommands(ctx: Ctx): void {
  const s = ctx.state;
  if (s.commandQueue.length === 0) return;
  const cmds = s.commandQueue.splice(0, s.commandQueue.length);
  for (const cmd of cmds) {
    if (cmd.type !== 'introduce') {
      applyEditCommand(ctx, cmd);
    } else {
      const tpl = ctx.templates[cmd.templateId];
      const shift = describeShift(cmd.traitShift);
      const lineage = cmd.newLineage
        ? createLineage(s, cmd.templateId, cmd.newLineage + (shift ? ` (${shift})` : ''))
        : s.lineages.find((l) => l.templateId === cmd.templateId && l.extinctTick === null) ?? createLineage(s, cmd.templateId, `${tpl.label} lineage`);
      const first = ctx.births.length;
      for (let i = 0; i < cmd.count; i++) tpl.makeFounder(ctx, cmd.cell, lineage);
      if (shift) for (const b of ctx.births.slice(first)) applyTraitShift(ctx, b, cmd.traitShift!);
      logEvent(s, { type: 'introduction', templateId: cmd.templateId, level: 'notable', message: `Introduced ${cmd.count} ${tpl.label} founder(s) at cell ${cmd.cell}${cmd.newLineage ? ` as lineage "${lineage.name}"` : ''}${shift ? ` with edited genomes (${shift})` : ''}` });
    }
    s.commandLog.push({ ...cmd, tick: s.tick });
  }
}

export interface CreateOptions {
  seed: string;
  scenario?: ScenarioSettings;
  params?: SimParams;
  templateParams?: SimState['templateParams'];
}

export function defaultTemplateParams(): SimState['templateParams'] {
  const out = {} as SimState['templateParams'];
  for (const id of TEMPLATE_ORDER) out[id] = { ...TEMPLATES[id].defaultParams };
  return out;
}

/** Builds a new simulation at tick 0 from a seed and scenario. Deterministic. */
export function createSimulation(opts: CreateOptions): SimState {
  const scenario = structuredClone(opts.scenario ?? defaultScenario());
  const params = structuredClone(opts.params ?? defaultParams());
  const rng: SimState['rng'] = {};
  for (const name of STREAM_NAMES) rng[name] = initStream(opts.seed, name);
  const worldRng = new Rng(rng.world);
  const state: SimState = {
    schemaVersion: SCHEMA_VERSION,
    simVersion: SIM_VERSION,
    seed: opts.seed,
    scenario,
    params,
    templateParams: structuredClone(opts.templateParams ?? defaultTemplateParams()),
    tick: 0,
    nextId: 1,
    rng,
    world: createWorld(scenario, worldRng, params, { terrain: new Rng(rng.terrain), soil: new Rng(rng.soil) }),
    weather: initialWeather(scenario.latitude_deg),
    individuals: [],
    cohorts: [],
    lineages: [],
    events: [],
    counters: {},
    census: [],
    commandQueue: [],
    commandLog: [],
    climateLog: [],
    animals: [],
    ledger: [],
    occupancy: {},
    demoCounts: {},
    baseline: {
      seed: opts.seed,
      scenario: structuredClone(scenario),
      params: structuredClone(params),
      templateParams: structuredClone(opts.templateParams ?? defaultTemplateParams()),
    },
  };
  // Founders.
  const ctx = buildCtx(state, makeRngAccessor(state));
  const fr = ctx.rng('founders');
  for (const f of scenario.founders) {
    const tpl = TEMPLATES[f.templateId];
    const ploidy = f.ploidy ?? 2;
    const lineage = createLineage(state, f.templateId, ploidy === 2 ? `${tpl.label} lineage` : `${tpl.label} lineage (${ploidy}x)`, ploidy);
    const slot = tpl.stages.find((s) => s.id === tpl.founderStage)!.slot;
    const r = f.region ?? { x0: 0, y0: 0, x1: scenario.width - 1, y1: scenario.height - 1 };
    for (let i = 0; i < f.count; i++) {
      const maxAttempts = f.placement === 'suitable' ? 300 : 40;
      for (let attempt = 0; attempt < maxAttempts; attempt++) {
        const x = r.x0 + fr.int(r.x1 - r.x0 + 1);
        const y = r.y0 + fr.int(r.y1 - r.y0 + 1);
        const cell = cellIndex(state.world, x, y);
        const Lw = state.world.layers;
        if (Lw.barrier[cell] === 1 || Lw.water[cell] === 1 || Lw.water[cell] === 2) continue;
        // 'suitable' placement: accept a cell with probability equal to the template's niche fit.
        if (f.placement === 'suitable' && attempt < maxAttempts - 1 && !fr.chance(placementSuitability(state, f.templateId, cell))) continue;
        // Vascular founders need soil; bryophytes may start on rock or soil.
        if (tpl.clade !== 'bryophyte' && state.world.layers.substrate[cell] !== 0) continue;
        const used = ctx.counts.get(cell)?.[slot as 'small' | 'large' | 'seed'] ?? 0;
        if (slot === 'large' && used >= 1) continue; // one founder plant per cell
        tpl.makeFounder(ctx, cell, lineage);
        break;
      }
    }
    logEvent(state, { type: 'founders', templateId: f.templateId, level: 'info', message: `${f.count} ${tpl.label} founders placed` });
  }
  finishPhase(ctx);
  seedAnimals(ctx);
  { const y0 = ledgerNow(state); y0.pools = measurePools(ctx); y0.startPools = { ...y0.pools }; }
  count(state, 'runs');
  censusPhase(buildCtx(state, makeRngAccessor(state)));
  logEvent(state, { type: 'start', level: 'notable', message: `New world "${scenario.name}" (seed "${opts.seed}") at ${formatDate(0)}` });
  return state;
}

export { SIM_VERSION };
