/**
 * Census: counts of living individuals by template and stage, and of propagule units by kind.
 * Each census also records population-genetics statistics per lineage (speciation/popgen.ts) and
 * each lineage's realized niche (ecology/niche.ts).
 */
import { popGenStats } from '../speciation/popgen';
import { realizedNiches } from './niche';
import { demographyCensus, demographyEvents } from './demography';
import type { Ctx } from '../core/context';
import type { CensusRecord, SimState } from '../core/types';

export function takeCensus(state: SimState): CensusRecord {
  const byStage: CensusRecord['byStage'] = {};
  for (const ind of state.individuals) {
    if (!ind.alive) continue;
    const t = (byStage[ind.templateId] ??= {});
    t[ind.stage] = (t[ind.stage] ?? 0) + 1;
  }
  const propagules: CensusRecord['propagules'] = {};
  for (const c of state.cohorts) {
    const t = (propagules[c.templateId] ??= {});
    t[c.kind] = (t[c.kind] ?? 0) + c.count;
  }
  return { tick: state.tick, byStage, propagules, totalIndividuals: state.individuals.length };
}

export function censusPhase(ctx: Ctx): void {
  const s = ctx.state;
  const rec = takeCensus(s);
  const last = s.census[s.census.length - 1];
  rec.genetics = popGenStats(s, s.census.map((c) => c.genetics ?? {}), last ? last.tick : -1);
  rec.niches = realizedNiches(s);
  rec.demography = demographyCensus(s, s.census);
  demographyEvents(ctx, rec.demography, s.census);
  if (s.animals.length || Object.values(s.params.animals).some((v) => v > 0)) {
    const a: Record<string, number> = { pollinator: 0, grazer: 0, frugivore: 0 };
    for (const x of s.animals) a[x.species]++;
    rec.animals = a;
  }
  s.census.push(rec);
  const over = s.census.length - s.params.censusLength;
  if (over > 0) s.census.splice(0, over);
}
