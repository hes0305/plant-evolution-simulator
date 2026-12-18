/**
 * Seeded pseudo-random number generation.
 *
 * Algorithm: sfc32 (Small Fast Counting, 32-bit; Doty-Humphrey, PractRand suite), seeded by the
 * cyrb128 string hash. Each engine module draws from its own named stream so that adding a draw in
 * one module never shifts the sequence another module sees (architecture section 7 of the design).
 *
 * Stream state is plain data (four uint32 numbers) stored inside the simulation state, so a save
 * captures the exact position of every stream and a loaded run continues the same sequence.
 */

export type RngStreamState = [number, number, number, number];

/** cyrb128: hashes a string to four 32-bit words. Public-domain hash by bryc. */
export function cyrb128(str: string): RngStreamState {
  let h1 = 1779033703, h2 = 3144134277, h3 = 1013904242, h4 = 2773480762;
  for (let i = 0; i < str.length; i++) {
    const k = str.charCodeAt(i);
    h1 = h2 ^ Math.imul(h1 ^ k, 597399067);
    h2 = h3 ^ Math.imul(h2 ^ k, 2869860233);
    h3 = h4 ^ Math.imul(h3 ^ k, 951274213);
    h4 = h1 ^ Math.imul(h4 ^ k, 2716044179);
  }
  h1 = Math.imul(h3 ^ (h1 >>> 18), 597399067);
  h2 = Math.imul(h4 ^ (h2 >>> 22), 2869860233);
  h3 = Math.imul(h1 ^ (h3 >>> 17), 951274213);
  h4 = Math.imul(h2 ^ (h4 >>> 19), 2716044179);
  h1 ^= h2 ^ h3 ^ h4; h2 ^= h1; h3 ^= h1; h4 ^= h1;
  return [h1 >>> 0, h2 >>> 0, h3 >>> 0, h4 >>> 0];
}

/** Creates the initial state of a named stream for a given seed, and discards 12 outputs to mix. */
export function initStream(seed: string, name: string): RngStreamState {
  const s = cyrb128(`${seed}::${name}`);
  const rng = new Rng(s);
  for (let i = 0; i < 12; i++) rng.nextUint32();
  return s;
}

/**
 * A generator bound to a mutable stream state array. Mutating in place keeps the simulation state
 * and the generator in step without copying.
 */
export class Rng {
  constructor(public readonly s: RngStreamState) {}

  nextUint32(): number {
    const s = this.s;
    let a = s[0] >>> 0, b = s[1] >>> 0, c = s[2] >>> 0, d = s[3] >>> 0;
    const t = (((a + b) >>> 0) + d) >>> 0;
    d = (d + 1) >>> 0;
    a = b ^ (b >>> 9);
    b = (c + (c << 3)) >>> 0;
    c = ((c << 21) | (c >>> 11)) >>> 0;
    c = (c + t) >>> 0;
    s[0] = a >>> 0; s[1] = b; s[2] = c; s[3] = d;
    return t;
  }

  /** Uniform float in [0, 1). */
  next(): number {
    return this.nextUint32() / 4294967296;
  }

  /** Uniform integer in [0, n). */
  int(n: number): number {
    return Math.floor(this.next() * n);
  }

  range(min: number, max: number): number {
    return min + (max - min) * this.next();
  }

  chance(p: number): boolean {
    return this.next() < p;
  }

  /** Standard normal by Box–Muller (one value per call; deterministic). */
  normal(mean = 0, sd = 1): number {
    let u = this.next();
    if (u < 1e-12) u = 1e-12;
    const v = this.next();
    return mean + sd * Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  }

  exponential(mean: number): number {
    return -mean * Math.log(1 - this.next());
  }

  /** Poisson draw: Knuth for small means, rounded normal approximation for large ones. */
  poisson(lambda: number): number {
    if (lambda <= 0) return 0;
    if (lambda > 30) return Math.max(0, Math.round(this.normal(lambda, Math.sqrt(lambda))));
    const L = Math.exp(-lambda);
    let k = 0, p = 1;
    do { k++; p *= this.next(); } while (p > L);
    return k - 1;
  }

  /** Gamma(shape, scale) by Marsaglia–Tsang; used for rainfall amounts. */
  gamma(shape: number, scale: number): number {
    if (shape < 1) {
      const u = this.next();
      return this.gamma(1 + shape, scale) * Math.pow(u, 1 / shape);
    }
    const d = shape - 1 / 3, c = 1 / Math.sqrt(9 * d);
    for (;;) {
      let x: number, v: number;
      do { x = this.normal(); v = 1 + c * x; } while (v <= 0);
      v = v * v * v;
      const u = this.next();
      if (u < 1 - 0.0331 * x * x * x * x) return d * v * scale;
      if (Math.log(u) < 0.5 * x * x + d * (1 - v + Math.log(v))) return d * v * scale;
    }
  }

  pick<T>(arr: readonly T[]): T {
    return arr[this.int(arr.length)];
  }

  /** Fisher–Yates shuffle in place. */
  shuffle<T>(arr: T[]): T[] {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = this.int(i + 1);
      const t = arr[i]; arr[i] = arr[j]; arr[j] = t;
    }
    return arr;
  }
}

/** Named streams used by the engine. Fixed list so saves are self-describing. */
export const STREAM_NAMES = [
  'world', 'weather', 'founders', 'development', 'mortality', 'gametes', 'meiosis',
  'mutation', 'clonal', 'dispersal', 'establishment', 'order',
  'terrain', 'soil', 'climate', 'disturbance', 'animals', 'interactions',
] as const;
export type StreamName = (typeof STREAM_NAMES)[number];
