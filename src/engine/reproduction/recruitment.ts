/**
 * Propagule bank and establishment [A]. Each day every settled cohort loses viability at its
 * template's bank-decay rate (`bankDecay_yr`, default 50% per year for spores, design spec section 9 range 0..1),
 * pollen cohorts expire after their viability period, and the template's `establish` hook
 * germinates units where cues pass. Genotypes are realized at establishment.
 */
import type { Ctx } from '../core/context';
import { count } from '../core/events';
import { seedPredation } from '../ecology/interactions';

const SPORE_BANK_DECAY_PER_YEAR = 0.5;
const POLLEN_VIABILITY_D = 10;

export function recruitmentPhase(ctx: Ctx): void {
  const state = ctx.state;
  seedPredation(ctx);
  const rng = ctx.rng('establishment');
  const dailyByTemplate = new Map<string, number>();
  const daily = (id: keyof typeof ctx.templates) => {
    let d = dailyByTemplate.get(id);
    if (d === undefined) {
      d = 1 - Math.pow(1 - (ctx.tp(id).bankDecay_yr ?? SPORE_BANK_DECAY_PER_YEAR), 1 / 365);
      dailyByTemplate.set(id, d);
    }
    return d;
  };
  for (const c of state.cohorts) {
    if (c.pendingDispersal) continue;
    if (c.kind === 'pollen') {
      const viability = ctx.tp(c.templateId).pollenViability_d ?? POLLEN_VIABILITY_D;
      if (state.tick - c.releasedTick > viability) c.count = 0;
      continue;
    }
    const dd = daily(c.templateId);
    const lost = c.count > 50 ? Math.round(c.count * dd) : rng.poisson(c.count * dd);
    c.count = Math.max(0, c.count - lost);
    ctx.templates[c.templateId].establish?.(ctx, c);
  }
  const before = state.cohorts.length;
  state.cohorts = state.cohorts.filter((c) => c.count >= 1);
  if (state.cohorts.length < before) count(state, 'cohortsExhausted', before - state.cohorts.length);
}
