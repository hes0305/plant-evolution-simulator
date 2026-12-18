/**
 * Propagule bank and establishment [A]. Each day every settled cohort loses viability at its
 * template's bank-decay rate (default 50% per year for spores, design spec section 9 range 0..1),
 * pollen cohorts expire after their viability period, and the template's `establish` hook
 * germinates units where cues pass. Genotypes are realized at establishment.
 */
import type { Ctx } from '../core/context';
import { count } from '../core/events';

const SPORE_BANK_DECAY_PER_YEAR = 0.5;
const POLLEN_VIABILITY_D = 10;

export function recruitmentPhase(ctx: Ctx): void {
  const state = ctx.state;
  const rng = ctx.rng('establishment');
  const daily = 1 - Math.pow(1 - SPORE_BANK_DECAY_PER_YEAR, 1 / 365);
  for (const c of state.cohorts) {
    if (c.pendingDispersal) continue;
    if (c.kind === 'pollen') {
      const viability = ctx.tp(c.templateId).pollenViability_d ?? POLLEN_VIABILITY_D;
      if (state.tick - c.releasedTick > viability) c.count = 0;
      continue;
    }
    const lost = c.count > 50 ? Math.round(c.count * daily) : rng.poisson(c.count * daily);
    c.count = Math.max(0, c.count - lost);
    ctx.templates[c.templateId].establish?.(ctx, c);
  }
  const before = state.cohorts.length;
  state.cohorts = state.cohorts.filter((c) => c.count >= 1);
  if (state.cohorts.length < before) count(state, 'cohortsExhausted', before - state.cohorts.length);
}
