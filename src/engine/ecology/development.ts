/**
 * Developmental program [A]: daily signals into the gene-regulatory network, and the accessors
 * that life-cycle templates and the resource economy use to read its modules.
 *
 * Module values are 0..1; 0.5 reproduces the template's default behaviour. The templates keep the
 * clade-specific gates (a moss cannot make a seed; a seed needs soil to germinate); the network
 * sets timing and propensity inside those gates, so development is inherited and plastic.
 */
import type { Ctx } from '../core/context';
import type { DevState, Individual } from '../core/types';
import type { StageDef } from '../lifecycles/types';
import { express } from '../genetics/genome';
import { MODULE_INDEX, SIGNALS, stepNodes, moduleOutputs, referenceOutputs } from '../genetics/grn';

const clamp = (x: number, lo: number, hi: number) => (x < lo ? lo : x > hi ? hi : x);

/** Initial developmental state of a new individual: its genotypic (reference) values. */
export function initialDev(ind: Pick<Individual, 'genome' | 'phase'>): DevState {
  const e = express(ind.genome, ind.phase);
  const r = referenceOutputs(e.reg, e.base);
  return { act: r.act.slice(), out: r.out.slice(), ref: r.out.slice() };
}

export interface SignalInputs {
  moisture: number;
  hydrated: boolean;
  lightRel: number;
  nutrientStatus: number;
}

/** Normalized signals (about -1..1, 0 = reference environment), in SIGNALS order. */
export function signalsFor(ctx: Ctx, ind: Individual, sd: StageDef, inp: SignalInputs): number[] {
  const w = ctx.state.weather;
  const ph = sd.physiology;
  const b = ind.size.biomass_gC;
  // Order must match SIGNALS: dayLength, temperature, water, light, carbon, size, age, chill, nutrients.
  const s = sig;
  s[0] = clamp((w.dayLength_h - 12) / 4, -1.5, 1.5);
  s[1] = clamp((w.tmean_C + ctx.state.world.layers.tempOffset_C[ind.cell] - 10) / 10, -2, 2);
  s[2] = sd.poikilohydric ? (inp.hydrated ? 0.6 : -0.6) : clamp((inp.moisture - 0.5) * 2, -1, 1);
  s[3] = clamp((inp.lightRel - 0.5) * 2, -1, 1);
  s[4] = b > 0 ? clamp((ind.resources.carbon_gC + ind.resources.storage_gC) / b * 5 - 0.5, -1, 1) : 0;
  s[5] = ph.maxBiomass_gC > 0 ? clamp(b / ph.maxBiomass_gC * 2 - 1, -1, 1) : 0;
  s[6] = Math.min((ctx.state.tick - ind.stageEnteredTick) / 365, 2) - 1;
  s[7] = Math.min(ind.reproduction.chillDays / 30, 2) - 1;
  s[8] = clamp((inp.nutrientStatus - 0.5) * 2, -1, 1);
  return s;
}
const sig = new Array(SIGNALS.length).fill(0);
if (SIGNALS.join() !== 'dayLength,temperature,water,light,carbon,size,age,chill,nutrients') throw new Error('signal order changed');

/** One daily step of the regulatory network for an individual. */
export function stepDevelopment(ind: Individual, signals: number[]): void {
  const e = express(ind.genome, ind.phase);
  stepNodes(e.reg, ind.dev.act, signals);
  moduleOutputs(e.reg, ind.dev.act, e.base, ind.dev.out);
}

/** Realized module value (0..1). */
export function mod(ind: Individual, name: string): number {
  return ind.dev.out[MODULE_INDEX[name]];
}

/** Genotypic module value (0..1). */
export function modRef(ind: Individual, name: string): number {
  return ind.dev.ref[MODULE_INDEX[name]];
}

/** Default structural composition: roots 0.3 (rhizoids 0.08), leaves 0.35, stem the rest. */
export const DEFAULT_ROOT = 0.3;
export const DEFAULT_RHIZOID = 0.08;
export const DEFAULT_LEAF = 0.35;

/** Whether a stage has true roots (vascular, free-living sporophyte) or only rhizoids/surface uptake. */
export function hasRoots(ind: Individual, sd: StageDef): boolean {
  return ind.phase === 'sporophyte' && sd.lifestyle === 'freeLiving';
}

/** Allocation of new structural growth: [root (or rhizoid), leaf, stem] fractions summing to 1. */
export function allocation(ind: Individual, sd: StageDef): [number, number, number] {
  const root = hasRoots(ind, sd) ? clamp(0.6 * mod(ind, 'rootAllocation'), 0.05, 0.6) : clamp(0.16 * mod(ind, 'rootAllocation'), 0.01, 0.15);
  const leafShare = clamp(mod(ind, 'leafAllocation'), 0.15, 0.85);
  const leaf = (1 - root) * leafShare;
  return [root, leaf, 1 - root - leaf];
}

/** Default composition for a new individual of a stage. */
export function defaultComposition(ind: Individual, sd: StageDef): { rootFraction: number; leafFraction: number } {
  const [r, l] = allocation(ind, sd);
  return { rootFraction: (Math.round(r * 1e4) / 1e4 || 0), leafFraction: (Math.round(l * 1e4) / 1e4 || 0) };
}
