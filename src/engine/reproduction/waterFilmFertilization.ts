/**
 * Fertilization by flagellated sperm swimming through an external water film: bryophytes,
 * lycophytes and ferns [E]. This is not pollination and not hydrophily, and the function refuses
 * any template whose male gametes are delivered by a pollen tube.
 *
 * Modeled [A]: sperm transfer happens only within one 1 m cell (the default sperm kernel mean is
 * about 5 cm, design spec section 9), only on days when the cell's film index and duration pass
 * the thresholds. Each receptive female's daily chance is 1 - exp(-0.8 x number of sperm sources)
 * x film index. Gametes are made by mitosis from the gametophyte genomes (no meiosis here); the
 * zygote's ploidy is the sum of the two gametophytes' ploidies. Templates with subterranean
 * gametophytes declare fertilizationWater 'soilWater': their sperm swim in wet soil (soil moisture
 * fraction >= soilWaterFertilization) instead of a surface film.
 */
import type { Ctx } from '../core/context';
import type { Individual } from '../core/types';
import { mitoticCopy, syngamy } from '../genetics/genome';
import { count } from '../core/events';
import { soilMoistureFraction } from '../environment/world';

const MITOTIC_RATE = 1e-5;

export function assertWaterFilmLineage(ctx: Ctx, ind: Individual): void {
  const tpl = ctx.templates[ind.templateId];
  if (tpl.seedHabit || tpl.maleGameteDelivery !== 'waterFilmSperm') {
    throw new Error(`${tpl.id} does not use water-film sperm; it cannot be fertilized by the water-film route`);
  }
}

export function waterFilmFertilizationPhase(ctx: Ctx): void {
  const { state } = ctx;
  const L = state.world.layers;
  const p = state.params;
  const rngG = ctx.rng('gametes');
  const rngOrder = ctx.rng('order');
  const cells = [...ctx.byCell.keys()].sort((a, b) => a - b);
  for (const cell of cells) {
    const film = L.film[cell];
    const filmOk = film >= p.filmThreshold && L.filmHours[cell] >= p.filmMinHours;
    // Subterranean gametophytes (clubmoss) need wet soil instead of a surface film [A].
    const soilM = soilMoistureFraction(state.world, cell);
    const soilOk = L.substrate[cell] === 0 && soilM >= p.soilWaterFertilization;
    const members = ctx.byCell.get(cell)!;
    for (const tplId of Object.keys(ctx.templates) as (keyof typeof ctx.templates)[]) {
      const tpl = ctx.templates[tplId];
      if (tpl.maleGameteDelivery !== 'waterFilmSperm' || !tpl.isReceptiveFemale || !tpl.isSpermSource || !tpl.onSyngamy) continue;
      const females = members.filter((m) => m.alive && m.templateId === tplId && tpl.isReceptiveFemale!(ctx, m));
      if (females.length === 0) continue;
      const soilWater = tpl.fertilizationWater === 'soilWater';
      const waterOk = soilWater ? soilOk : filmOk;
      const waterIndex = soilWater ? Math.min(1, soilM) : film;
      if (!waterOk) {
        count(state, `fertilizationBlockedNoFilm:${tplId}`, females.length);
        continue;
      }
      const sources = members.filter((m) => m.alive && m.templateId === tplId && tpl.isSpermSource!(ctx, m));
      if (sources.length === 0) {
        count(state, `fertilizationNoMale:${tplId}`, females.length);
        continue;
      }
      rngOrder.shuffle(females);
      for (const mother of females) {
        assertWaterFilmLineage(ctx, mother);
        const pFert = (1 - Math.exp(-0.8 * sources.length)) * waterIndex;
        if (!rngG.chance(pFert)) continue;
        const father = rngG.pick(sources);
        const egg = mitoticCopy(mother.genome, rngG, MITOTIC_RATE, p.mutationEffectSD);
        const sperm = mitoticCopy(father.genome, rngG, MITOTIC_RATE, p.mutationEffectSD);
        const zygote = syngamy(egg, sperm);
        if (zygote.sets.length !== mother.ploidy + father.ploidy) throw new Error('syngamy ploidy error');
        count(state, `syngamy:${tplId}`);
        if (father.id === mother.id) count(state, `intragametophyticSelfing:${tplId}`);
        tpl.onSyngamy!(ctx, mother, father, zygote);
      }
    }
  }
}
