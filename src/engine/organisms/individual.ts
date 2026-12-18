/**
 * Creation and life-event bookkeeping for individuals. Every stage change goes through setStage,
 * which checks the template's declared transitions; every death goes through kill.
 */
import type { Ctx } from '../core/context';
import type { Genome, Individual, OriginEvent, TemplateId } from '../core/types';
import { count } from '../core/events';
import { expressTraits, ploidyOf } from '../genetics/genome';
import { ledgerNow, mapArea, CN_PLANT, CP_PLANT } from '../ecology/ledger';
import { initialDev, defaultComposition, hasRoots, DEFAULT_LEAF, DEFAULT_RHIZOID } from '../ecology/development';
import type { StageDef, TransitionAction } from '../lifecycles/types';
import { noteBirth, noteDeath, noteRecruit } from '../ecology/lifeHistory';

const HISTORY_LIMIT = 24;

const stageCache = new WeakMap<object, Map<string, StageDef>>();

export function stageDef(ctx: Ctx, ind: Individual, stage = ind.stage): StageDef {
  const tpl = ctx.templates[ind.templateId];
  let m = stageCache.get(tpl);
  if (!m) { m = new Map(tpl.stages.map((s) => [s.id, s])); stageCache.set(tpl, m); }
  const def = m.get(stage);
  if (!def) throw new Error(`template ${ind.templateId} has no stage ${stage}`);
  return def;
}

export function pushHistory(ind: Individual, tick: number, event: string): void {
  ind.history.push({ tick, event });
  if (ind.history.length > HISTORY_LIMIT) ind.history.splice(1, 1); // keep the origin entry
}

export interface NewIndividual {
  templateId: TemplateId;
  lineageId: number;
  genetId?: number;
  stage: string;
  genome: Genome;
  cell: number;
  motherId: number | null;
  fatherId: number | null;
  originEvent: OriginEvent;
  hostId?: number | null;
  carbon_gC: number;
  biomass_gC: number;
  generationIndex: number;
  lineageZygoteTick: number | null;
  sex?: Individual['reproduction']['sex'];
  pos?: [number, number];
  /** The declared transition that produces this individual ('founder' skips the check). */
  via: TransitionAction | 'founder';
}

/**
 * Creates an individual and buffers it as a birth for the end of the phase. Checks that the
 * genome's ploidy matches the stage's declared ploidy rule (gametophytes carry P/2 sets).
 */
export function createIndividual(ctx: Ctx, n: NewIndividual): Individual {
  const tpl = ctx.templates[n.templateId];
  const sd = tpl.stages.find((s) => s.id === n.stage);
  if (!sd) throw new Error(`template ${n.templateId} has no stage ${n.stage}`);
  const P = ploidyOf(n.genome);
  // Ploidy rule relative to the lineage's sporophyte ploidy (2 in diploid lineages, 4 in tetraploids).
  const lineageP = ctx.state.lineages.find((l) => l.id === n.lineageId)?.sporophytePloidy ?? 2;
  const expected = sd.ploidy === 'P' ? lineageP : lineageP / 2;
  if (P !== expected) throw new Error(`${n.templateId}/${n.stage} must have ploidy ${expected}, got ${P}`);
  if (n.via !== 'founder' && !tpl.transitions.some((t) => t.to === n.stage && t.action === n.via)) {
    throw new Error(`undeclared creation ${n.templateId}: ${n.via} -> ${n.stage}`);
  }
  const state = ctx.state;
  const id = state.nextId++;
  const rng = ctx.rng('development');
  const ind: Individual = {
    id,
    alive: true,
    templateId: n.templateId,
    lineageId: n.lineageId,
    genetId: n.genetId ?? id,
    phase: sd.phase,
    stage: n.stage,
    ploidy: P,
    motherId: n.motherId,
    fatherId: n.fatherId,
    originEvent: n.originEvent,
    bornTick: state.tick,
    stageEnteredTick: state.tick,
    cell: n.cell,
    pos: n.pos ?? [round3(rng.range(0.05, 0.95) * state.world.cellSize_m), round3(rng.range(0.05, 0.95) * state.world.cellSize_m)],
    hostId: n.hostId ?? null,
    genome: n.genome,
    traits: expressTraits(n.genome, sd.phase),
    dev: initialDev({ genome: n.genome, phase: sd.phase }),
    resources: { carbon_gC: n.carbon_gC, storage_gC: 0, nutrientStatus: 1 },
    size: { biomass_gC: n.biomass_gC, height_m: 0, leafArea_m2: 0, rootFraction: 0, leafFraction: 0 },
    health: { stress: 0, dormant: false, dryDays: 0 },
    reproduction: {
      sex: n.sex ?? 'none',
      gametangiaMature: false,
      organsInitiated: false,
      lastReleaseTick: -1,
      attachedCount: 0,
      ovules: [],
      chillDays: 0,
      reproductiveEvents: 0,
      seasonsReproduced: 0,
      lastReproYear: -1,
      firstReproTick: -1,
      sexualEvents: 0,
      clonalOffspring: 0,
      deferFlowering: false,
      vernalDays: 0, establishedTick: -1,
    },
    generationIndex: n.generationIndex,
    lineageZygoteTick: n.lineageZygoteTick,
    activeDays: 0,
    dispersing: null,
    history: [{ tick: state.tick, event: `origin: ${n.originEvent} -> ${sd.label}` }],
  };
  Object.assign(ind.size, defaultComposition(ind, sd));
  updateSize(ctx, ind);
  if (ind.hostId !== null) {
    const host = ctx.byId.get(ind.hostId) ?? ctx.births.find((b) => b.id === ind.hostId);
    if (host) host.reproduction.attachedCount++;
  }
  ctx.births.push(ind);
  ctx.byId.set(id, ind);
  if (sd.slot !== 'none') {
    const cc = ctx.counts.get(n.cell) ?? { small: 0, large: 0, seed: 0 };
    cc[sd.slot]++;
    ctx.counts.set(n.cell, cc);
  }
  count(state, `born:${n.templateId}:${n.stage}`);
  if (n.via !== 'founder') noteBirth(ctx, ind, sd.lifestyle === 'freeLiving');
  return ind;
}

function round3(x: number): number {
  return (Math.round(x * 1000) / 1000 || 0);
}

/**
 * Height and photosynthetic area from biomass, by stage allometry [A], modified by the biomass
 * composition (leaf and stem fractions relative to the default) and by the morphology traits
 * photosyntheticSurface (area per gram) and branching.
 */
export function updateSize(ctx: Ctx, ind: Individual): void {
  const sd = stageDef(ctx, ind);
  const p = sd.physiology;
  const b = Math.max(0, ind.size.biomass_gC);
  const scale = p.maxBiomass_gC > 0 ? p.maxBiomass_gC / 3 : 1;
  const leafDefault = hasRoots(ind, sd) ? DEFAULT_LEAF : (1 - DEFAULT_RHIZOID) / 2;
  const stemDefault = hasRoots(ind, sd) ? DEFAULT_LEAF : (1 - DEFAULT_RHIZOID) / 2;
  const stem = Math.max(0, 1 - ind.size.rootFraction - ind.size.leafFraction);
  const heightF = Math.sqrt(Math.min(1.6, Math.max(0.4, stem / stemDefault)));
  const leafF = Math.min(2, Math.max(0.3, ind.size.leafFraction / leafDefault));
  const t = ind.traits;
  const slaF = Math.exp(0.12 * (t.photosyntheticSurface ?? 0) + 0.05 * (t.branching ?? 0));
  ind.size.height_m = (Math.round(p.hMax_m * heightF * (1 - Math.exp(-b / scale)) * 1e4) / 1e4 || 0);
  ind.size.leafArea_m2 = (Math.round(b * p.sla_m2_gC * leafF * slaF * 1e6) / 1e6 || 0);
}

/**
 * Moves an individual to a new stage. Throws if the template does not declare the transition, so
 * undeclared shortcuts through a life cycle fail loudly in tests.
 */
export function setStage(ctx: Ctx, ind: Individual, to: string, action: TransitionAction): void {
  const tpl = ctx.templates[ind.templateId];
  const ok = tpl.transitions.some((t) => t.from === ind.stage && t.to === to && t.action === action);
  if (!ok) throw new Error(`undeclared transition ${ind.templateId}: ${ind.stage} -> ${to} (${action})`);
  const from = stageDef(ctx, ind);
  const sd = stageDef(ctx, ind, to);
  if (sd.phase !== from.phase) throw new Error(`stage change cannot switch phase (${ind.stage} -> ${to}); phase changes need meiosis or syngamy`);
  if (from.slot !== sd.slot) {
    const cc = ctx.counts.get(ind.cell) ?? { small: 0, large: 0, seed: 0 };
    if (from.slot !== 'none') cc[from.slot]--;
    if (sd.slot !== 'none') cc[sd.slot]++;
    ctx.counts.set(ind.cell, cc);
  }
  ind.stage = to;
  ind.stageEnteredTick = ctx.state.tick;
  ind.activeDays = 0;
  pushHistory(ind, ctx.state.tick, `${action}: ${from.label} -> ${sd.label}`);
  count(ctx.state, `stage:${ind.templateId}:${to}`);
  if (action === 'germinate') noteRecruit(ctx, ind);
  // A change of lifestyle (seed -> seedling, attached -> free-living) starts a new body plan.
  if (from.lifestyle !== sd.lifestyle) Object.assign(ind.size, defaultComposition(ind, sd));
  updateSize(ctx, ind);
}

export function kill(ctx: Ctx, ind: Individual, cause: string): void {
  if (!ind.alive) return;
  ind.alive = false;
  ctx.deaths++;
  const slot = stageDef(ctx, ind).slot;
  const cc = ctx.counts.get(ind.cell);
  if (cc && slot !== 'none') cc[slot] = Math.max(0, cc[slot] - 1);
  pushHistory(ind, ctx.state.tick, `died: ${cause}`);
  // Dead tissue becomes litter (fuel and future soil organic matter).
  const world = ctx.state.world;
  // Stage 5: labile and stored carbon die with the tissue and enter the litter too.
  const deadC = ind.size.biomass_gC + Math.max(0, ind.resources.carbon_gC) + Math.max(0, ind.resources.storage_gC);
  if (deadC > 0) {
    world.layers.litter_gC_m2[ind.cell] = (Math.round((world.layers.litter_gC_m2[ind.cell] + deadC / (world.cellSize_m ** 2)) * 1e4) / 1e4 || 0);
    const y = ledgerNow(ctx.state);
    y.carbon.litterfall += deadC / mapArea(ctx.state);
    y.nitrogen.returned += deadC / CN_PLANT / mapArea(ctx.state);
    y.phosphorus.returned += deadC / CP_PLANT / mapArea(ctx.state);
  }
  count(ctx.state, `death:${ind.templateId}:${cause}`);
  const sdDead = stageDef(ctx, ind);
  noteDeath(ctx, ind, sdDead.lifestyle === 'freeLiving', sdDead.lifestyle === 'freeLiving' && sdDead.phase === tplDominant(ctx, ind));
  if (ind.hostId !== null) {
    const host = ctx.byId.get(ind.hostId);
    if (host) host.reproduction.attachedCount = Math.max(0, host.reproduction.attachedCount - 1);
  }
}

export function ageDays(ctx: Ctx, ind: Individual): number {
  return ctx.state.tick - ind.bornTick;
}

export function daysInStage(ctx: Ctx, ind: Individual): number {
  return ctx.state.tick - ind.stageEnteredTick;
}

export function freeSlots(ctx: Ctx, cell: number, slot: 'small' | 'large' | 'seed'): number {
  const p = ctx.state.params;
  const cap = slot === 'small' ? p.maxGametophytesPerCell : slot === 'large' ? p.maxSporophytesPerCell : p.maxSeedsPerCell;
  const L = ctx.state.world.layers;
  // Barriers and open water (ponds, stream channels) offer no establishment sites.
  if (L.barrier[cell] === 1 || L.water[cell] === 1 || L.water[cell] === 2) return 0;
  const used = ctx.counts.get(cell)?.[slot] ?? 0;
  const total = ctx.state.individuals.length + ctx.births.length;
  if (total >= p.maxIndividuals) return 0;
  return Math.max(0, cap - used);
}

function tplDominant(ctx: Ctx, ind: Individual): string {
  return ctx.templates[ind.templateId].dominantPhase;
}
