/**
 * Minimal genome model for the foundation stage.
 *
 * Modeled [A]: a genome is a list of chromosome sets (sets.length === ploidy). Each set holds one
 * allele value per locus. Meiosis takes a P-set genome to a P/2-set product; syngamy concatenates
 * two products; mitotic copies keep ploidy and allow rare mitotic mutation. Ploidy arithmetic is
 * therefore exact and testable.
 *
 * Simplified for this stage (full model is Prompt 4): loci are unlinked (free recombination,
 * independent assortment per locus); trait effects are additive (mean of allele values across sets,
 * so no dominance yet); no regulatory network; no unreduced gametes or polyploidy.
 */
import type { Genome, Phase } from '../core/types';
import type { Rng } from '../core/rng';

export type LocusKind = 'trait' | 'marker' | 'sexUV' | 'sLocus';

export interface LocusDef {
  name: string;
  kind: LocusKind;
  /** Phase-expression mask: the life-cycle phases in which a trait locus is expressed. */
  expressedIn: Phase[];
  description: string;
}

const BOTH: Phase[] = ['gametophyte', 'sporophyte'];

/** One shared layout for all starter lineages in this stage. */
export const LOCI: LocusDef[] = [
  { name: 'vigour', kind: 'trait', expressedIn: ['sporophyte'], description: 'Sporophyte-expressed: scales sporophyte carbon gain by (1 + 0.2 x value).' },
  { name: 'gametophyteVigour', kind: 'trait', expressedIn: ['gametophyte'], description: 'Gametophyte-expressed: scales free-living gametophyte carbon gain by (1 + 0.2 x value).' },
  { name: 'droughtTolerance', kind: 'trait', expressedIn: ['sporophyte'], description: 'Lowers the soil-moisture fraction at which vascular uptake stops by 0.05 x value.' },
  { name: 'reproEffort', kind: 'trait', expressedIn: BOTH, description: 'Scales propagule output by (1 + 0.25 x value).' },
  { name: 'phenologyShift', kind: 'trait', expressedIn: BOTH, description: 'Shifts reproductive timing by 5 x value days.' },
  { name: 'sexUV', kind: 'sexUV', expressedIn: BOTH, description: 'Sex-determining region: U (0, female) / V (1, male) in dioicous bryophytes; X (0) / Y (1) in dioecious seed plants, where XY is male.' },
  { name: 'sLocus', kind: 'sLocus', expressedIn: BOTH, description: 'Self-incompatibility S-allele (integer 1..24); read only by self-incompatible angiosperms.' },
  { name: 'm1', kind: 'marker', expressedIn: [], description: 'Neutral marker (integer allele states 0..15).' },
  { name: 'm2', kind: 'marker', expressedIn: [], description: 'Neutral marker.' },
  { name: 'm3', kind: 'marker', expressedIn: [], description: 'Neutral marker.' },
  { name: 'm4', kind: 'marker', expressedIn: [], description: 'Neutral marker.' },
];
export const LOCUS_INDEX: Record<string, number> = Object.fromEntries(LOCI.map((l, i) => [l.name, i]));
export const TRAIT_NAMES = LOCI.filter((l) => l.kind === 'trait').map((l) => l.name);

export function ploidyOf(g: Genome): number {
  return g.sets.length;
}

export function cloneGenome(g: Genome): Genome {
  return { sets: g.sets.map((s) => s.slice()) };
}

/** Random founder chromosome set. */
export function randomSet(rng: Rng, sexAllele: number): number[] {
  return LOCI.map((l) => {
    if (l.kind === 'trait') return round4(rng.normal(0, 0.3));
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

function round4(x: number): number {
  return Math.round(x * 1e4) / 1e4;
}

function mutateSet(set: number[], rng: Rng, rate: number, effectSD: number): void {
  for (let i = 0; i < set.length; i++) {
    const kind = LOCI[i].kind;
    if (kind === 'sexUV' || kind === 'sLocus') continue; // not mutated in this stage
    if (!rng.chance(rate)) continue;
    if (kind === 'trait') set[i] = round4(set[i] + rng.normal(0, effectSD));
    else set[i] = rng.int(16);
  }
}

/**
 * Meiosis [E: segregation and independent assortment; A: all loci unlinked].
 * Takes a genome with an even number P >= 2 of sets and returns one product with P/2 sets.
 * For each locus independently, P/2 of the P parental alleles are drawn without replacement.
 */
export function meiosis(g: Genome, rng: Rng, mutationRate: number, effectSD: number): Genome {
  const P = g.sets.length;
  if (P < 2 || P % 2 !== 0) throw new Error(`meiosis requires an even ploidy >= 2, got ${P}`);
  const half = P / 2;
  const out: number[][] = Array.from({ length: half }, () => new Array(LOCI.length));
  const idx = Array.from({ length: P }, (_, i) => i);
  for (let l = 0; l < LOCI.length; l++) {
    rng.shuffle(idx);
    for (let k = 0; k < half; k++) out[k][l] = g.sets[idx[k]][l];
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

/**
 * Expressed trait values for a carrier in `phase`: additive mean of allele values across sets for
 * the trait loci whose phase-expression mask includes that phase. Loci not expressed in the phase
 * are reported as 0 (no effect), so a haploid gametophyte and a diploid sporophyte of the same
 * lineage express different subsets of one inherited genome.
 */
export function expressTraits(g: Genome, phase: Phase): Record<string, number> {
  const out: Record<string, number> = {};
  for (const name of TRAIT_NAMES) {
    const i = LOCUS_INDEX[name];
    if (!LOCI[i].expressedIn.includes(phase)) { out[name] = 0; continue; }
    let sum = 0;
    for (const s of g.sets) sum += s[i];
    out[name] = round4(sum / g.sets.length);
  }
  return out;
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

/** Fraction of marker loci at which a genome carries two different alleles (0 for haploids). */
export function markerHeterozygosity(g: Genome): number {
  if (g.sets.length < 2) return 0;
  let het = 0, n = 0;
  LOCI.forEach((l, i) => {
    if (l.kind !== 'marker') return;
    n++;
    const first = g.sets[0][i];
    if (g.sets.some((s) => s[i] !== first)) het++;
  });
  return n ? het / n : 0;
}
