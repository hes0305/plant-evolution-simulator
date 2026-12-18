/**
 * Mortality [A]. Daily hazard = stage background hazard + stress^2 x 0.05 + starvation (biomass
 * exhausted) + senescence once the individual has spent longer than maxAge_d in its current stage + frost kill of active tissue below the
 * stage's frost threshold. Attached dependants die with their host [E for bryophyte sporophytes].
 * Endosporic gametophytes die when their spore reserves are spent.
 */
import type { Ctx } from '../core/context';
import { daysInStage, kill, stageDef } from '../organisms/individual';

export function mortalityPhase(ctx: Ctx): void {
  const rng = ctx.rng('mortality');
  const w = ctx.state.weather;
  for (const ind of ctx.state.individuals) {
    if (!ind.alive) continue;
    const sd = stageDef(ctx, ind);
    const ph = sd.physiology;
    if (sd.lifestyle === 'endosporic' && ind.resources.carbon_gC <= 0 && ind.reproduction.attachedCount === 0) { kill(ctx, ind, 'reservesExhausted'); continue; }
    if (sd.lifestyle !== 'endosporic' && sd.lifestyle !== 'seed' && sd.lifestyle !== 'attached' && ind.size.biomass_gC <= 1e-6) { kill(ctx, ind, 'starvation'); continue; }
    let h = ph.baseHazard_d + ind.health.stress * ind.health.stress * 0.05;
    if (daysInStage(ctx, ind) > ph.maxAge_d) h += 0.02;
    if (!ind.health.dormant && w.tmin_C < ph.frostKill_C) h += 0.3;
    if (rng.chance(h)) {
      const cause = !ind.health.dormant && w.tmin_C < ph.frostKill_C ? 'frost'
        : daysInStage(ctx, ind) > ph.maxAge_d ? 'senescence'
        : ind.health.stress > 0.3 ? 'stress' : 'background';
      kill(ctx, ind, cause);
    }
  }
}

/** Kills dependants whose host has died, repeatedly until stable. */
export function killOrphans(ctx: Ctx): void {
  let changed = true;
  while (changed) {
    changed = false;
    for (const ind of ctx.state.individuals) {
      if (!ind.alive || ind.hostId === null) continue;
      const host = ctx.byId.get(ind.hostId);
      if (!host || !host.alive) {
        // A young sporophyte that is already independent has hostId cleared, so this only hits dependants.
        kill(ctx, ind, 'hostDied');
        changed = true;
      }
    }
  }
}
