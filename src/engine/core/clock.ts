/**
 * Simulation calendar.
 *
 * Units (design spec, "Scope and conventions"):
 *  - tick   = 1 simulated day, the engine's only atomic step.
 *  - season = a named block of ticks; default 4 x 91.25 d. Season boundaries fall on the first tick
 *             whose day-of-year reaches k * seasonLength_d (k = 1..3), so they stay aligned with the year.
 *  - year   = 365 ticks.
 *  - generation is NOT a time unit. It is measured per lineage from individual records
 *    (see engine/speciation/lineages.ts).
 *
 * The simulated year starts at the northern spring equinox (day 0 ~ 20 March), so season 0 is spring.
 */

export const TICKS_PER_DAY = 1;
export const DAYS_PER_YEAR = 365;
export const SEASONS_PER_YEAR = 4;
export const SEASON_LENGTH_D = DAYS_PER_YEAR / SEASONS_PER_YEAR; // 91.25 d
export const SEASON_NAMES = ['Spring', 'Summer', 'Autumn', 'Winter'] as const;
export type SeasonName = (typeof SEASON_NAMES)[number];

export interface CalendarState {
  /** Ticks elapsed since the start of the run. Tick 0 is the initial state before any step. */
  tick: number;
}

export interface CalendarView {
  tick: number;
  /** Whole years completed (0-based year index). */
  year: number;
  /** Day of year, 0..364. Day 0 is the spring equinox. */
  dayOfYear: number;
  /** 0 spring, 1 summer, 2 autumn, 3 winter. */
  season: number;
  seasonName: SeasonName;
  /** Day within the current season, 0-based. */
  dayOfSeason: number;
}

export function seasonOfDay(dayOfYear: number): number {
  return Math.min(SEASONS_PER_YEAR - 1, Math.floor(dayOfYear / SEASON_LENGTH_D));
}

/** First day-of-year of a season (integer, rounded up so that day 91 is the first day of summer). */
export function seasonStartDay(season: number): number {
  return Math.ceil(season * SEASON_LENGTH_D);
}

export function calendarView(tick: number): CalendarView {
  const year = Math.floor(tick / DAYS_PER_YEAR);
  const dayOfYear = tick - year * DAYS_PER_YEAR;
  const season = seasonOfDay(dayOfYear);
  return {
    tick,
    year,
    dayOfYear,
    season,
    seasonName: SEASON_NAMES[season],
    dayOfSeason: dayOfYear - seasonStartDay(season),
  };
}

/** Tick at which the next season begins (strictly after `tick`). */
export function nextSeasonStartTick(tick: number): number {
  const { year, season } = calendarView(tick);
  if (season === SEASONS_PER_YEAR - 1) return (year + 1) * DAYS_PER_YEAR;
  return year * DAYS_PER_YEAR + seasonStartDay(season + 1);
}

/** Tick at which the next year begins (strictly after `tick`). */
export function nextYearStartTick(tick: number): number {
  return (Math.floor(tick / DAYS_PER_YEAR) + 1) * DAYS_PER_YEAR;
}

export function isSeasonStart(tick: number): boolean {
  const v = calendarView(tick);
  return v.dayOfYear === seasonStartDay(v.season);
}

export function isYearStart(tick: number): boolean {
  return tick % DAYS_PER_YEAR === 0;
}

/**
 * Astronomical day length (h) from latitude and day of year, using the solar declination
 * approximation of Cooper (1969). Day 0 of the simulated year is the spring equinox, which is
 * day 79 of the calendar year.
 */
export function dayLength_h(latitude_deg: number, dayOfYear: number): number {
  const calendarDoy = (dayOfYear + 79) % 365;
  const decl = (23.44 * Math.PI / 180) * Math.sin((2 * Math.PI * (284 + calendarDoy)) / 365);
  const lat = latitude_deg * Math.PI / 180;
  const x = -Math.tan(lat) * Math.tan(decl);
  if (x >= 1) return 0;
  if (x <= -1) return 24;
  return (24 / Math.PI) * Math.acos(x);
}

export function formatDate(tick: number): string {
  const v = calendarView(tick);
  return `Year ${v.year + 1}, ${v.seasonName} day ${v.dayOfSeason + 1} (tick ${tick})`;
}
