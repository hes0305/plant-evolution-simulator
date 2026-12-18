/**
 * Mortality [A]. Daily hazard (background scaled by the defense trait) = stage background hazard + stress^2 x 0.05 + starvation (biomass
 * exhausted) + senescence once the individual has spent longer than maxAge_d in its current stage + frost kill of active tissue below the
 * stage's frost threshold. Attached dependants die with their host [E for bryophyte sporophytes].
 * Endosporic gametophytes die when their spore reserves are spent.
 * Stage 5: host-specific soil pathogens add a conspecific-density hazard to small sporophytes (interactions.ts).
 */
import type { Ctx } from '../core/context';
import { daysInStage, kill, stageDef } from '../organisms/individual';
import { mod } from './development';
import { adultBiomassIndex, pathogenHazard } from './interactions';

export function mortalityPhase(ctx: Ctx): void {
  const rng = ctx.rng('mortality');
  const w = ctx.state.weather;
  const adults = (ctx.state.params.interactions?.pathogens ?? 0) > 0 ? adultBiomassIndex(ctx) : null;
  for (const ind of ctx.state.individuals) {
    if (!ind.alive) continue;
    const sd = stageDef(ctx, ind);
    const ph = sd.physiology;
    if (sd.lifestyle === 'endosporic' && ind.resources.carbon_gC <= 0 && ind.reproduction.attachedCount === 0) { kill(ctx, ind, 'reservesExhausted'); continue; }
    if (sd.lifestyle !== 'endosporic' && sd.lifestyle !== 'seed' && sd.lifestyle !== 'attached' && ind.size.biomass_gC <= 1e-6) { kill(ctx, ind, 'starvation'); continue; }
    // Heritable modifiers: defense lowers background hazard; the senescence module sets the time
    // before senescence (x 1.5 - value); thermal tolerance lowers the frost-kill temperature.
    const t = ind.traits;
    const maxAge = ph.maxAge_d * (1.5 - mod(ind, 'senescence'));
    const frost = ph.frostKill_C - 2 * (t.thermalTolerance ?? 0);
    let h = ph.baseHazard_d * Math.exp(-0.25 * (t.defense ?? 0)) + ind.health.stress * ind.health.stress * 0.05;
    const old = daysInStage(ctx, ind) > maxAge;
    if (old) h += 0.02;
    const path = adults ? pathogenHazard(ctx, ind, sd, adults) : 0;
    h += path;
    const frozen = !ind.health.dormant && w.tmin_C + ctx.state.world.layers.tempOffset_C[ind.cell] < frost;
    if (frozen) h += 0.3;
    if (rng.chance(h)) {
      const cause = frozen ? 'frost'
        : old ? 'senescence'
        : path > ph.baseHazard_d && rng.chance(path / h) ? 'pathogen'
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
