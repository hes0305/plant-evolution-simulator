/**
 * Simplified gene-regulatory network (GRN) and developmental modules (stage 3).
 *
 * Inspired by artificial-life regulatory networks (DarwinBots-style inherited programs), but kept
 * as a fixed, interpretable structure rather than executable code [A]:
 *
 *   9 environmental and internal signals (normalized to about -1..1)
 *     -> 5 regulatory genes (nodes), each with a heritable bias, two heritable signal-input weights
 *        and one heritable cross-regulation weight from another node: a = tanh(b + w1 s1 + w2 s2 + c a_src)
 *     -> 9 developmental modules, each a sigmoid of heritable weights on 1-3 nodes, a heritable bias
 *        and the trait baseline from the structural QTLs: o = sigmoid(sum W a + bias + 0.8 x baseline)
 *
 * The node state persists between days (one synchronous update per day), so the network has
 * memory (e.g. accumulated chilling through the PHOTO node's chill input). Network size is fixed
 * (5 nodes, 9 modules, 47 regulatory loci) and costs about 60 multiply-adds per individual per day.
 *
 * Mutation changes regulatory allele values (weights and biases), including loss-of-function
 * mutations that set a link to 0; a weight that crosses 0 turns activation into suppression.
 * Because one node feeds several modules, a regulatory mutation is pleiotropic.
 *
 * Inherited versus induced: every individual stores its genotypic module values (`ref`: the network
 * run to steady state with all signals at their reference value 0) separately from its realized,
 * environment-dependent values (`out`). The difference is phenotypic plasticity.
 *
 * Node names allude to real pathways only as mnemonics (photoperiod/vernalization integrator,
 * ABA-like stress signalling, sugar/TOR-like growth signalling, the age pathway, phytochrome shade
 * signalling) [E that such pathways exist; A for this wiring].
 */
import type { RegLocusSpec } from './architecture';

export const SIGNALS = ['dayLength', 'temperature', 'water', 'light', 'carbon', 'size', 'age', 'chill', 'nutrients'] as const;
export type SignalName = (typeof SIGNALS)[number];

export interface NodeDef { name: string; description: string; inputs: [SignalName, number][]; cross: { from: string; weight: number } }

export const NODES: NodeDef[] = [
  { name: 'PHOTO', description: 'Photoperiod and vernalization integrator: long days and accumulated chilling promote reproduction.', inputs: [['dayLength', 1.2], ['chill', 0.8]], cross: { from: 'AGE', weight: 0.5 } },
  { name: 'STRESS', description: 'Water and cold stress signalling (ABA-like): dry or cold conditions raise it.', inputs: [['water', -1.2], ['temperature', -0.6]], cross: { from: 'SUGAR', weight: -0.5 } },
  { name: 'SUGAR', description: 'Carbon and nutrient status (sugar/TOR-like growth signalling).', inputs: [['carbon', 1.0], ['nutrients', 0.6]], cross: { from: 'STRESS', weight: -0.5 } },
  { name: 'AGE', description: 'Age and size pathway: rises with time in stage and with size (juvenile-to-adult competence).', inputs: [['age', 1.0], ['size', 1.0]], cross: { from: 'SUGAR', weight: 0.3 } },
  { name: 'SHADE', description: 'Shade signalling (phytochrome-like): low light at the plant raises it.', inputs: [['light', -1.2], ['size', -0.3]], cross: { from: 'PHOTO', weight: 0 } },
];

export interface ModuleDef { name: string; description: string; baseline: [string, number][]; links: [string, number][] }

/** Developmental modules read by the life-cycle templates and the resource economy. 0.5 = template default. */
export const MODULES: ModuleDef[] = [
  { name: 'germination', description: 'Daily chance to germinate once the template cues pass (x 2, capped at 1).', baseline: [['germinationCue', 1]], links: [['STRESS', -1.0], ['SUGAR', 0.5]] },
  { name: 'dormancy', description: 'Chilling needed by seeds and spores (x 0.5 + value); above 0.9 an active plant enters stress dormancy.', baseline: [['dormancy', 1]], links: [['STRESS', 1.0], ['PHOTO', -0.8]] },
  { name: 'maturation', description: 'Juvenile period and maturation thresholds (x 1.5 - value).', baseline: [['maturationRate', 1]], links: [['AGE', 1.0], ['SUGAR', 0.5]] },
  { name: 'reproduction', description: 'Propagule output (x 0.5 + value); also the reproductive allocation cost.', baseline: [['reproEffort', 1]], links: [['PHOTO', 0.6], ['AGE', 0.4], ['SUGAR', 0.6]] },
  { name: 'senescence', description: 'Time before senescence (x 1.5 - value) and its hazard.', baseline: [['longevity', -1]], links: [['AGE', 0.6], ['STRESS', 0.6]] },
  { name: 'clonal', description: 'Clonal growth rate: fragmentation, gemmae, rhizome ramets (x 2 x value).', baseline: [['clonality', 1], ['branching', 0.3]], links: [['SUGAR', 0.6], ['SHADE', -0.4]] },
  { name: 'rootAllocation', description: 'Share of new growth to roots or rhizoids (0.6 x value; rhizoids at most 0.15).', baseline: [['rootInvestment', 1]], links: [['STRESS', 0.8], ['SUGAR', -0.4]] },
  { name: 'leafAllocation', description: 'Share of shoot growth to photosynthetic surface rather than stem (shade raises stem).', baseline: [['photosyntheticSurface', 0.6], ['stature', -0.6]], links: [['SHADE', -0.8], ['PHOTO', 0.2]] },
  { name: 'storage', description: 'Share of surplus carbon put into storage reserves (0.2 x value).', baseline: [['storageInvestment', 1]], links: [['PHOTO', -0.6], ['STRESS', 0.4]] },
];
export const MODULE_INDEX: Record<string, number> = Object.fromEntries(MODULES.map((m, i) => [m.name, i]));
const NODE_INDEX: Record<string, number> = Object.fromEntries(NODES.map((n, i) => [n.name, i]));

/** Regulatory loci in a fixed order: node bias, input weights, cross weight; then module weights and bias. */
export const REG_LOCI: RegLocusSpec[] = [
  ...NODES.flatMap((n) => [
    { name: `${n.name}.bias`, founderMean: 0, description: `Regulatory gene ${n.name}: basal expression.` },
    ...n.inputs.map(([s, w]) => ({ name: `${n.name}<${s}`, founderMean: w, description: `Regulatory gene ${n.name}: response to the ${s} signal.` })),
    { name: `${n.name}<${n.cross.from}`, founderMean: n.cross.weight, description: `Regulatory gene ${n.name}: regulation by ${n.cross.from} (positive = activation, negative = suppression).` },
  ]),
  ...MODULES.flatMap((m) => [
    ...m.links.map(([node, w]) => ({ name: `${m.name}<${node}`, founderMean: w, description: `Module ${m.name}: weight of regulatory gene ${node}.` })),
    { name: `${m.name}.bias`, founderMean: 0, description: `Module ${m.name}: basal level.` },
  ]),
];
export const REG_INDEX: Record<string, number> = Object.fromEntries(REG_LOCI.map((r, i) => [r.name, i]));

/** Compiled network: index arrays for fast daily evaluation. */
const NODE_SPEC = NODES.map((n) => ({
  bias: REG_INDEX[`${n.name}.bias`],
  inputs: n.inputs.map(([s]) => ({ signal: SIGNALS.indexOf(s), w: REG_INDEX[`${n.name}<${s}`] })),
  cross: { from: NODE_INDEX[n.cross.from], w: REG_INDEX[`${n.name}<${n.cross.from}`] },
}));
const MODULE_SPEC = MODULES.map((m) => ({
  bias: REG_INDEX[`${m.name}.bias`],
  links: m.links.map(([node]) => ({ node: NODE_INDEX[node], w: REG_INDEX[`${m.name}<${node}`] })),
  baseline: m.baseline,
}));

const r6 = (x: number) => (Math.round(x * 1e6) / 1e6 || 0);
const sigmoid = (x: number) => 1 / (1 + Math.exp(-x));

/** Trait baseline of each module: sum of 0.8 x coefficient x trait value, in MODULES order. */
export function moduleBaselines(traits: Record<string, number>): number[] {
  return MODULE_SPEC.map((m) => m.baseline.reduce((x, [t, c]) => x + 0.8 * c * (traits[t] ?? 0), 0));
}

const scratch = new Array(NODES.length).fill(0);

/**
 * One synchronous update of node activations, in place. `reg` holds expressed regulatory allele
 * values in REG_LOCI order.
 */
export function stepNodes(reg: number[], act: number[], signals: number[]): void {
  for (let k = 0; k < NODE_SPEC.length; k++) {
    const n = NODE_SPEC[k];
    let x = reg[n.bias];
    for (const inp of n.inputs) x += reg[inp.w] * signals[inp.signal];
    x += reg[n.cross.w] * act[n.cross.from];
    scratch[k] = r6(Math.tanh(x));
  }
  for (let k = 0; k < NODE_SPEC.length; k++) act[k] = scratch[k];
}

/** Module outputs from node activations, regulatory alleles and trait baselines, written into `out`. */
export function moduleOutputs(reg: number[], act: number[], base: number[], out: number[]): void {
  for (let j = 0; j < MODULE_SPEC.length; j++) {
    const m = MODULE_SPEC[j];
    let x = reg[m.bias] + base[j];
    for (const l of m.links) x += reg[l.w] * act[l.node];
    out[j] = r6(sigmoid(x));
  }
}

/** Genotypic (reference-environment) module values: all signals 0, network iterated to steady state. */
export function referenceOutputs(reg: number[], base: number[]): { act: number[]; out: number[] } {
  const zero = new Array(SIGNALS.length).fill(0);
  const act = new Array(NODES.length).fill(0);
  for (let i = 0; i < 12; i++) stepNodes(reg, act, zero);
  const out = new Array(MODULES.length).fill(0);
  moduleOutputs(reg, act, base, out);
  return { act, out };
}
