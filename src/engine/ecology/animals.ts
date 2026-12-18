/**
 * Animal agents (stage 5) [A]. Animals are included only to carry plant interactions: pollination,
 * herbivory, seed dispersal and seed predation. Each agent has an energy budget (kJ), a daily
 * maintenance cost, a feeding rule, a movement rule, reproduction when well fed in its breeding
 * season, and death by starvation, old age or background hazard (predation, accidents). Animal
 * populations are open: when a species falls below a tenth of its starting number, immigrants
 * arrive at the map edge at a low rate, so a species can recolonize but is not guaranteed.
 * Evolution is not modelled for animals; the evolutionary focus stays on plants.
 *
 * Pollinators (solitary-bee-like): active on warm, dry growing-season days while flowers are open
 * somewhere on the map (emergence cued by bloom), in diapause otherwise. Each active bee chooses,
 * among ten cells within 8 cells, the one with the most open
 * animal-pollinated flowers (seed plants with pollinationVector 'animal' in bloom), and makes up
 * to 20 flower visits spread over the flowers of that cell and its neighbours, gaining 0.06 kJ per
 * visit. While any pollinator agent exists, the pollinator field used by animal pollination
 * (reproduction/seedPlants.ts) is set from these visits: realized visits per flower / 3. So seed
 * set depends on flowers attracting and feeding pollinators (a mutualism with feedbacks), instead
 * of on the abiotic activity field of stages 1 to 4.
 *
 * Grazers (vole-sized rodents, suited to 1 m cells): eat up to 6 gC of plant tissue per day from
 * free-living sporophytes under 2 m in their cell and its neighbours, preferring palatable plants
 * (palatability = exp(-0.5 x defense); bryophytes are not eaten), taking at most 40% of a plant per
 * day; plants reduced below 0.02 gC die. Energy gained 44 kJ per gC x 0.5 assimilation; cost 80 kJ
 * per day (field metabolic rate of a 30-40 g rodent; Nagy 1987, Ecol. Monogr. 57:111). Half of the eaten N
 * returns to the soil as dung and urine where the grazer is; the carbon leaves the plant system
 * (respired or exported). They move toward palatable biomass within 3 cells.
 *
 * Frugivores (thrush-like migratory birds, present from day 90 to 300): background diet (insects, fruit outside the model) covers 95%
 * of their 60 kJ daily cost; fleshy fruits of the model's plants (perennial herb berries, ginkgo
 * and cycad seeds with fleshy coats) add 3 kJ each, up to 15 a day, taken from settled seeds under
 * 90 days old within 2 cells. Each swallowed seed is destroyed with probability 0.25 (seed
 * predation) or carried in the gut and dropped the next day where the bird has moved (up to 8
 * cells), preferring perches: cells with tall plants or overstory (directed dispersal; Wenny 2001,
 * Evol. Ecol. Res. 3:51; gut passage generally does not harm, and often aids, germination: Traveset
 * 1998). Seeds dropped on water or barriers die.
 */
import type { Ctx } from '../core/context';
import type { Animal, AnimalSpecies, Individual } from '../core/types';
import { WATER } from '../core/types';
import { kill, stageDef, freeSlots } from '../organisms/individual';
import { logEvent, count } from '../core/events';
import { ledgerNow, mapArea, CN_PLANT, N_REF_G } from './ledger';

export interface AnimalSpec {
  label: string;
  maxEnergy_kJ: number;
  birthEnergy_kJ: number;
  reproThreshold_kJ: number;
  /** Energy the parent spends per offspring. */
  reproCost_kJ: number;
  cost_kJ_d: number;
  /** Maximum active days. */
  maxActiveDays: number;
  hazard_d: number;
  moveRadius: number;
  breedingFirstDay: number;
  breedingLastDay: number;
}

export const ANIMAL_SPECS: Record<AnimalSpecies, AnimalSpec> = {
  pollinator: { label: 'Solitary bee (pollinator)', maxEnergy_kJ: 12, birthEnergy_kJ: 5, reproThreshold_kJ: 9, reproCost_kJ: 4, cost_kJ_d: 0.3, maxActiveDays: 60, hazard_d: 0.01, moveRadius: 8, breedingFirstDay: 100, breedingLastDay: 240 },
  grazer: { label: 'Grazing rodent (vole-sized)', maxEnergy_kJ: 400, birthEnergy_kJ: 120, reproThreshold_kJ: 330, reproCost_kJ: 150, cost_kJ_d: 80, maxActiveDays: 500, hazard_d: 0.004, moveRadius: 3, breedingFirstDay: 60, breedingLastDay: 270 },
  frugivore: { label: 'Fruit-eating bird (seed disperser)', maxEnergy_kJ: 400, birthEnergy_kJ: 150, reproThreshold_kJ: 350, reproCost_kJ: 200, cost_kJ_d: 60, maxActiveDays: 1800, hazard_d: 0.0015, moveRadius: 8, breedingFirstDay: 100, breedingLastDay: 200 },
};

/** Templates whose seeds are in fleshy fruits or have fleshy coats eaten by birds. */
export const FLESHY_FRUITED = new Set(['perennialHerb', 'ginkgo', 'cycad']);

const SPECIES: AnimalSpecies[] = ['pollinator', 'grazer', 'frugivore'];

function randomLandCell(ctx: Ctx, edge: boolean): number | null {
  const s = ctx.state;
  const L = s.world.layers;
  const W = s.world.width, H = s.world.height;
  const rng = ctx.rng('animals');
  for (let i = 0; i < 50; i++) {
    let x: number, y: number;
    if (edge) {
      const side = rng.int(4);
      x = side < 2 ? rng.int(W) : side === 2 ? 0 : W - 1;
      y = side >= 2 ? rng.int(H) : side === 0 ? 0 : H - 1;
    } else { x = rng.int(W); y = rng.int(H); }
    const c = y * W + x;
    if (L.water[c] !== WATER.pond && L.water[c] !== WATER.stream && L.barrier[c] !== 1) return c;
  }
  return null;
}

function newAnimal(ctx: Ctx, species: AnimalSpecies, cell: number, energy: number): Animal {
  const a: Animal = { id: ctx.state.nextId++, species, cell, energy_kJ: energy, bornTick: ctx.state.tick, activeDays: 0, gut: [] };
  ctx.state.animals.push(a);
  count(ctx.state, `animalBorn:${species}`);
  return a;
}

/** Places the starting animals (createSimulation and the params editor). */
export function seedAnimals(ctx: Ctx): void {
  const s = ctx.state;
  for (const sp of SPECIES) {
    const want = Math.max(0, Math.floor(s.params.animals?.[`${sp}s` as 'pollinators'] ?? 0));
    const have = s.animals.filter((a) => a.species === sp).length;
    for (let i = have; i < want; i++) {
      const c = randomLandCell(ctx, false);
      if (c !== null) newAnimal(ctx, sp, c, ANIMAL_SPECS[sp].birthEnergy_kJ * 1.5);
    }
  }
}

function inBloom(ctx: Ctx, m: Individual): boolean {
  const tpl = ctx.templates[m.templateId];
  if (tpl.pollinationVector !== 'animal' || !m.alive) return false;
  if (m.stage === 'flowering') return true;
  if (m.stage !== 'adult' || !m.reproduction.organsInitiated) return false;
  const win = ctx.tp(m.templateId).pollinationWindow_d ?? 25;
  return ctx.state.tick - m.reproduction.lastReleaseTick <= win;
}

function neighbours(ctx: Ctx, cell: number, r: number, out: number[] = []): number[] {
  const W = ctx.state.world.width, H = ctx.state.world.height;
  const x = cell % W, y = (cell - x) / W;
  out.length = 0;
  for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
    const nx = x + dx, ny = y + dy;
    if (nx >= 0 && ny >= 0 && nx < W && ny < H) out.push(ny * W + nx);
  }
  return out;
}

/** Chooses among `k` random cells within `r` (plus the current one) the best by `score`, ties to the first drawn. */
function chooseCell(ctx: Ctx, a: Animal, r: number, k: number, score: (c: number) => number): number {
  const rng = ctx.rng('animals');
  const W = ctx.state.world.width, H = ctx.state.world.height;
  const L = ctx.state.world.layers;
  const x = a.cell % W, y = (a.cell - x) / W;
  let best = a.cell, bestScore = score(a.cell) + rng.next() * 1e-3;
  for (let i = 0; i < k; i++) {
    const nx = Math.min(W - 1, Math.max(0, x + rng.int(2 * r + 1) - r));
    const ny = Math.min(H - 1, Math.max(0, y + rng.int(2 * r + 1) - r));
    const c = ny * W + nx;
    if (L.barrier[c] === 1) continue;
    const sc = score(c) + rng.next() * 1e-3;
    if (sc > bestScore) { best = c; bestScore = sc; }
  }
  return best;
}

const palatable = (ctx: Ctx, m: Individual) => {
  if (!m.alive || m.phase !== 'sporophyte' || m.size.height_m >= 2) return 0;
  if (ctx.templates[m.templateId].clade === 'bryophyte') return 0;
  if (stageDef(ctx, m).lifestyle !== 'freeLiving') return 0;
  return Math.exp(-0.5 * (m.traits.defense ?? 0));
};

export function animalPhase(ctx: Ctx): void {
  const s = ctx.state;
  const anyParam = s.params.animals && (s.params.animals.pollinators > 0 || s.params.animals.grazers > 0 || s.params.animals.frugivores > 0);
  if (!s.animals.length && !anyParam) return;
  const rng = ctx.rng('animals');
  const L = s.world.layers;
  const doy = ctx.cal.dayOfYear;
  const t = s.weather.tmean_C;
  const area = s.world.cellSize_m ** 2;
  const mapA = mapArea(s);
  const ledger = ledgerNow(s);
  const buf: number[] = [];

  // Flowers per cell for pollinators (only computed when bees exist).
  const bees = s.animals.filter((a) => a.species === 'pollinator');
  let beesActive = false;
  if (bees.length) {
    const flowers = new Map<number, number>();
    for (const [cell, members] of ctx.byCell) {
      let f = 0;
      for (const m of members) if (inBloom(ctx, m)) f++;
      if (f) flowers.set(cell, f);
    }
    const visits = new Map<number, number>();
    beesActive = t >= 10 && !s.weather.wet && doy >= 60 && doy <= 280 && flowers.size > 0;
    // Emergence is cued by bloom: bees are active on warm, dry growing-season days when flowers are open somewhere.
    for (const a of bees) {
      if (!beesActive) continue; // diapause: no cost, no ageing
      a.activeDays++;
      a.energy_kJ -= ANIMAL_SPECS.pollinator.cost_kJ_d;
      a.cell = chooseCell(ctx, a, ANIMAL_SPECS.pollinator.moveRadius, 10, (c) => {
        let f = 0;
        for (const n of neighbours(ctx, c, 1, buf)) f += flowers.get(n) ?? 0;
        return f;
      });
      const near = neighbours(ctx, a.cell, 1, buf).filter((c) => flowers.has(c));
      const total = near.reduce((acc, c) => acc + flowers.get(c)!, 0);
      if (total > 0) {
        const v = Math.min(20, total * 4);
        for (const c of near) visits.set(c, (visits.get(c) ?? 0) + (v * flowers.get(c)!) / total);
        a.energy_kJ = Math.min(ANIMAL_SPECS.pollinator.maxEnergy_kJ, a.energy_kJ + v * 0.06);
      }
    }
    // The pollinator field becomes realized visits per flower / 3 (the templates' base visit rate).
    for (let c = 0; c < L.pollinators.length; c++) {
      const f = flowers.get(c);
      L.pollinators[c] = f ? Math.min(2, Math.round(((visits.get(c) ?? 0) / f / 3) * 1000) / 1000) : 0;
    }
  }

  const dungN = new Map<number, number>();
  let grazedC = 0;
  const born: [AnimalSpecies, number, number][] = [];
  for (const a of s.animals) {
    const spec = ANIMAL_SPECS[a.species];
    if (a.species === 'grazer') {
      a.activeDays++;
      a.energy_kJ -= spec.cost_kJ_d;
      a.cell = chooseCell(ctx, a, spec.moveRadius, 5, (c) => {
        let b = 0;
        for (const m of ctx.byCell.get(c) ?? []) { const p = palatable(ctx, m); if (p) b += m.size.biomass_gC * p; }
        return b;
      });
      let want = 6;
      const food: Individual[] = [];
      for (const c of neighbours(ctx, a.cell, 1, buf)) for (const m of ctx.byCell.get(c) ?? []) if (palatable(ctx, m) > 0) food.push(m);
      food.sort((p, q) => palatable(ctx, q) - palatable(ctx, p) || q.size.biomass_gC - p.size.biomass_gC || p.id - q.id);
      for (const m of food) {
        if (want <= 0) break;
        const take = Math.min(want, m.size.biomass_gC * 0.4 * palatable(ctx, m));
        if (take <= 0) continue;
        m.size.biomass_gC = Math.round((m.size.biomass_gC - take) * 1e7) / 1e7 || 0;
        want -= take;
        grazedC += take;
        dungN.set(a.cell, (dungN.get(a.cell) ?? 0) + (take / CN_PLANT) * 0.5);
        a.energy_kJ += take * 44 * 0.5;
        if (m.size.biomass_gC < 0.02) { kill(ctx, m, 'grazedByAnimal'); L.lastDisturbance[m.cell] = s.tick; }
      }
      if (want < 6) count(s, 'grazerMeals');
    } else if (a.species === 'frugivore') {
      if (doy < 90 || doy > 300) continue; // migrated away for the winter: no cost, no ageing
      a.activeDays++;
      a.energy_kJ -= spec.cost_kJ_d * 0.05; // 95% from the background diet
      // Drop yesterday's seeds here.
      if (a.gut.length) {
        const ok = L.water[a.cell] === WATER.none && L.barrier[a.cell] !== 1;
        for (const g of a.gut) {
          const seed = ctx.byId.get(g.seedId);
          if (!seed || !seed.alive) continue;
          if (!ok || freeSlots(ctx, a.cell, 'seed') <= 0) { kill(ctx, seed, 'droppedUnsuitable'); continue; }
          const from = seed.cell;
          if (from !== a.cell) {
            const cc = ctx.counts.get(from); if (cc) cc.seed = Math.max(0, cc.seed - 1);
            const ct = ctx.counts.get(a.cell) ?? { small: 0, large: 0, seed: 0 }; ct.seed++; ctx.counts.set(a.cell, ct);
            seed.cell = a.cell;
            ctx.moved = true;
          }
          count(s, 'seedsDispersedByBirds');
        }
        a.gut = [];
      }
      a.cell = chooseCell(ctx, a, spec.moveRadius, 6, (c) => {
        let f = 0;
        for (const n of neighbours(ctx, c, 1, buf)) for (const m of ctx.byCell.get(n) ?? []) if (m.alive && m.stage === 'seed' && FLESHY_FRUITED.has(m.templateId) && !m.dispersing && s.tick - m.bornTick < 90) f++;
        const perch = 1 - L.canopyOpenness[c] + Math.min(1, L.sideShade[c]);
        return f + 3 * perch;
      });
      let eaten = 0;
      for (const c of neighbours(ctx, a.cell, 2, buf)) {
        for (const m of ctx.byCell.get(c) ?? []) {
          if (eaten >= 15) break;
          if (!m.alive || m.stage !== 'seed' || !FLESHY_FRUITED.has(m.templateId) || m.dispersing || s.tick - m.bornTick >= 90) continue;
          if (a.gut.some((g) => g.seedId === m.id) || s.animals.some((o) => o !== a && o.gut.some((g) => g.seedId === m.id))) continue;
          eaten++;
          a.energy_kJ += 3;
          if (rng.chance(0.25)) { grazedC += m.size.biomass_gC + Math.max(0, m.resources.carbon_gC); m.size.biomass_gC = 0; m.resources.carbon_gC = 0; kill(ctx, m, 'eatenByBird'); count(s, 'seedsDestroyedByBirds'); }
          else a.gut.push({ seedId: m.id, eatenTick: s.tick });
        }
      }
    }
    // Reproduction, death.
    a.energy_kJ = Math.min(spec.maxEnergy_kJ, a.energy_kJ);
    if (a.energy_kJ >= spec.reproThreshold_kJ && doy >= spec.breedingFirstDay && doy <= spec.breedingLastDay) {
      a.energy_kJ -= spec.reproCost_kJ;
      born.push([a.species, a.cell, spec.birthEnergy_kJ]);
    }
  }
  for (const [sp, cell, e] of born) newAnimal(ctx, sp, cell, e);
  const before = new Map<AnimalSpecies, number>();
  for (const a of s.animals) before.set(a.species, (before.get(a.species) ?? 0) + 1);
  s.animals = s.animals.filter((a) => {
    const spec = ANIMAL_SPECS[a.species];
    const dormant = (a.species === 'pollinator' && !beesActive) || (a.species === 'frugivore' && (doy < 90 || doy > 300));
    const dies = a.energy_kJ <= 0 || a.activeDays > spec.maxActiveDays || (!dormant && rng.chance(spec.hazard_d));
    if (dies) {
      count(s, `animalDied:${a.species}:${a.energy_kJ <= 0 ? 'starved' : a.activeDays > spec.maxActiveDays ? 'old' : 'other'}`);
      // Seeds in the gut of a dying bird are lost.
      for (const g of a.gut) { const seed = ctx.byId.get(g.seedId); if (seed?.alive) kill(ctx, seed, 'eatenByBird'); }
    }
    return !dies;
  });
  for (const sp of SPECIES) {
    const had = before.get(sp) ?? 0;
    const now = s.animals.filter((a) => a.species === sp).length;
    // Events are rate-limited to one per species per year so boom-and-bust cycles do not flood the log.
    const key = `animalEventTick:${sp}`;
    const quiet = s.tick - (s.counters[key] ?? -1e9) > 365;
    if (had > 0 && now === 0 && quiet) { logEvent(s, { type: 'animalExtinction', level: 'warning', message: `${ANIMAL_SPECS[sp].label}: none left on the map (immigrants may return)` }); s.counters[key] = s.tick; }
    // Open population: immigrants arrive at the edge while the species is rare.
    const start = s.params.animals?.[`${sp}s` as 'pollinators'] ?? 0;
    if (start > 0 && now < Math.max(1, start / 10) && rng.chance(1 / 30)) {
      const c = randomLandCell(ctx, true);
      if (c !== null) {
        newAnimal(ctx, sp, c, ANIMAL_SPECS[sp].birthEnergy_kJ * 1.5);
        count(s, `animalImmigrant:${sp}`);
        if (now === 0 && s.tick - (s.counters[`animalImmigrationTick:${sp}`] ?? -1e9) > 365) {
          logEvent(s, { type: 'animalImmigration', level: 'info', message: `${ANIMAL_SPECS[sp].label} arrived from outside the map` });
          s.counters[`animalImmigrationTick:${sp}`] = s.tick;
        }
      }
    }
  }
  if (grazedC > 0) ledger.carbon.grazed += grazedC / mapA;
  for (const [c, nG] of dungN) {
    L.nitrogen[c] = Math.min(1, L.nitrogen[c] + nG / area / N_REF_G);
    ledger.nitrogen.mineralized += nG / mapA;
  }
}
