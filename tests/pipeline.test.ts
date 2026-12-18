import { describe, it, expect } from 'vitest';
import { PIPELINE } from '../src/engine';

describe('update pipeline', () => {
  it('runs phases in the explicit order required by the design', () => {
    expect(PIPELINE.map((p) => p.id)).toEqual([
      'commands', 'calendar', 'weather', 'hydrology', 'light', 'fields', 'animals', 'disturbance', 'physiology', 'development',
      'mortality', 'gameteTransfer', 'fertilization', 'sporogenesis', 'dispersal', 'recruitment', 'statistics',
    ]);
  });

  it('environment precedes resources, which precede organisms; reproduction precedes dispersal, then recruitment, then statistics', () => {
    const i = (id: string) => PIPELINE.findIndex((p) => p.id === id);
    expect(i('weather')).toBeLessThan(i('hydrology'));
    expect(i('hydrology')).toBeLessThan(i('physiology'));
    expect(i('physiology')).toBeLessThan(i('development'));
    expect(i('development')).toBeLessThan(i('mortality'));
    expect(i('mortality')).toBeLessThan(i('gameteTransfer'));
    expect(i('sporogenesis')).toBeLessThan(i('dispersal'));
    expect(i('dispersal')).toBeLessThan(i('recruitment'));
    expect(i('recruitment')).toBeLessThan(i('statistics'));
  });
});
