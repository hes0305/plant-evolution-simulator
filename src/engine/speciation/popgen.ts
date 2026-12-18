/**
 * Population-genetics statistics per lineage, computed from individual genomes at each census.
 *
 * Sample: all living, non-seed individuals of the lineage (gametophytes and sporophytes); each
 * chromosome set is one gene copy. Statistics use the 8 neutral marker loci [E definitions:
 * Hartl and Clark 2007; Nei 1973; Wright 1951; A: sampling scheme]:
 *  - allele frequencies and allelic richness (alleles per marker);
 *  - expected heterozygosity He = n/(n-1) x (1 - sum p^2) over gene copies;
 *  - observed heterozygosity Ho over individuals with two or more sets (sporophytes, polyploids);
 *    haploid gametophytes are never counted as heterozygous;
 *  - F_IS = 1 - Ho / He(sporophyte gene copies): inbreeding (selfing raises it);
 *  - F_ST = (H_T - H_S) / H_T among four spatial demes (world quadrants) with at least 5
 *    individuals; and the island-model gene-flow estimate Nm = (1 / F_ST - 1) / 4;
 *  - breeders (individuals that have mature gametangia or have released propagules or ovules);
 *    effective size as the harmonic mean of breeders over recent censuses (Ne_harmonic) and from
 *    the variance in offspring number among breeders since the last census (Ne_variance, Crow and
 *    Denniston 1988: Ne = (N k - 1) / (k - 1 + Vk / k));
 *  - selfing share among sexually produced individuals born since the last census.
 */
import type { Individual, SimState } from '../core/types';
import { MARKER_POSITIONS } from '../genetics/genome';

export interface PopGenRecord {
  lineageId: number;
  /** Individuals and gene copies sampled. */
  n: number;
  geneCopies: number;
  breeders: number;
  He: number;
  Ho: number | null;
  Fis: number | null;
  Fst: number | null;
  Nm: number | null;
  allelicRichness: number;
  NeHarmonic: number | null;
  NeVariance: number | null;
  selfingShare: number | null;
  /** Allele-frequency table of the first marker (allele -> frequency), for display. */
  marker1: Record<number, number>;
}

function isBreeder(ind: Individual): boolean {
  return ind.reproduction.gametangiaMature || ind.reproduction.lastReleaseTick >= 0 || ind.reproduction.ovules.length > 0;
}

/** Expected heterozygosity (unbiased) averaged over markers, from gene-copy counts per marker. */
function heFromCounts(counts: Map<number, number>[], n: number): number {
  if (n < 2) return 0;
  let sum = 0;
  for (const c of counts) {
    let s2 = 0;
    for (const v of c.values()) s2 += (v / n) ** 2;
    sum += (n / (n - 1)) * (1 - s2);
  }
  return sum / counts.length;
}

function newCounts(): Map<number, number>[] {
  return MARKER_POSITIONS.map(() => new Map<number, number>());
}

function addCopies(counts: Map<number, number>[], ind: Individual): number {
  for (const set of ind.genome.sets) {
    MARKER_POSITIONS.forEach((pos, m) => counts[m].set(set[pos], (counts[m].get(set[pos]) ?? 0) + 1));
  }
  return ind.genome.sets.length;
}

/** Deme of a cell: world quadrant 0..3. */
export function demeOf(state: SimState, cell: number): number {
  const x = cell % state.world.width;
  const y = Math.floor(cell / state.world.width);
  return (x < state.world.width / 2 ? 0 : 1) + (y < state.world.height / 2 ? 0 : 2);
}

const r4 = (x: number) => (Math.round(x * 1e4) / 1e4 || 0);

/** Computes the record for every living lineage. `previous` supplies the census history for Ne. */
export function popGenStats(state: SimState, previous: Record<number, PopGenRecord>[], sinceTick: number): Record<number, PopGenRecord> {
  const byLineage = new Map<number, Individual[]>();
  for (const ind of state.individuals) {
    if (!ind.alive || ind.stage === 'seed') continue;
    const arr = byLineage.get(ind.lineageId) ?? [];
    arr.push(ind); byLineage.set(ind.lineageId, arr);
  }
  const out: Record<number, PopGenRecord> = {};
  for (const [lineageId, members] of byLineage) {
    const all = newCounts();
    const spo = newCounts();
    const demes = [newCounts(), newCounts(), newCounts(), newCounts()];
    const demeN = [0, 0, 0, 0];
    const demeInd = [0, 0, 0, 0];
    let n = 0, nSpo = 0, hetSum = 0, hetInd = 0, breeders = 0;
    const offspring = new Map<number, number>();
    let sexualRecent = 0, selfedRecent = 0;
    for (const ind of members) {
      n += addCopies(all, ind);
      const d = demeOf(state, ind.cell);
      demeN[d] += addCopies(demes[d], ind);
      demeInd[d]++;
      if (ind.genome.sets.length >= 2) {
        nSpo += addCopies(spo, ind);
        let het = 0;
        for (const pos of MARKER_POSITIONS) {
          const first = ind.genome.sets[0][pos];
          if (ind.genome.sets.some((s) => s[pos] !== first)) het++;
        }
        hetSum += het / MARKER_POSITIONS.length;
        hetInd++;
      }
      if (isBreeder(ind)) { breeders++; if (!offspring.has(ind.id)) offspring.set(ind.id, 0); }
      if (ind.bornTick > sinceTick && (ind.originEvent === 'syngamy' || ind.originEvent === 'selfing')) {
        sexualRecent++;
        if (ind.originEvent === 'selfing') selfedRecent++;
        for (const p of [ind.motherId, ind.fatherId]) if (p !== null && offspring.has(p)) offspring.set(p, offspring.get(p)! + 1);
      }
    }
    const He = heFromCounts(all, n);
    const HeSpo = heFromCounts(spo, nSpo);
    const Ho = hetInd > 0 ? hetSum / hetInd : null;
    const Fis = Ho !== null && HeSpo > 0 ? 1 - Ho / HeSpo : null;
    // F_ST among demes with at least 5 individuals.
    const used = [0, 1, 2, 3].filter((d) => demeInd[d] >= 5);
    let Fst: number | null = null;
    if (used.length >= 2 && He > 0) {
      const Hs = used.reduce((s, d) => s + heFromCounts(demes[d], demeN[d]), 0) / used.length;
      Fst = Math.max(0, (He - Hs) / He);
    }
    const Nm = Fst !== null && Fst > 0.001 ? (1 / Fst - 1) / 4 : null;
    const richness = all.reduce((s, c) => s + c.size, 0) / all.length;
    // Effective size: harmonic mean of breeders over the last 12 censuses (this one included).
    const hist = [breeders, ...previous.slice(-11).map((p) => p[lineageId]?.breeders).filter((b): b is number => b !== undefined && b > 0)];
    const NeHarmonic = breeders > 0 ? hist.length / hist.reduce((s, b) => s + 1 / b, 0) : null;
    let NeVariance: number | null = null;
    if (breeders >= 2 && sexualRecent > 0) {
      const ks = [...offspring.values()];
      const kbar = ks.reduce((s, k) => s + k, 0) / ks.length;
      const vk = ks.reduce((s, k) => s + (k - kbar) ** 2, 0) / (ks.length - 1);
      const denom = kbar - 1 + vk / kbar;
      if (kbar > 0 && denom > 0) NeVariance = Math.max(0, (breeders * kbar - 1) / denom);
    }
    const m1: Record<number, number> = {};
    for (const [a, c] of all[0]) m1[a] = r4(c / n);
    out[lineageId] = {
      lineageId, n: members.length, geneCopies: n, breeders,
      He: r4(He), Ho: Ho === null ? null : r4(Ho), Fis: Fis === null ? null : r4(Fis), Fst: Fst === null ? null : r4(Fst),
      Nm: Nm === null ? null : r4(Nm), allelicRichness: r4(richness),
      NeHarmonic: NeHarmonic === null ? null : r4(NeHarmonic), NeVariance: NeVariance === null ? null : r4(NeVariance),
      selfingShare: sexualRecent > 0 ? r4(selfedRecent / sexualRecent) : null, marker1: m1,
    };
  }
  return out;
}

/** Mean, SD and pairwise genetic correlations of trait genetic values in a lineage (for display). */
export function traitSummary(state: SimState, lineageId: number, traitNames: string[], phase?: 'gametophyte' | 'sporophyte') {
  const xs = state.individuals.filter((i) => i.alive && i.lineageId === lineageId && i.stage !== 'seed' && (!phase || i.phase === phase));
  const n = xs.length;
  const mean: Record<string, number> = {};
  const sd: Record<string, number> = {};
  for (const t of traitNames) {
    const v = xs.map((i) => i.traits[t] ?? 0);
    mean[t] = n ? v.reduce((a, b) => a + b, 0) / n : 0;
    sd[t] = n > 1 ? Math.sqrt(v.reduce((a, b) => a + (b - mean[t]) ** 2, 0) / (n - 1)) : 0;
  }
  const corr = (a: string, b: string) => {
    if (n < 3 || sd[a] === 0 || sd[b] === 0) return null;
    let c = 0;
    for (const i of xs) c += ((i.traits[a] ?? 0) - mean[a]) * ((i.traits[b] ?? 0) - mean[b]);
    return c / (n - 1) / (sd[a] * sd[b]);
  };
  return { n, mean, sd, corr };
}
