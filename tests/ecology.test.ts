/**
 * Stage 5 (Prompt 6): individual life histories, propagule banks, population processes,
 * community interactions, animal agents, ecosystem budgets and sandbox tools.
 */
import { describe, it, expect } from 'vitest';
import {
  createSimulation, runTicks, step, stateHash, queueCommand, applyPendingCommands, createContext, defaultParams,
  summarizeLifeHistory, closure, shiftGenome, type SimState, type ScenarioSettings,
} from '../src/engine';
import { expressTraits, randomGenome } from '../src/engine/genetics/genome';
import { Rng, initStream } from '../src/engine/core/rng';
import { interactionEffects } from '../src/engine/ecology/interactions';
import { stageDef } from '../src/engine/organisms/individual';
import { world, counter } from './helpers';

const ALL = { x0: 0, y0: 0, x1: 27, y1: 17 };
const OPEN = { x0: 8, y0: 0, x1: 27, y1: 11 };

/** Shifts every living founder of a template (used to set heritable life-history switches). */
function shiftFounders(s: SimState, templateId: string, shifts: Record<string, number>) {
  for (const ind of s.individuals) {
    if (ind.templateId !== templateId) continue;
    ind.genome = shiftGenome(ind.genome, shifts);
    ind.traits = expressTraits(ind.genome, ind.phase);
  }
}

describe('life histories are heritable strategies, measured from individuals', () => {
  it('default annual herbs live and breed within one year (annual, semelparous)', () => {
    const s = world('lh-annual', [{ templateId: 'annualHerb', count: 40, region: OPEN }]);
    runTicks(s, 365 * 2);
    const l = s.lineages.find((x) => x.templateId === 'annualHerb')!;
    const lh = summarizeLifeHistory(l.lifeHistory)!;
    expect(lh).not.toBeNull();
    expect(lh.semelparousShare).toBeGreaterThan(0.8);
    expect(lh.annualShare).toBeGreaterThan(0.6);
  });

  it('a high vernalization value makes biennials: rosettes overwinter and flower in their second year', () => {
    const s = world('lh-biennial', [{ templateId: 'annualHerb', count: 40, region: OPEN }]);
    shiftFounders(s, 'annualHerb', { vernalization: 4 });
    runTicks(s, 365 * 3);
    expect(counter(s, 'lifeHistory:annualHerb:deferFlowering')).toBeGreaterThan(0);
    expect(counter(s, 'stage:annualHerb:rosette')).toBeGreaterThan(0);
    const l = s.lineages.find((x) => x.templateId === 'annualHerb')!;
    expect(l.lifeHistory.biennial).toBeGreaterThan(0);
  });

  it('a high perennation value makes some plants iteroparous (they survive seed release and breed again)', () => {
    const s = world('lh-perennial', [{ templateId: 'annualHerb', count: 40, region: OPEN }]);
    shiftFounders(s, 'annualHerb', { perennation: 4 });
    runTicks(s, 365 * 4);
    expect(counter(s, 'lifeHistory:annualHerb:perennation')).toBeGreaterThan(0);
    const l = s.lineages.find((x) => x.templateId === 'annualHerb')!;
    const living = s.individuals.filter((i) => i.templateId === 'annualHerb' && i.reproduction.seasonsReproduced >= 2);
    expect(l.lifeHistory.iteroparous + living.length).toBeGreaterThan(0);
  });

  it('perennial herbs spread by runners: ramets share a genet and are clonal births', () => {
    const s = world('runners', [{ templateId: 'perennialHerb', count: 25, region: OPEN }]);
    runTicks(s, 365 * 2);
    expect(counter(s, 'runner:perennialHerb')).toBeGreaterThan(0);
    const l = s.lineages.find((x) => x.templateId === 'perennialHerb')!;
    expect(l.lifeHistory.clonalBirths).toBeGreaterThan(0);
    const clones = s.individuals.filter((i) => i.templateId === 'perennialHerb' && i.originEvent === 'clonal');
    for (const c of clones) {
      expect(c.genetId).not.toBe(c.id);
      const mother = s.individuals.find((i) => i.id === c.motherId);
      if (mother) expect(c.genetId).toBe(mother.genetId);
    }
    const d = s.census[s.census.length - 1].demography![l.id];
    expect(d.genets).toBeLessThan(d.ramets);
  });
});

describe('propagule banks and demography', () => {
  it('census records births, recruits, deaths, banks and patch occupancy per lineage; annuals persist in the seed bank over winter', () => {
    const s = world('demo-bank', [{ templateId: 'annualHerb', count: 40, region: OPEN }, { templateId: 'fern', count: 14, region: ALL }]);
    runTicks(s, 365 + 330); // late in year two: herbs have died back to seeds
    const c = s.census[s.census.length - 1];
    const herb = s.lineages.find((x) => x.templateId === 'annualHerb')!;
    const d = c.demography![herb.id];
    expect(d.seedBank).toBeGreaterThan(0);
    expect(d.seedBankAge_d).toBeGreaterThan(0);
    expect(d.patches.length).toBeGreaterThan(0); // seeds hold patches
    const fern = s.lineages.find((x) => x.templateId === 'fern')!;
    expect(c.demography![fern.id].propaguleBank).toBeGreaterThan(0);
    // Totals over the run are consistent with the counters (births are all non-founder births).
    const births = s.census.reduce((a, r) => a + (r.demography?.[herb.id]?.births ?? 0), 0);
    expect(births).toBeGreaterThan(0);
    expect(births).toBeLessThanOrEqual(counter(s, 'born:annualHerb:seed'));
  });

  it('logs colonization of new patches and local extinction as metapopulation events', () => {
    const s = world('metapop', [{ templateId: 'moss', count: 20, region: { x0: 0, y0: 12, x1: 6, y1: 17 } }, { templateId: 'annualHerb', count: 30, region: OPEN }]);
    runTicks(s, 365 * 3);
    const types = new Set(s.events.map((e) => e.type));
    expect(types.has('colonization') || types.has('localExtinction')).toBe(true);
    expect(counter(s, 'colonizations') + counter(s, 'localExtinctions')).toBeGreaterThan(0);
  });
});

describe('community interaction modules', () => {
  it('soil pathogens kill seedlings near conspecific adults only when switched on', () => {
    const on = world('path-on', [{ templateId: 'conifer', count: 30, region: ALL }], (p) => { p.interactions.pathogens = 3; });
    const off = world('path-on', [{ templateId: 'conifer', count: 30, region: ALL }], (p) => { p.interactions.pathogens = 0; });
    runTicks(on, 365 * 3);
    runTicks(off, 365 * 3);
    expect(counter(on, 'death:conifer:pathogen')).toBeGreaterThan(0);
    expect(counter(off, 'death:conifer:pathogen')).toBe(0);
  });

  it('seed predation removes seeds from the soil bank when on', () => {
    const on = world('sp-on', [{ templateId: 'annualHerb', count: 40, region: OPEN }], (p) => { p.interactions.seedPredation = 3; });
    const off = world('sp-on', [{ templateId: 'annualHerb', count: 40, region: OPEN }], (p) => { p.interactions.seedPredation = 0; });
    runTicks(on, 365 * 2);
    runTicks(off, 365 * 2);
    expect(counter(on, 'seedPredation')).toBeGreaterThan(0);
    expect(counter(off, 'seedPredation')).toBe(0);
  });

  it('facilitation eases water stress only for small plants under cover; mycorrhizas add uptake at a carbon cost', () => {
    const s = world('fac', [{ templateId: 'conifer', count: 6, region: ALL }]);
    const ctx = createContext(s);
    const ind = s.individuals.find((i) => i.stage === 'adult')!;
    const sd = stageDef(ctx, ind);
    const small = { ...ind, size: { ...ind.size, height_m: 0.1 } };
    expect(interactionEffects(ctx, small, sd, true, 2).waterBonus).toBeGreaterThan(0);
    expect(interactionEffects(ctx, small, sd, true, 0).waterBonus).toBeLessThanOrEqual(interactionEffects(ctx, small, sd, true, 2).waterBonus);
    expect(interactionEffects(ctx, ind, sd, true, 2).waterBonus).toBe(0); // tall adult: no nurse effect
    s.world.layers.mycorrhiza[ind.cell] = 0.8;
    const fx = interactionEffects(ctx, ind, sd, true, 0);
    expect(fx.nutrientMult).toBeGreaterThan(1);
    expect(fx.carbonCost).toBeGreaterThan(0);
    s.params.interactions.mycorrhizalFeedback = 0;
    expect(interactionEffects(ctx, ind, sd, true, 0).carbonCost).toBe(0);
  });

  it('mycorrhizal inoculum builds up under host plants when the feedback is on', () => {
    const s = world('myc', [{ templateId: 'conifer', count: 40, region: ALL }]);
    s.world.layers.mycorrhiza.fill(0.05);
    s.world.layers.canopyOpenness.fill(1);
    const hostCells = new Set(s.individuals.map((i) => i.cell));
    runTicks(s, 200);
    const L = s.world.layers;
    const mean = (cells: number[]) => cells.reduce((a, c) => a + L.mycorrhiza[c], 0) / cells.length;
    const host = [...hostCells];
    const other = [...Array(L.mycorrhiza.length).keys()].filter((c) => !hostCells.has(c));
    expect(mean(host)).toBeGreaterThan(mean(other));
  });
});

describe('animal agents', () => {
  it('bees fed by flowers set the pollinator field and pollinate; they have energy budgets and die', () => {
    const s = world('bees', [{ templateId: 'annualHerb', count: 60, region: OPEN }], (p) => { p.animals.pollinators = 40; });
    expect(s.animals.filter((a) => a.species === 'pollinator').length).toBe(40);
    runTicks(s, 365);
    expect(counter(s, 'pollination:annualHerb')).toBeGreaterThan(0);
    expect(Object.keys(s.counters).some((k) => k.startsWith('animalDied:pollinator'))).toBe(true);
    for (const a of s.animals) expect(a.energy_kJ).toBeLessThanOrEqual(12);
  });

  it('frugivorous birds eat fleshy fruits, destroy some seeds and carry others to new cells', () => {
    const s = world('birds', [{ templateId: 'perennialHerb', count: 40, region: ALL }], (p) => { p.animals.frugivores = 15; });
    runTicks(s, 365 * 2);
    expect(counter(s, 'seedsDispersedByBirds')).toBeGreaterThan(0);
    expect(counter(s, 'seedsDestroyedByBirds')).toBeGreaterThan(0);
  });

  it('grazers eat plants (carbon leaves through herbivores) and starve without food', () => {
    const s = world('voles', [{ templateId: 'perennialHerb', count: 40, region: ALL }], (p) => { p.animals.grazers = 6; });
    runTicks(s, 120);
    expect(counter(s, 'grazerMeals')).toBeGreaterThan(0);
    expect(s.ledger[s.ledger.length - 1].carbon.grazed).toBeGreaterThan(0);
    const empty = world('voles-empty', [], (p) => { p.animals.grazers = 5; p.animals.pollinators = 0; });
    runTicks(empty, 20);
    expect(counter(empty, 'animalDied:grazer:starved')).toBeGreaterThan(0);
  });
});

describe('ecosystem budgets', () => {
  it('yearly carbon, water, nitrogen and phosphorus budgets close (residual small relative to throughput)', () => {
    const s = world('ledger', [{ templateId: 'conifer', count: 12, region: ALL }, { templateId: 'annualHerb', count: 30, region: OPEN }, { templateId: 'moss', count: 14, region: ALL }], (p) => { p.animals.grazers = 3; p.fireIgnitionsPerYear = 2; });
    runTicks(s, 365 * 2);
    for (const y of s.ledger.filter((x) => x.days >= 365)) {
      const c = closure(y);
      const C = y.carbon;
      expect(Math.abs(c.carbon!)).toBeLessThan(0.05 * (C.gpp + C.overstoryLitter + C.heteroResp) + 2);
      expect(Math.abs(c.water!)).toBeLessThan(0.02 * y.water.precip + 2);
      expect(Math.abs(c.nitrogen!)).toBeLessThan(0.05 * (y.nitrogen.mineralized + y.nitrogen.deposition) + 0.2);
      expect(Math.abs(c.phosphorus!)).toBeLessThan(0.05 * (y.phosphorus.mineralized + y.phosphorus.weathering) + 0.1);
    }
  });

  it('energy enters only through photosynthesis: with no plants there is no GPP, and decomposers run down the litter', () => {
    const s = world('noplants', []);
    const litter0 = s.world.layers.litter_gC_m2.reduce((a, b) => a + b, 0);
    s.world.layers.canopyOpenness.fill(1); // no unsimulated overstory litter either
    runTicks(s, 365);
    const y = s.ledger[0];
    expect(y.carbon.gpp).toBe(0);
    expect(y.carbon.heteroResp).toBeGreaterThan(0);
    expect(s.world.layers.litter_gC_m2.reduce((a, b) => a + b, 0)).toBeLessThan(litter0);
  });

  it('plant growth draws down soil nitrogen and phosphorus (uptake is booked)', () => {
    const s = world('uptake', [{ templateId: 'conifer', count: 20, region: ALL }]);
    runTicks(s, 200);
    expect(s.ledger[0].nitrogen.uptake).toBeGreaterThan(0);
    expect(s.ledger[0].phosphorus.uptake).toBeGreaterThan(0);
  });
});

describe('sandbox tools and the protected baseline', () => {
  it('genome edits shift the requested trait by about the requested amount', () => {
    const g = randomGenome(new Rng(initStream('edit', 'founders')), 2);
    const before = expressTraits(g, 'sporophyte').photosynthesis;
    const after = expressTraits(shiftGenome(g, { photosynthesis: 1 }), 'sporophyte').photosynthesis;
    expect(after - before).toBeGreaterThan(0.8);
    expect(after - before).toBeLessThan(1.2);
  });

  it('introductions can found a separate, edited lineage; the baseline stays unmodified', () => {
    const scenario: ScenarioSettings = { name: 'Sandbox', width: 28, height: 18, cellSize_m: 1, latitude_deg: 45, patchCount: 8, founders: [{ templateId: 'fern', count: 10, region: ALL }] };
    const s = createSimulation({ seed: 'sandbox', scenario });
    const base = JSON.stringify(s.baseline);
    runTicks(s, 10);
    queueCommand(s, { type: 'introduce', templateId: 'fern', cell: 30, count: 4, newLineage: 'Drought fern', traitShift: { waterUse: 2 } });
    queueCommand(s, { type: 'setParam', path: 'interactions.pathogens', value: 2 });
    queueCommand(s, { type: 'setParam', path: 'animals.grazers', value: 3 });
    applyPendingCommands(s);
    step(s);
    const lin = s.lineages.find((l) => l.name.startsWith('Drought fern'))!;
    expect(lin).toBeDefined();
    const members = s.individuals.filter((i) => i.lineageId === lin.id);
    expect(members.length).toBe(4);
    const resident = s.individuals.filter((i) => i.templateId === 'fern' && i.lineageId !== lin.id && i.phase === 'sporophyte');
    const mean = (xs: typeof members) => xs.reduce((a, i) => a + (i.traits.waterUse ?? 0), 0) / xs.length;
    expect(mean(members)).toBeGreaterThan(mean(resident) + 1);
    expect(s.params.interactions.pathogens).toBe(2);
    expect(s.animals.filter((a) => a.species === 'grazer').length).toBe(3);
    expect(JSON.stringify(s.baseline)).toBe(base);
    // The baseline rebuilds the unmodified world exactly.
    const b = s.baseline;
    const rebuilt = createSimulation({ seed: b.seed, scenario: b.scenario, params: b.params, templateParams: b.templateParams });
    expect(stateHash(rebuilt)).toBe(stateHash(createSimulation({ seed: 'sandbox', scenario })));
  });

  it('runs with animals and interactions are reproducible from the seed', () => {
    const mk = () => world('repro5', [{ templateId: 'perennialHerb', count: 20, region: ALL }, { templateId: 'annualHerb', count: 20, region: OPEN }], (p) => {
      p.animals = { pollinators: 20, grazers: 3, frugivores: 5 };
    });
    const a = mk(), b = mk();
    runTicks(a, 400);
    runTicks(b, 400);
    expect(stateHash(a)).toBe(stateHash(b));
    expect(defaultParams().animals.pollinators).toBe(0); // animals are off unless chosen
  });
});
