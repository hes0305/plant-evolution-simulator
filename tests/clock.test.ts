import { describe, it, expect } from 'vitest';
import {
  calendarView, nextSeasonStartTick, nextYearStartTick, dayLength_h, DAYS_PER_YEAR, SEASON_LENGTH_D,
  createSimulation, step, advanceSeason, advanceYear,
} from '../src/engine';
import { smallScenario } from './helpers';

describe('simulation clock', () => {
  it('one tick is one day; 365 ticks are one year', () => {
    expect(DAYS_PER_YEAR).toBe(365);
    expect(calendarView(0)).toMatchObject({ year: 0, dayOfYear: 0, season: 0, seasonName: 'Spring' });
    expect(calendarView(364)).toMatchObject({ year: 0, dayOfYear: 364, season: 3 });
    expect(calendarView(365)).toMatchObject({ year: 1, dayOfYear: 0, season: 0 });
  });

  it('seasons are four blocks of 91.25 days aligned with the year', () => {
    expect(SEASON_LENGTH_D).toBe(91.25);
    expect(calendarView(90).season).toBe(0);
    expect(calendarView(91).season).toBe(0); // 91 < 91.25
    expect(calendarView(92).season).toBe(1);
    expect(calendarView(183).season).toBe(2);
    expect(calendarView(274).season).toBe(3);
    // Over many years seasons never drift
    expect(calendarView(365 * 40 + 92).season).toBe(1);
  });

  it('next season and next year boundaries', () => {
    expect(nextSeasonStartTick(0)).toBe(92);
    expect(calendarView(nextSeasonStartTick(0)).season).toBe(1);
    expect(nextSeasonStartTick(300)).toBe(365);
    expect(nextYearStartTick(0)).toBe(365);
    expect(nextYearStartTick(365)).toBe(730);
    expect(nextYearStartTick(400)).toBe(730);
  });

  it('day length follows latitude and season', () => {
    expect(dayLength_h(45, 0)).toBeCloseTo(12, 0); // equinox
    expect(dayLength_h(45, 91)).toBeGreaterThan(15); // near the summer solstice
    expect(dayLength_h(45, 274)).toBeLessThan(9.5); // near the winter solstice
    expect(dayLength_h(0, 91)).toBeCloseTo(12, 0);
  });

  it('step, advance season and advance year move the engine clock exactly', () => {
    const s = createSimulation({ seed: 'clock', scenario: { ...smallScenario([]), founders: [] } });
    expect(s.tick).toBe(0);
    step(s);
    expect(s.tick).toBe(1);
    advanceSeason(s);
    expect(s.tick).toBe(92);
    expect(calendarView(s.tick).seasonName).toBe('Summer');
    advanceYear(s);
    expect(s.tick).toBe(365);
    advanceYear(s);
    expect(s.tick).toBe(730);
  });
});
