/**
 * Reproducibility gate (design spec, roadmap stage "Foundation"): replaying a seed for 3,650 ticks
 * gives an identical state hash; a different seed gives a different run.
 */
import { describe, it, expect } from 'vitest';
import { runTicks, stateHash, createSimulation } from '../src/engine';
import { sim, smallScenario } from './helpers';

describe('determinism', () => {
  it('the same seed, version and settings reproduce the same state after 3,650 ticks (10 years)', () => {
    const a = sim('replay', undefined);
    const b = sim('replay', undefined);
    expect(stateHash(a)).toBe(stateHash(b));
    runTicks(a, 3650);
    runTicks(b, 3650);
    expect(a.tick).toBe(3650);
    expect(stateHash(a)).toBe(stateHash(b));
    expect(a.individuals.length).toBeGreaterThan(0);
  });

  it('a different seed gives a different world and run', () => {
    const a = createSimulation({ seed: 'one', scenario: smallScenario() });
    const b = createSimulation({ seed: 'two', scenario: smallScenario() });
    expect(stateHash(a)).not.toBe(stateHash(b));
    runTicks(a, 60);
    runTicks(b, 60);
    expect(a.weather).not.toEqual(b.weather);
  });

  it('the engine uses no Math.random', () => {
    const orig = Math.random;
    Math.random = () => { throw new Error('Math.random used'); };
    try {
      const s = sim('no-math-random');
      runTicks(s, 200);
    } finally {
      Math.random = orig;
    }
  });
});
