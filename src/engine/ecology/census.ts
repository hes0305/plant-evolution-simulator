/**
 * Census: counts of living individuals by template and stage, and of propagule units by kind.
 * Population genetics statistics (allele frequencies, heterozygosity, Fst) are Prompt 4.
 */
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
  s.census.push(takeCensus(s));
  const over = s.census.length - s.params.censusLength;
  if (over > 0) s.census.splice(0, over);
}
