/**
 * Demography, propagule banks and metapopulation occupancy (stage 5).
 *
 * At each census, every lineage gets a DemographyRecord: free-living individuals, births,
 * recruits and deaths since the last census, plants that reproduced, seed and propagule banks,
 * occupied habitat patches, genets and ramets, and the census-to-census ratio lambda. Patch
 * occupancy is compared with the previous census to detect colonizations and local extinctions
 * (metapopulation turnover; Levins 1969, Hanski 1998). Significant outcomes go to the event log:
 * colonization of a patch, local extinction in a patch, recruitment pulses, mass flowering or
 * sporulation ("blooms") and population crashes.
 *
 * A patch counts as occupied while it holds free-living plants or seeds in the soil bank, so an
 * annual that passes the winter as seed is not reported extinct every autumn (seed banks as
 * "temporal dispersal"; spore cohorts are excluded because spore rain reaches nearly every cell).
 *
 * [A] Event detection thresholds are display heuristics, not biology. They compare an interval
 * with the largest value of the previous 12 intervals (about a year), so ordinary seasonal peaks
 * are not flagged: a recruitment pulse is at least 20 recruits and twice that maximum; a bloom (mass
 * flowering, coning or sporulation) is at least 25 plants first reproducing that year and 1.5 times
 * that maximum; a crash is a fall of more than half from at least 40 free-living individuals.
 *
 * Population size is one outcome among several. The UI shows it beside persistence, patch
 * occupancy, genets, genetic diversity and effective size, because a large clone or a short boom
 * is not evolutionary success by itself.
 */
import type { Ctx } from '../core/context';
import type { CensusRecord, DemographyRecord, Individual, SimState } from '../core/types';
import { logEvent, count } from '../core/events';
import { TEMPLATES } from '../lifecycles/registry';

function stageOf(ind: Individual) {
  return TEMPLATES[ind.templateId].stages.find((s) => s.id === ind.stage)!;
}

export function demographyCensus(state: SimState, previous: CensusRecord[]): Record<number, DemographyRecord> {
  const out: Record<number, DemographyRecord> = {};
  const L = state.world.layers;
  const patchSets = new Map<number, Set<number>>();
  const genets = new Map<number, Set<number>>();
  const seedAge = new Map<number, number>();
  const bankSets = new Map<number, Set<number>>();
  const rec = (id: number): DemographyRecord => (out[id] ??= {
    n: 0, births: 0, recruits: 0, deaths: 0, reproducers: 0, colonized: 0, vacated: 0,
    seedBank: 0, propaguleBank: 0, seedBankAge_d: 0, patches: [], bankOnlyPatches: 0, genets: 0, ramets: 0, lambda: null,
  });
  for (const l of state.lineages) if (l.extinctTick === null) rec(l.id);
  for (const ind of state.individuals) {
    if (!ind.alive) continue;
    const sd = stageOf(ind);
    const r = rec(ind.lineageId);
    if (sd.lifestyle === 'seed') {
      r.seedBank++;
      if (!ind.dispersing) {
        let bs = bankSets.get(ind.lineageId);
        if (!bs) { bs = new Set(); bankSets.set(ind.lineageId, bs); }
        bs.add(L.patchId[ind.cell]);
      }
      seedAge.set(ind.lineageId, (seedAge.get(ind.lineageId) ?? 0) + (state.tick - ind.bornTick));
      continue;
    }
    if (sd.lifestyle !== 'freeLiving') continue;
    r.n++;
    let ps = patchSets.get(ind.lineageId);
    if (!ps) { ps = new Set(); patchSets.set(ind.lineageId, ps); }
    ps.add(L.patchId[ind.cell]);
    if (sd.phase === TEMPLATES[ind.templateId].dominantPhase) {
      r.ramets++;
      let g = genets.get(ind.lineageId);
      if (!g) { g = new Set(); genets.set(ind.lineageId, g); }
      g.add(ind.genetId);
    }
  }
  for (const c of state.cohorts) {
    if (c.kind === 'pollen' || c.pendingDispersal) continue;
    rec(c.lineageId).propaguleBank += c.count;
  }
  const last = previous[previous.length - 1]?.demography ?? {};
  for (const [idStr, r] of Object.entries(out)) {
    const id = Number(idStr);
    const dc = state.demoCounts[id];
    if (dc) { r.births = dc.births; r.recruits = dc.recruits; r.deaths = dc.deaths; r.reproducers = dc.reproducers; }
    const live = patchSets.get(id) ?? new Set<number>();
    const all = new Set([...live, ...(bankSets.get(id) ?? [])]);
    r.patches = [...all].sort((a, b) => a - b);
    r.bankOnlyPatches = all.size - live.size;
    r.genets = genets.get(id)?.size ?? 0;
    r.seedBankAge_d = r.seedBank ? Math.round((seedAge.get(id) ?? 0) / r.seedBank) : 0;
    r.propaguleBank = Math.round(r.propaguleBank);
    const prev = last[id];
    r.lambda = prev && prev.n > 0 ? Math.round((r.n / prev.n) * 1000) / 1000 : null;
  }
  state.demoCounts = {};
  return out;
}

const PATCH_LABEL: Record<string, string> = { meadow: 'meadow', woodland: 'woodland', rockOutcrop: 'rock outcrop', wetHollow: 'wet hollow' };

/** Compares patch occupancy and demography with earlier censuses and logs notable outcomes. */
export function demographyEvents(ctx: Ctx, demo: Record<number, DemographyRecord>, previous: CensusRecord[]): void {
  const s = ctx.state;
  const history = previous.slice(-12).map((c) => c.demography ?? {});
  for (const [idStr, r] of Object.entries(demo)) {
    const id = Number(idStr);
    const lin = s.lineages.find((l) => l.id === id);
    if (!lin) continue;
    const name = lin.name;
    const before = s.occupancy[id];
    const now = r.patches;
    if (before) {
      const was = new Set(before);
      const is = new Set(now);
      const gained = now.filter((p) => !was.has(p));
      const lost = before.filter((p) => !is.has(p));
      r.colonized = gained.length;
      r.vacated = lost.length;
      const label = (p: number) => `patch ${p} (${PATCH_LABEL[s.world.patches[p]?.kind] ?? 'patch'})`;
      if (gained.length) {
        count(s, 'colonizations', gained.length);
        logEvent(s, { type: 'colonization', templateId: lin.templateId, level: 'notable',
          message: `${name} colonized ${gained.slice(0, 4).map(label).join(', ')}${gained.length > 4 ? ` and ${gained.length - 4} more` : ''}; now in ${now.length} patch(es)` });
      }
      if (lost.length) {
        count(s, 'localExtinctions', lost.length);
        logEvent(s, { type: 'localExtinction', templateId: lin.templateId, level: now.length === 0 ? 'warning' : 'notable',
          message: `${name} went locally extinct in ${lost.slice(0, 4).map(label).join(', ')}${lost.length > 4 ? ` and ${lost.length - 4} more` : ''}; ${now.length} patch(es) still occupied${now.length === 0 && r.propaguleBank > 0 ? ' (spores remain in the bank)' : ''}` });
      }
    }
    s.occupancy[id] = now;
    const recentMax = (f: (d: DemographyRecord) => number) => {
      if (history.length < 12) return null;
      let m = 0;
      for (const h of history) if (h[id]) m = Math.max(m, f(h[id]));
      return m;
    };
    const mr = recentMax((d) => d.recruits);
    if (mr !== null && r.recruits >= 20 && r.recruits >= 2 * Math.max(1, mr)) {
      logEvent(s, { type: 'recruitmentPulse', templateId: lin.templateId, level: 'notable', message: `Recruitment pulse: ${r.recruits} ${name} recruits this month (largest in the previous year: ${mr})` });
    }
    const mb = recentMax((d) => d.reproducers);
    if (mb !== null && r.reproducers >= 25 && r.reproducers >= 1.5 * Math.max(1, mb)) {
      const what = TEMPLATES[lin.templateId].seedHabit ? (TEMPLATES[lin.templateId].clade === 'angiosperm' ? 'flowering' : 'coning') : 'sporulation';
      logEvent(s, { type: 'bloom', templateId: lin.templateId, level: 'notable', message: `Mass ${what}: ${r.reproducers} ${name} plants reproduced this month (previous-year peak ${mb})` });
    }
    const prev = history[history.length - 1]?.[id];
    if (prev && prev.n >= 40 && r.n < prev.n / 2) {
      logEvent(s, { type: 'crash', templateId: lin.templateId, level: 'warning', message: `${name} fell from ${prev.n} to ${r.n} free-living individuals in one month` });
    }
  }
}
