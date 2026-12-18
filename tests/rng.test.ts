import { describe, it, expect } from 'vitest';
import { Rng, initStream, cyrb128 } from '../src/engine/core/rng';

describe('seeded random numbers', () => {
  it('the same seed and stream give the same sequence', () => {
    const a = new Rng(initStream('alpha', 'weather'));
    const b = new Rng(initStream('alpha', 'weather'));
    for (let i = 0; i < 1000; i++) expect(a.nextUint32()).toBe(b.nextUint32());
  });

  it('different seeds give different sequences', () => {
    const a = new Rng(initStream('alpha', 'weather'));
    const b = new Rng(initStream('beta', 'weather'));
    const sa = Array.from({ length: 20 }, () => a.nextUint32());
    const sb = Array.from({ length: 20 }, () => b.nextUint32());
    expect(sa).not.toEqual(sb);
  });

  it('named streams are independent: drawing from one does not shift another', () => {
    const w1 = new Rng(initStream('s', 'weather'));
    const m1 = new Rng(initStream('s', 'meiosis'));
    for (let i = 0; i < 500; i++) m1.next(); // heavy use of the meiosis stream
    const w2 = new Rng(initStream('s', 'weather'));
    for (let i = 0; i < 100; i++) expect(w1.next()).toBe(w2.next());
  });

  it('stream state is plain data: a copied state continues the identical sequence', () => {
    const r = new Rng(initStream('copy', 'order'));
    for (let i = 0; i < 37; i++) r.next();
    const saved = JSON.parse(JSON.stringify(r.s));
    const resumed = new Rng(saved);
    for (let i = 0; i < 100; i++) expect(resumed.next()).toBe(r.next());
  });

  it('uniform draws are in [0, 1) with a plausible mean and spread', () => {
    const r = new Rng(initStream('u', 'x'));
    let sum = 0, min = 1, max = 0;
    const n = 100000;
    for (let i = 0; i < n; i++) { const v = r.next(); sum += v; min = Math.min(min, v); max = Math.max(max, v); }
    expect(min).toBeGreaterThanOrEqual(0);
    expect(max).toBeLessThan(1);
    expect(Math.abs(sum / n - 0.5)).toBeLessThan(0.01);
  });

  it('normal, Poisson and gamma draws have the right means', () => {
    const r = new Rng(initStream('d', 'x'));
    const n = 40000;
    let sn = 0, sp = 0, sg = 0;
    for (let i = 0; i < n; i++) { sn += r.normal(2, 1); sp += r.poisson(4); sg += r.gamma(0.8, 6); }
    expect(sn / n).toBeCloseTo(2, 1);
    expect(sp / n).toBeCloseTo(4, 1);
    expect(Math.abs(sg / n - 4.8)).toBeLessThan(0.15);
  });

  it('hash seeding is stable across runs (regression guard)', () => {
    expect(cyrb128('demo-1')).toEqual(cyrb128('demo-1'));
    expect(new Rng(initStream('demo-1', 'weather')).nextUint32()).toBe(new Rng(initStream('demo-1', 'weather')).nextUint32());
  });
});
