/**
 * Stage 3 (Prompt 4): genetic architecture, regulatory network, resource economy and population
 * genetics. Inheritance, recombination, mutation, ploidy transitions and drift are tested on the
 * genome functions directly; plasticity, allocation and population statistics on running worlds.
 */
import { describe, it, expect } from 'vitest';
import { Rng, initStream } from '../src/engine/core/rng';
import {
  LOCI, LOCUS_INDEX, MARKER_POSITIONS, randomGenome, meiosis, syngamy, mitoticCopy, locusValue, expressTraits, express, mutateSet,
} from '../src/engine/genetics/genome';
import { haldane } from '../src/engine/genetics/architecture';
import { referenceOutputs, stepNodes, moduleOutputs, MODULE_INDEX, REG_INDEX, NODES, MODULES, SIGNALS } from '../src/engine/genetics/grn';
import { popGenStats } from '../src/engine/speciation/popgen';
import { runTicks, step, type Genome } from '../src/engine';
import { world } from './helpers';

const rng = (name = 'g') => new Rng(initStream('stage3', name));
const neutral = (r: Rng, ploidy = 2): Genome => {
  const g = randomGenome(r, ploidy);
  for (const set of g.sets) LOCI.forEach((l, i) => { if (l.kind === 'qtl') set[i] = 0; if (l.kind === 'reg') set[i] = l.founderMean; });
  return g;
};

describe('inheritance', () => {
  it('haploid tissues express their single allele; there is no dominance without a second allele', () => {
    const g = neutral(rng());
    g.sets[0][LOCUS_INDEX.PHS2] = 1;
    expect(locusValue({ sets: [g.sets[0]] }, LOCUS_INDEX.PHS2)).toBe(1);
  });

  it('dominance: a heterozygote is shifted toward the larger allele by h (PHS2 h = 0.7; THM1 h = 0.3)', () => {
    const g = neutral(rng());
    g.sets[0][LOCUS_INDEX.PHS2] = 1; g.sets[1][LOCUS_INDEX.PHS2] = 0;
    expect(locusValue(g, LOCUS_INDEX.PHS2)).toBeCloseTo(0.7, 6);
    g.sets[0][LOCUS_INDEX.THM1] = 1; g.sets[1][LOCUS_INDEX.THM1] = 0;
    expect(locusValue(g, LOCUS_INDEX.THM1)).toBeCloseTo(0.3, 6);
    g.sets[0][LOCUS_INDEX.ROT1] = 1; g.sets[1][LOCUS_INDEX.ROT1] = 1;
    expect(locusValue(g, LOCUS_INDEX.ROT1)).toBe(1); // homozygote unaffected by h
  });

  it('pleiotropy and epistasis: one locus moves several traits; two photosynthesis loci interact', () => {
    const g = neutral(rng());
    for (const s of g.sets) s[LOCUS_INDEX.PHS1] = 1;
    let t = expressTraits(g, 'sporophyte');
    expect(t.photosynthesis).toBeCloseTo(1, 4);
    expect(t.respiration).toBeCloseTo(0.6, 4); // trade-off built into the locus
    for (const s of g.sets) s[LOCUS_INDEX.PHS2] = 1;
    t = expressTraits({ sets: g.sets.map((s) => s.slice()) }, 'sporophyte');
    expect(t.photosynthesis).toBeCloseTo(1 + 0.8 - 0.3, 4); // epistatic term -0.3 x 1 x 1
    expect(t.waterUse).toBeCloseTo(-0.4, 4);
  });

  it('Mendelian segregation: a heterozygous QTL and a marker each pass to half the gametes', () => {
    const r = rng('seg');
    const g = neutral(r);
    g.sets[0][LOCUS_INDEX.REP1] = 1; g.sets[1][LOCUS_INDEX.REP1] = -1;
    g.sets[0][LOCUS_INDEX.M3] = 3; g.sets[1][LOCUS_INDEX.M3] = 9;
    let a = 0, m = 0;
    const n = 4000;
    for (let k = 0; k < n; k++) {
      const gam = meiosis(g, r, 0, 0);
      if (gam.sets[0][LOCUS_INDEX.REP1] === 1) a++;
      if (gam.sets[0][LOCUS_INDEX.M3] === 3) m++;
    }
    expect(Math.abs(a / n - 0.5)).toBeLessThan(0.03);
    expect(Math.abs(m / n - 0.5)).toBeLessThan(0.03);
  });
});

describe('recombination and linkage', () => {
  function recFraction(a: string, b: string, n = 6000): number {
    const r = rng(`rec-${a}-${b}`);
    const g = neutral(r);
    g.sets[0][LOCUS_INDEX[a]] = 1; g.sets[0][LOCUS_INDEX[b]] = 1;
    g.sets[1][LOCUS_INDEX[a]] = -1; g.sets[1][LOCUS_INDEX[b]] = -1;
    let rec = 0;
    for (let k = 0; k < n; k++) {
      const s = meiosis(g, r, 0, 0).sets[0];
      if (s[LOCUS_INDEX[a]] !== s[LOCUS_INDEX[b]]) rec++;
    }
    return rec / n;
  }
  const dist = (a: string, b: string) => Math.abs(LOCI[LOCUS_INDEX[a]].pos_cM - LOCI[LOCUS_INDEX[b]].pos_cM);

  it('tightly linked loci (6 cM apart) rarely recombine, as the Haldane map predicts', () => {
    const f = recFraction('PHS1', 'PHS2');
    expect(Math.abs(f - haldane(dist('PHS1', 'PHS2')))).toBeLessThan(0.015);
    expect(f).toBeLessThan(0.1);
  });

  it('loosely linked loci (55 cM) recombine at about one third', () => {
    const f = recFraction('M1a', 'M1b');
    expect(Math.abs(f - haldane(55))).toBeLessThan(0.025);
  });

  it('loci on different chromosomes assort independently (recombination fraction 0.5)', () => {
    expect(Math.abs(recFraction('M1a', 'M3') - 0.5)).toBeLessThan(0.025);
  });
});

describe('mutation', () => {
  it('mutates loci at the set rate; markers step by one; regulatory loci can lose function', () => {
    const r = rng('mut');
    let changed = 0, loci = 0, markerSteps = 0, markerChanges = 0, regZero = 0;
    for (let k = 0; k < 400; k++) {
      const set = neutral(r, 1).sets[0];
      LOCI.forEach((l, i) => { if (l.kind === 'reg') set[i] = 1; if (l.kind === 'marker') set[i] = 10; });
      const before = set.slice();
      mutateSet(set, r, 0.02, 0.05);
      LOCI.forEach((l, i) => {
        if (l.kind === 'sexUV' || l.kind === 'sLocus') { expect(set[i]).toBe(before[i]); return; }
        loci++;
        if (set[i] !== before[i]) changed++;
        if (l.kind === 'marker' && set[i] !== before[i]) { markerChanges++; if (Math.abs(set[i] - before[i]) === 1) markerSteps++; }
        if (l.kind === 'reg' && set[i] === 0) regZero++;
      });
    }
    expect(Math.abs(changed / loci - 0.02)).toBeLessThan(0.004);
    expect(markerSteps).toBe(markerChanges);
    expect(regZero).toBeGreaterThan(0);
  });

  it('meiosis with mutation rate 0 copies alleles faithfully; mitosis keeps the genome', () => {
    const r = rng('faithful');
    const g = randomGenome(r, 2);
    const c = mitoticCopy(g, r, 0, 0);
    expect(c).toEqual(g);
    const gam = meiosis(g, r, 0, 0);
    gam.sets[0].forEach((v, i) => expect([g.sets[0][i], g.sets[1][i]]).toContain(v));
  });
});

describe('ploidy transitions', () => {
  it('meiosis halves (4x -> 2x, 2x -> 1x), syngamy sums, and haploids cannot undergo meiosis', () => {
    const r = rng('ploidy');
    const t = randomGenome(r, 4);
    const g2 = meiosis(t, r, 0, 0);
    expect(g2.sets).toHaveLength(2);
    expect(syngamy(g2, meiosis(t, r, 0, 0)).sets).toHaveLength(4);
    const d = randomGenome(r, 2);
    expect(meiosis(d, r, 0, 0).sets).toHaveLength(1);
    expect(() => meiosis(meiosis(d, r, 0, 0), r, 0, 0)).toThrow();
  });

  it('a tetraploid gamete draws each chromosome from a random bivalent: all four marker alleles are transmitted', () => {
    const r = rng('tetra');
    const t = randomGenome(r, 4);
    t.sets.forEach((s, k) => { s[LOCUS_INDEX.M2] = k; });
    const seen = new Set<number>();
    for (let k = 0; k < 400; k++) for (const s of meiosis(t, r, 0, 0).sets) seen.add(s[LOCUS_INDEX.M2]);
    expect([...seen].sort()).toEqual([0, 1, 2, 3]);
  });
});

describe('genetic drift (Wright-Fisher on the real meiosis and syngamy)', () => {
  /** Mean heterozygosity at one biallelic marker after t generations of random mating among N diploids. */
  function driftHe(N: number, t: number, reps: number): number {
    const r = rng(`drift-${N}`);
    const pos = LOCUS_INDEX.M4;
    let sum = 0;
    for (let rep = 0; rep < reps; rep++) {
      let pop: Genome[] = [];
      for (let i = 0; i < N; i++) { const g = randomGenome(r, 2); g.sets[0][pos] = 0; g.sets[1][pos] = 1; pop.push(g); }
      for (let gen = 0; gen < t; gen++) {
        pop = Array.from({ length: N }, () => syngamy(meiosis(r.pick(pop), r, 0, 0), meiosis(r.pick(pop), r, 0, 0)));
      }
      let ones = 0;
      for (const g of pop) for (const s of g.sets) ones += s[pos];
      const p = ones / (2 * N);
      sum += 2 * p * (1 - p);
    }
    return sum / reps;
  }

  it('heterozygosity decays as (1 - 1/2N)^t: fast in a population of 10, slow in 100', () => {
    const small = driftHe(10, 20, 150);
    const large = driftHe(100, 20, 30);
    expect(Math.abs(small - 0.5 * (1 - 1 / 20) ** 20)).toBeLessThan(0.06);
    expect(Math.abs(large - 0.5 * (1 - 1 / 200) ** 20)).toBeLessThan(0.05);
    expect(small).toBeLessThan(large - 0.15);
  });
});

describe('gene-regulatory network and plasticity', () => {
  it('a neutral genotype has genotypic module values of 0.5 (template defaults)', () => {
    const e = express(neutral(rng('grn')), 'sporophyte');
    const r = referenceOutputs(e.reg, e.base);
    for (const v of r.out) expect(v).toBeCloseTo(0.5, 6);
  });

  it('drought raises root allocation (plastic), and a loss-of-function water-response allele removes the response', () => {
    const g = neutral(rng('plastic'));
    const run = (gen: Genome, water: number) => {
      const e = express(gen, 'sporophyte');
      const act = new Array(NODES.length).fill(0);
      const sig = new Array(SIGNALS.length).fill(0);
      sig[SIGNALS.indexOf('water')] = water;
      for (let i = 0; i < 10; i++) stepNodes(e.reg, act, sig);
      const out = new Array(MODULES.length).fill(0);
      moduleOutputs(e.reg, act, e.base, out);
      return out[MODULE_INDEX.rootAllocation];
    };
    expect(run(g, -1)).toBeGreaterThan(run(g, 1) + 0.1);
    const lof: Genome = { sets: g.sets.map((s) => s.slice()) };
    for (const s of lof.sets) s[LOCUS_INDEX['STRESS<water']] = 0;
    expect(Math.abs(run(lof, -1) - run(lof, 1))).toBeLessThan(0.02);
    expect(REG_INDEX['STRESS<water']).toBeGreaterThanOrEqual(0);
  });

  it('in a running world, inherited (reference) and realized module values are stored separately', () => {
    const s = world('plasticity', [{ templateId: 'fern', count: 10, region: { x0: 0, y0: 9, x1: 27, y1: 17 } }]);
    runTicks(s, 120);
    const ferns = s.individuals.filter((i) => i.templateId === 'fern' && i.stage === 'sporophyte');
    expect(ferns.length).toBeGreaterThan(0);
    for (const f of ferns) {
      const e = express(f.genome, f.phase);
      expect(f.dev.ref).toEqual(referenceOutputs(e.reg, e.base).out);
    }
    expect(ferns.some((f) => f.dev.out.some((v, j) => Math.abs(v - f.dev.ref[j]) > 0.02))).toBe(true);
  });
});

describe('resource economy', () => {
  it('bryophyte gametophytes have rhizoids only; vascular sporophytes have roots; composition sums below 1', () => {
    const s = world('roots', [
      { templateId: 'moss', count: 10, region: { x0: 0, y0: 9, x1: 27, y1: 17 } },
      { templateId: 'fern', count: 10, region: { x0: 0, y0: 9, x1: 27, y1: 17 } },
    ]);
    runTicks(s, 90);
    for (const i of s.individuals) {
      expect(i.size.rootFraction + i.size.leafFraction).toBeLessThanOrEqual(1);
      if (i.templateId === 'moss' && i.phase === 'gametophyte') expect(i.size.rootFraction).toBeLessThanOrEqual(0.15);
    }
    const fernSpo = s.individuals.filter((i) => i.templateId === 'fern' && i.stage === 'sporophyte');
    expect(fernSpo.some((i) => i.size.rootFraction > 0.15)).toBe(true);
  });

  it('plants deplete soil nutrients where they grow, and nutrients limit growth', () => {
    // Slow resupply so that a few months of uptake show clearly against the 0.01/d default.
    const s = world('nutrients', [{ templateId: 'perennialHerb', count: 30, region: { x0: 8, y0: 0, x1: 27, y1: 10 } }], (p) => { p.nutrientResupply_d = 0.0005; });
    runTicks(s, 200);
    const L = s.world.layers;
    const occupied = new Set(s.individuals.filter((i) => i.stage !== 'seed').map((i) => i.cell));
    expect(occupied.size).toBeGreaterThan(0);
    const depleted = [...occupied].filter((c) => L.soilNutrients[c] < L.fertility[c] - 0.005);
    expect(depleted.length).toBeGreaterThan(0);
    expect(s.individuals.some((i) => i.resources.nutrientStatus < 1)).toBe(true);
  });

  it('trade-off: the same plant with a strong defense allele grows less (defense costs respiration)', () => {
    const grow = (defense: number) => {
      const s = world('tradeoff', [{ templateId: 'conifer', count: 1, region: { x0: 8, y0: 2, x1: 20, y1: 8 } }]);
      const tree = s.individuals[0];
      const g: Genome = { sets: tree.genome.sets.map((x) => x.slice()) };
      for (const set of g.sets) set[LOCUS_INDEX.DEF1] = defense;
      tree.genome = g;
      tree.traits = expressTraits(g, 'sporophyte');
      for (let t = 0; t < 150; t++) step(s);
      return s.individuals.find((i) => i.id === tree.id)?.size.biomass_gC ?? -1;
    };
    const low = grow(0), high = grow(3);
    expect(low).toBeGreaterThan(0);
    expect(high).toBeGreaterThan(0);
    expect(high).toBeLessThan(low);
  });
});

describe('population genetics statistics', () => {
  it('founder effect: a lineage founded by 2 individuals carries fewer marker alleles than one founded by 40', () => {
    const few = world('founders-few', [{ templateId: 'fern', count: 2, region: { x0: 0, y0: 9, x1: 27, y1: 17 } }]);
    const many = world('founders-many', [{ templateId: 'fern', count: 40, region: { x0: 0, y0: 9, x1: 27, y1: 17 } }]);
    const a = Object.values(few.census[0].genetics!)[0];
    const b = Object.values(many.census[0].genetics!)[0];
    expect(a.allelicRichness).toBeLessThan(b.allelicRichness);
    expect(b.He).toBeGreaterThan(0.8);
  });

  it('F_IS is about 1 when every sporophyte is homozygous and about 0 under random union of gametes', () => {
    const s = world('fis', [{ templateId: 'fern', count: 40, region: { x0: 0, y0: 0, x1: 27, y1: 17 } }]);
    const homo = popGenStats({ ...s, individuals: s.individuals.map((i) => ({ ...i, genome: { sets: [i.genome.sets[0], i.genome.sets[0]] } })) }, [], -1);
    expect(Object.values(homo)[0].Fis!).toBeGreaterThan(0.9);
    const rand = popGenStats(s, [], -1);
    expect(Math.abs(Object.values(rand)[0].Fis!)).toBeLessThan(0.15);
  });

  it('F_ST is high when demes are fixed for different alleles and low when they share alleles', () => {
    const s = world('fst', [{ templateId: 'fern', count: 60, region: { x0: 0, y0: 0, x1: 27, y1: 17 } }]);
    const fixed = s.individuals.map((i) => {
      const x = i.cell % s.world.width, y = Math.floor(i.cell / s.world.width);
      const allele = (x < 14 ? 0 : 1) + (y < 9 ? 0 : 2);
      return { ...i, genome: { sets: i.genome.sets.map((set) => { const c = set.slice(); for (const p of MARKER_POSITIONS) c[p] = allele; return c; }) } };
    });
    const f = Object.values(popGenStats({ ...s, individuals: fixed }, [], -1))[0];
    expect(f.Fst!).toBeGreaterThan(0.6);
    const r = Object.values(popGenStats(s, [], -1))[0];
    expect(r.Fst!).toBeLessThan(0.1);
  });

  it('a selfing (monoicous) hornwort population accumulates positive F_IS in its sporophytes', () => {
    // Gametophytic selfing in a monoicous bryophyte gives completely homozygous sporophytes (F = 1);
    // outcrossing among neighbours dilutes this, so the population mean is positive but below 1.
    const horn = world('fis-horn', [{ templateId: 'hornwort', count: 16, region: { x0: 0, y0: 9, x1: 27, y1: 17 } }]);
    runTicks(horn, 300);
    const fh = horn.census.map((c) => Object.values(c.genetics ?? {})[0]?.Fis).filter((x): x is number => x !== null && x !== undefined);
    expect(fh.length).toBeGreaterThan(0);
    expect(Math.max(...fh)).toBeGreaterThan(0.15);
  });
});
