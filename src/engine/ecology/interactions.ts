/**
 * Plant interaction modules (stage 5). Each module is optional: its strength in
 * `params.interactions` scales it from 0 (off) upward. None of them picks a winner; they change
 * the conditions individual plants experience, and community outcomes follow.
 *
 * Facilitation [E mechanism; A form]. Nurse plants: taller cover reduces evaporative demand and soil
 * drying for the small plants beneath it, and the benefit grows with abiotic stress (stress-gradient
 * hypothesis; Bertness & Callaway 1994; Brooker et al. 2008, J. Ecol. 96:18). Implemented as a
 * reduction of the water deficit of plants shorter than 0.5 m that have taller leaf area above
 * them in the cell or side shade from neighbouring tall plants: waterF += strength x 0.6 x cover x
 * (1 - waterF), cover = 1 - exp(-(LAI above + side shade)). The cost of the same cover, shading,
 * is already in the light model, so whether a nurse helps or harms is an outcome.
 *
 * Mycorrhizal feedback [E mechanism; A form]. Most vascular plants form mycorrhizas (Brundrett &
 * Tedersoo 2018, New Phytol. 220:1108); the fungus improves P and N uptake and receives roughly
 * 4 to 20% of the host's fixed carbon (Smith & Read 2008, Mycorrhizal Symbiosis). Here rooted
 * free-living sporophytes get nutrient factor x (1 + strength x 0.8 x inoculum x (1 - soil
 * nutrients)) and pay strength x 0.15 x inoculum of their gross photosynthesis. Inoculum builds
 * up under hosts (live rooted biomass and the unsimulated overstory) and decays slowly without them
 * (plant-soil feedback; Bever et al. 1997). Bryophytes are not treated as mycorrhizal here, although
 * many liverworts and hornworts host fungal symbionts (Field & Pressel 2018) [A].
 *
 * Soil pathogens, conspecific negative density dependence [E: Janzen 1970; Connell 1971; Comita et
 * al. 2014 meta-analysis, J. Ecol. 102:845; Bagchi et al. 2014, Nature 506:85]. Seedlings and
 * juveniles (free-living sporophytes under 0.5 m) carry an extra daily hazard = strength x 0.003 x
 * A / (A + 20) x exp(-0.25 x defense) x (0.5 + moisture), where A is the biomass (gC) of
 * conspecific (same template) reproductive-size plants in the 3 x 3 neighbourhood. Wet soil favours
 * damping-off fungi and oomycetes.
 *
 * Seed and spore predation [E: Crawley 2000 in Seeds, ch. 7; Hulme 1998]. Unsimulated granivores
 * (rodents, insects) and soil microbes remove seeds in the soil bank at daily probability strength x
 * 0.0015 x D / (D + 10), D = seeds in the 3 x 3 neighbourhood (predators are attracted to seed
 * concentrations), and spore and gemma banks lose an extra strength x 0.0005 of their units per day.
 *
 * Decomposers: `decomposers` scales litter decomposition and organic-matter mineralization in the
 * soil processes (geology.ts), so nutrient return is a decomposer service, not an automatic refill.
 */
import type { Ctx } from '../core/context';
import type { Individual } from '../core/types';
import type { StageDef } from '../lifecycles/types';
import { SUBSTRATE } from '../core/types';
import { stageDef, kill } from '../organisms/individual';
import { soilMoistureFraction } from '../environment/world';
import { count } from '../core/events';

export interface InteractionEffects {
  /** Share of the water deficit removed by nurse cover (0..1). */
  waterBonus: number;
  /** Multiplier on the nutrient factor from mycorrhizas. */
  nutrientMult: number;
  /** Share of gross photosynthesis passed to mycorrhizal fungi. */
  carbonCost: number;
}

const NONE: InteractionEffects = { waterBonus: 0, nutrientMult: 1, carbonCost: 0 };

/** Effects of facilitation and mycorrhizas on one free-living individual today. */
export function interactionEffects(ctx: Ctx, ind: Individual, sd: StageDef, rooted: boolean, laiAbove: number): InteractionEffects {
  const p = ctx.state.params.interactions;
  if (!p) return NONE;
  const L = ctx.state.world.layers;
  let waterBonus = 0, nutrientMult = 1, carbonCost = 0;
  if (p.facilitation > 0 && ind.size.height_m < 0.5) {
    const cover = 1 - Math.exp(-(laiAbove + L.sideShade[ind.cell]));
    waterBonus = Math.min(0.9, p.facilitation * 0.6 * cover);
  }
  if (p.mycorrhizalFeedback > 0 && rooted && sd.phase === 'sporophyte') {
    const inoc = L.mycorrhiza[ind.cell];
    nutrientMult = 1 + p.mycorrhizalFeedback * 0.8 * inoc * Math.max(0, 1 - L.soilNutrients[ind.cell]);
    carbonCost = Math.min(0.3, p.mycorrhizalFeedback * 0.15 * inoc);
  }
  return { waterBonus, nutrientMult, carbonCost };
}

/** Mycorrhizal inoculum dynamics (fields phase, daily). */
export function updateMycorrhiza(ctx: Ctx): void {
  const s = ctx.state;
  const strength = s.params.interactions?.mycorrhizalFeedback ?? 0;
  if (strength <= 0) return;
  const L = s.world.layers;
  const cellArea = s.world.cellSize_m ** 2;
  const n = L.mycorrhiza.length;
  const host = new Float64Array(n);
  for (const ind of s.individuals) {
    if (!ind.alive || ind.phase !== 'sporophyte') continue;
    const sd = stageDef(ctx, ind);
    if (sd.lifestyle !== 'freeLiving' || ctx.templates[ind.templateId].clade === 'bryophyte') continue;
    host[ind.cell] += ind.size.biomass_gC * ind.size.rootFraction;
  }
  for (let c = 0; c < n; c++) {
    const floor = L.substrate[c] === SUBSTRATE.rock ? 0.02 : 0.1;
    // Host cover: live roots (saturating at 10 gC root m-2) or the unsimulated overstory.
    const cover = Math.max(1 - Math.exp(-host[c] / cellArea / 10), 1 - L.canopyOpenness[c]);
    let m = L.mycorrhiza[c];
    m += strength * (0.004 * cover * (1 - m) - 0.0004 * (1 - cover) * (m - floor));
    L.mycorrhiza[c] = Math.round(Math.max(0, Math.min(1, m)) * 1e5) / 1e5 || 0;
  }
}

/**
 * Conspecific adult biomass (gC) per template in each cell, for the pathogen hazard; built once
 * per mortality phase.
 */
export function adultBiomassIndex(ctx: Ctx): Map<string, Map<number, number>> {
  const out = new Map<string, Map<number, number>>();
  for (const [cell, members] of ctx.byCell) {
    for (const m of members) {
      if (!m.alive || m.phase !== 'sporophyte' || m.size.height_m < 0.5) continue;
      if (stageDef(ctx, m).lifestyle !== 'freeLiving') continue;
      let t = out.get(m.templateId);
      if (!t) { t = new Map(); out.set(m.templateId, t); }
      t.set(cell, (t.get(cell) ?? 0) + m.size.biomass_gC);
    }
  }
  return out;
}

/** Extra daily hazard from host-specific soil pathogens (0 when the module is off). */
export function pathogenHazard(ctx: Ctx, ind: Individual, sd: StageDef, index: Map<string, Map<number, number>>): number {
  const strength = ctx.state.params.interactions?.pathogens ?? 0;
  if (strength <= 0 || sd.lifestyle !== 'freeLiving' || ind.phase !== 'sporophyte' || ind.size.height_m >= 0.5) return 0;
  const t = index.get(ind.templateId);
  if (!t) return 0;
  const W = ctx.state.world.width, H = ctx.state.world.height;
  const x = ind.cell % W, y = (ind.cell - x) / W;
  let A = 0;
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
    const nx = x + dx, ny = y + dy;
    if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
    A += t.get(ny * W + nx) ?? 0;
  }
  if (A <= 0) return 0;
  const moist = soilMoistureFraction(ctx.state.world, ind.cell);
  return strength * 0.003 * (A / (A + 20)) * Math.exp(-0.25 * (ind.traits.defense ?? 0)) * (0.5 + moist);
}

/** Density-dependent predation of seeds in the soil bank and extra loss of spore and gemma banks (recruitment phase). */
export function seedPredation(ctx: Ctx): void {
  const s = ctx.state;
  const strength = s.params.interactions?.seedPredation ?? 0;
  if (strength <= 0) return;
  const rng = ctx.rng('interactions');
  const seedsPerCell = new Map<number, number>();
  for (const [cell, members] of ctx.byCell) {
    let k = 0;
    for (const m of members) if (m.alive && !m.dispersing && stageDef(ctx, m).lifestyle === 'seed') k++;
    if (k) seedsPerCell.set(cell, k);
  }
  if (seedsPerCell.size) {
    const W = s.world.width, H = s.world.height;
    for (const [cell, members] of ctx.byCell) {
      if (!seedsPerCell.has(cell)) continue;
      const x = cell % W, y = (cell - x) / W;
      let D = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
        D += seedsPerCell.get(ny * W + nx) ?? 0;
      }
      const p = strength * 0.0015 * D / (D + 10);
      for (const m of members) {
        if (!m.alive || m.dispersing || stageDef(ctx, m).lifestyle !== 'seed') continue;
        if (rng.chance(p)) { kill(ctx, m, 'seedPredation'); count(s, 'seedPredation'); }
      }
    }
  }
  const extra = strength * 0.0005;
  for (const c of s.cohorts) {
    if (c.pendingDispersal || c.kind === 'pollen') continue;
    const lost = c.count > 50 ? Math.round(c.count * extra) : rng.poisson(c.count * extra);
    c.count = Math.max(0, c.count - lost);
  }
}
