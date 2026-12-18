import { describe, it, expect } from 'vitest';
import { Rng, initStream } from '../src/engine/core/rng';
import { meiosis, syngamy, randomGenome, sexAllele, mitoticCopy, LOCUS_INDEX } from '../src/engine/genetics/genome';

const rng = () => new Rng(initStream('genetics', 'meiosis'));

describe('ploidy arithmetic of meiosis and syngamy', () => {
  it('meiosis halves ploidy; syngamy sums it', () => {
    const r = rng();
    const sporophyte = randomGenome(r, 2);
    const spore = meiosis(sporophyte, r, 0, 0);
    expect(spore.sets.length).toBe(1);
    const zygote = syngamy(spore, meiosis(sporophyte, r, 0, 0));
    expect(zygote.sets.length).toBe(2);
  });

  it('meiosis refuses a haploid genome (gametophytes make gametes by mitosis)', () => {
    const r = rng();
    expect(() => meiosis(randomGenome(r, 1), r, 0, 0)).toThrow(/even ploidy/);
    const g = randomGenome(r, 1);
    expect(mitoticCopy(g, r, 0, 0)).toEqual(g);
  });

  it('every meiotic allele comes from one of the parental sets', () => {
    const r = rng();
    const p = randomGenome(r, 2);
    for (let k = 0; k < 50; k++) {
      const s = meiosis(p, r, 0, 0).sets[0];
      s.forEach((v, i) => expect([p.sets[0][i], p.sets[1][i]]).toContain(v));
    }
  });

  it('U and V sex regions segregate about 1:1 at meiosis (dioicous bryophytes)', () => {
    const r = rng();
    const sporophyte = randomGenome(r, 2, [0, 1]); // U/V heterozygote
    let females = 0;
    const n = 4000;
    for (let k = 0; k < n; k++) if (sexAllele(meiosis(sporophyte, r, 0, 0)) === 0) females++;
    expect(Math.abs(females / n - 0.5)).toBeLessThan(0.03);
  });

  it('a heterozygous marker segregates about 1:1', () => {
    const r = rng();
    const p = randomGenome(r, 2);
    p.sets[0][LOCUS_INDEX.M1a] = 3;
    p.sets[1][LOCUS_INDEX.M1a] = 9;
    let a = 0;
    for (let k = 0; k < 4000; k++) if (meiosis(p, r, 0, 0).sets[0][LOCUS_INDEX.M1a] === 3) a++;
    expect(Math.abs(a / 4000 - 0.5)).toBeLessThan(0.03);
  });
});
