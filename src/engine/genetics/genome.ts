/**
 * Genome model (stage 3): linked loci on chromosomes, dominance, pleiotropy, epistasis, mutation,
 * recombination and segregation, for haploid, diploid and polyploid carriers.
 *
 * Representation: a genome is a list of chromosome sets (sets.length === ploidy). Each set is one
 * haploid complement: a vector of allele values in genetic-map order (LOCI, sorted by chromosome
 * and position). Ploidy arithmetic is exact: meiosis P -> P/2, syngamy P/2 + P/2 -> P, mitosis
 * keeps P.
 *
 * Meiosis [E: segregation, independent assortment of chromosomes, crossing over; A: no
 * interference, polysomic pairing in polyploids]: for each chromosome the P homologues are paired
 * at random into P/2 bivalents; each bivalent gives one recombinant chromatid to the product, with
 * a Poisson(length/100) number of crossovers at uniform positions (Haldane map). Different
 * chromosomes assort independently.
 *
 * Expression is life-cycle aware: a haploid gametophyte expresses each allele it carries directly
 * (no dominance: there is only one allele). With two or more sets, a locus's genotypic value is the
 * mean of the allele values shifted towards the larger allele by its dominance coefficient h:
 * v = mean + (2h - 1)(max - min)/2 (h = 0.5 additive; h = 1 complete dominance of the larger allele).
 * Polyploids therefore show no dosage effect beyond the mean [A]. Only loci whose expression mask
 * includes the carrier's phase contribute to traits.
 */
import type { Genome, Phase } from '../core/types';
import type { Rng } from '../core/rng';
import { CHROMOSOMES, TRAITS, TRAIT_NAMES, EPISTASIS, buildLoci, type LocusDef } from './architecture';
import { REG_LOCI, moduleBaselines } from './grn';

export type { LocusDef, LocusKind } from './architecture';
export { TRAITS, TRAIT_NAMES, CHROMOSOMES } from './architecture';

export const LOCI: LocusDef[] = buildLoci(REG_LOCI);
export const LOCUS_INDEX: Record<string, number> = Object.fromEntries(LOCI.map((l, i) => [l.name, i]));
/** Positions of the regulatory loci in the genome vector, in REG_LOCI order. */
export const REG_POSITIONS: number[] = REG_LOCI.map((r) => LOCUS_INDEX[r.name]);
export const MARKER_POSITIONS: number[] = LOCI.flatMap((l, i) => (l.kind === 'marker' ? [i] : []));

/** For each chromosome, the genome-vector indices of its loci and their map positions. */
const CHROM_LOCI = CHROMOSOMES.map((c) => {
  const idx = LOCI.flatMap((l, i) => (l.chrom === c.id ? [i] : []));
  return { length_cM: c.length_cM, idx, pos: idx.map((i) => LOCI[i].pos_cM) };
});

const QTL_LIST = LOCI.flatMap((l, i) => (l.kind === 'qtl' ? [{ i, l }] : []));
const EPI = EPISTASIS.map((e) => ({ a: LOCUS_INDEX[e.a], b: LOCUS_INDEX[e.b], trait: e.trait, c: e.coefficient }));

export function ploidyOf(g: Genome): number {
  return g.sets.length;
}

export function cloneGenome(g: Genome): Genome {
  return { sets: g.sets.map((s) => s.slice()) };
}

const round4 = (x: number) => (Math.round(x * 1e4) / 1e4 || 0);
const clamp = (x: number, lo: number, hi: number) => (x < lo ? lo : x > hi ? hi : x);

/** Random founder chromosome set. */
export function randomSet(rng: Rng, sexAllele: number): number[] {
  return LOCI.map((l) => {
    if (l.kind === 'qtl' || l.kind === 'reg') return round4(clamp(rng.normal(l.founderMean, l.founderSD), l.min, l.max));
    if (l.kind === 'marker') return rng.int(16);
    if (l.kind === 'sLocus') return 1 + rng.int(24);
    return sexAllele;
  });
}

export function randomGenome(rng: Rng, ploidy: number, sexAlleles?: number[]): Genome {
  const sets: number[][] = [];
  for (let i = 0; i < ploidy; i++) sets.push(randomSet(rng, sexAlleles ? sexAlleles[i % sexAlleles.length] : 0));
  return { sets };
}

/**
 * Mutation of one chromosome set [A]. Per locus with probability `rate`:
 *  - QTL: allele value + Normal(0, effectSD);
 *  - regulatory: + Normal(0, 2 x effectSD), or (1 in 10 regulatory mutations) loss of function
 *    that sets the weight or bias to 0;
 *  - marker: stepwise +1 or -1 (stepwise mutation model), within 0..31.
 * The sex region and the S-locus do not mutate in this version.
 */
export function mutateSet(set: number[], rng: Rng, rate: number, effectSD: number): number {
  if (rate <= 0) return 0;
  let n = 0;
  for (let i = 0; i < set.length; i++) {
    if (!rng.chance(rate)) continue;
    const l = LOCI[i];
    if (l.kind === 'qtl') set[i] = round4(clamp(set[i] + rng.normal(0, effectSD), l.min, l.max));
    else if (l.kind === 'reg') set[i] = rng.chance(0.1) ? 0 : round4(clamp(set[i] + rng.normal(0, 2 * effectSD), l.min, l.max));
    else if (l.kind === 'marker') set[i] = clamp(set[i] + (rng.chance(0.5) ? 1 : -1), l.min, l.max);
    else continue;
    n++;
  }
  return n;
}

/** One recombinant chromatid from two homologues over one chromosome's loci. */
function recombine(a: number[], b: number[], out: number[], chrom: (typeof CHROM_LOCI)[number], rng: Rng): void {
  const k = rng.poisson(chrom.length_cM / 100);
  const points: number[] = [];
  for (let j = 0; j < k; j++) points.push(rng.next() * chrom.length_cM);
  points.sort((x, y) => x - y);
  let src = rng.chance(0.5) ? a : b;
  let p = 0;
  for (let j = 0; j < chrom.idx.length; j++) {
    while (p < points.length && points[p] < chrom.pos[j]) { src = src === a ? b : a; p++; }
    out[chrom.idx[j]] = src[chrom.idx[j]];
  }
}

/**
 * Meiosis: a genome with an even number P >= 2 of sets gives one product with P/2 sets.
 * Homologues pair at random into bivalents per chromosome; each bivalent contributes one
 * recombinant chromatid. Mutation is applied to the product.
 */
export function meiosis(g: Genome, rng: Rng, mutationRate: number, effectSD: number): Genome {
  const P = g.sets.length;
  if (P < 2 || P % 2 !== 0) throw new Error(`meiosis requires an even ploidy >= 2, got ${P}`);
  const half = P / 2;
  const out: number[][] = Array.from({ length: half }, () => new Array(LOCI.length));
  const idx = Array.from({ length: P }, (_, i) => i);
  for (const chrom of CHROM_LOCI) {
    rng.shuffle(idx);
    for (let k = 0; k < half; k++) recombine(g.sets[idx[2 * k]], g.sets[idx[2 * k + 1]], out[k], chrom, rng);
  }
  for (const s of out) mutateSet(s, rng, mutationRate, effectSD);
  return { sets: out };
}

/** Syngamy: fusion of two gametes; ploidy is the sum of the gametes' ploidies. */
export function syngamy(egg: Genome, sperm: Genome): Genome {
  return { sets: [...egg.sets.map((s) => s.slice()), ...sperm.sets.map((s) => s.slice())] };
}

/** Mitotic copy (gametogenesis in gametophytes, clonal ramets) with optional mitotic mutation. */
export function mitoticCopy(g: Genome, rng: Rng, mutationRate: number, effectSD: number): Genome {
  const c = cloneGenome(g);
  if (mutationRate > 0) for (const s of c.sets) mutateSet(s, rng, mutationRate, effectSD);
  return c;
}

/** Genotypic value at one locus (haploid: the allele; otherwise mean shifted by dominance). */
export function locusValue(g: Genome, i: number): number {
  const sets = g.sets;
  if (sets.length === 1) return sets[0][i];
  let sum = 0, mx = -Infinity, mn = Infinity;
  for (const s of sets) { const v = s[i]; sum += v; if (v > mx) mx = v; if (v < mn) mn = v; }
  return sum / sets.length + (2 * LOCI[i].h - 1) * (mx - mn) / 2;
}

export interface Expression {
  /** Genetic trait values in this phase (standardized units; 0 = template default). */
  traits: Record<string, number>;
  /** Expressed regulatory allele values, in REG_LOCI order. */
  reg: number[];
  /** Trait baselines of the developmental modules, in MODULES order. */
  base: number[];
}

/**
 * Expression cache stored on the genome object under a symbol key: JSON serialization and
 * Object.keys ignore it, so saves and state hashes are unaffected.
 */
const EXPR = Symbol('expression');
type Cached = { [EXPR]?: { gametophyte?: Expression; sporophyte?: Expression } };

/** Expressed traits and regulatory parameters of a genome in a phase (cached per genome object). */
export function express(g: Genome, phase: Phase): Expression {
  const c = g as Genome & Cached;
  let slot = c[EXPR];
  if (!slot) {
    slot = {};
    Object.defineProperty(c, EXPR, { value: slot, enumerable: false, writable: false });
  }
  const hit = slot[phase];
  if (hit) return hit;
  const traits: Record<string, number> = {};
  for (const t of TRAIT_NAMES) traits[t] = 0;
  const vals = new Map<number, number>();
  for (const { i, l } of QTL_LIST) {
    if (!l.expressedIn.includes(phase)) continue;
    const v = locusValue(g, i);
    vals.set(i, v);
    for (const [t, e] of Object.entries(l.effects!)) traits[t] += e * v;
  }
  for (const e of EPI) {
    if (vals.has(e.a) && vals.has(e.b)) traits[e.trait] += e.c * vals.get(e.a)! * vals.get(e.b)!;
  }
  for (const t of TRAIT_NAMES) traits[t] = round4(traits[t]);
  const reg = REG_POSITIONS.map((i) => round4(locusValue(g, i)));
  const out = { traits, reg, base: moduleBaselines(traits) };
  slot[phase] = out;
  return out;
}

/** Genetic trait values of a genome in a phase. */
export function expressTraits(g: Genome, phase: Phase): Record<string, number> {
  return { ...express(g, phase).traits };
}

export function traitDef(name: string) {
  return TRAITS.find((t) => t.name === name);
}

/** S-alleles carried by a genome (one per set). */
export function sAlleles(g: Genome): number[] {
  return g.sets.map((s) => s[LOCUS_INDEX.sLocus]);
}

/** Count of Y (value 1) alleles at the sex-determining region. */
export function yCount(g: Genome): number {
  return g.sets.reduce((n, s) => n + (s[LOCUS_INDEX.sexUV] === 1 ? 1 : 0), 0);
}

/** Allele carried at the U/V sex-determining region in a haploid gametophyte genome. */
export function sexAllele(g: Genome): number {
  return g.sets[0][LOCUS_INDEX.sexUV];
}

/** Fraction of marker loci at which a genome carries two or more different alleles (0 for haploids). */
export function markerHeterozygosity(g: Genome): number {
  if (g.sets.length < 2) return 0;
  let het = 0;
  for (const i of MARKER_POSITIONS) {
    const first = g.sets[0][i];
    if (g.sets.some((s) => s[i] !== first)) het++;
  }
  return MARKER_POSITIONS.length ? het / MARKER_POSITIONS.length : 0;
}
