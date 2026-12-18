/**
 * Stage 2 (Prompt 3): lineage-specific life cycles. For each clade, representative life-cycle
 * paths succeed under suitable conditions and fail, for the right reason, under unsuitable ones.
 * Ploidy is checked explicitly, including a tetraploid lineage.
 */
import { describe, it, expect, beforeAll } from 'vitest';
import { step, runTicks, createSimulation, TEMPLATES, TEMPLATE_ORDER, type SimState, type Individual } from '../src/engine';
import { LOCUS_INDEX, LOCI, expressTraits, randomGenome, sAlleles } from '../src/engine/genetics/genome';
import { siRejects } from '../src/engine/reproduction/seedPlants';
import { createContext } from '../src/engine';
import { Rng, initStream } from '../src/engine/core/rng';
import { world, counter } from './helpers';

const ALL = { x0: 0, y0: 0, x1: 27, y1: 17 };
const WET = { x0: 0, y0: 9, x1: 27, y1: 17 };
const DRYISH = { x0: 0, y0: 0, x1: 27, y1: 10 };

function expectedPloidy(s: SimState, ind: Individual): number {
  const P = s.lineages.find((l) => l.id === ind.lineageId)!.sporophytePloidy;
  return ind.phase === 'sporophyte' ? P : P / 2;
}

function homozygousEverywhere(ind: Individual): boolean {
  const [a, b] = ind.genome.sets;
  return a.every((v, i) => v === b[i]);
}

describe('template declarations by clade', () => {
  it('all five clades are present, each with several distinct lineage templates', () => {
    const byClade = new Map<string, string[]>();
    for (const id of TEMPLATE_ORDER) byClade.set(TEMPLATES[id].clade, [...(byClade.get(TEMPLATES[id].clade) ?? []), id]);
    expect([...byClade.keys()].sort()).toEqual(['angiosperm', 'bryophyte', 'fern', 'gymnosperm', 'lycophyte']);
    expect(byClade.get('bryophyte')).toEqual(['moss', 'liverwort', 'hornwort']);
    expect(byClade.get('gymnosperm')).toEqual(['conifer', 'cycad', 'ginkgo', 'ephedra']);
  });

  it('bryophytes are gametophyte-dominant and homosporous; every other clade is sporophyte-dominant', () => {
    for (const id of TEMPLATE_ORDER) {
      const t = TEMPLATES[id];
      expect(t.dominantPhase, id).toBe(t.clade === 'bryophyte' ? 'gametophyte' : 'sporophyte');
      if (t.clade === 'bryophyte') expect(t.sporeSystem).toBe('homosporous');
    }
  });

  it('heterospory: all seed plants, the spikemoss and the water fern; homospory in the clubmoss and the leptosporangiate fern', () => {
    for (const id of TEMPLATE_ORDER) if (TEMPLATES[id].seedHabit) expect(TEMPLATES[id].sporeSystem, id).toBe('heterosporous');
    expect(TEMPLATES.selaginella.sporeSystem).toBe('heterosporous');
    expect(TEMPLATES.waterFern.sporeSystem).toBe('heterosporous');
    expect(TEMPLATES.clubmoss.sporeSystem).toBe('homosporous');
    expect(TEMPLATES.fern.sporeSystem).toBe('homosporous');
  });

  it('gymnosperms are not identical: motile sperm in cycads and Ginkgo, siphonogamy in conifers and Ephedra; insects pollinate the cycad', () => {
    expect(TEMPLATES.cycad.maleGameteDelivery).toBe('pollenTubeMotileSperm');
    expect(TEMPLATES.ginkgo.maleGameteDelivery).toBe('pollenTubeMotileSperm');
    expect(TEMPLATES.conifer.maleGameteDelivery).toBe('pollenTubeSiphonogamy');
    expect(TEMPLATES.ephedra.maleGameteDelivery).toBe('pollenTubeSiphonogamy');
    expect(TEMPLATES.cycad.pollinationVector).toBe('animal');
    expect(TEMPLATES.ginkgo.pollinationVector).toBe('wind');
    expect(TEMPLATES.ephedra.gnetaleanSecondFertilization).toBe(true);
    for (const id of ['conifer', 'cycad', 'ginkgo', 'ephedra'] as const) expect(TEMPLATES[id].fertilization).toBe('single');
    for (const id of ['annualHerb', 'perennialHerb', 'windShrub'] as const) expect(TEMPLATES[id].fertilization).toBe('double');
  });

  it('genes are expressed in a phase-specific way', () => {
    const rng = new Rng(initStream('expr', 'x'));
    const g = randomGenome(rng, 2);
    for (const set of g.sets) LOCI.forEach((l, i) => { if (l.kind === 'qtl') set[i] = 0; });
    for (const set of g.sets) { set[LOCUS_INDEX.PHS1] = 1; set[LOCUS_INDEX.GPH1] = -1; }
    const spo = expressTraits(g, 'sporophyte');
    const gam = expressTraits({ sets: [g.sets[0].slice()] }, 'gametophyte');
    expect(spo.photosynthesis).toBeCloseTo(1 - 0.3 * 0, 4); // PHS1 only (sporophyte-expressed)
    expect(spo.respiration).toBeCloseTo(0.6, 4);
    expect(gam.photosynthesis).toBeCloseTo(-1, 4); // GPH1 only (gametophyte-expressed)
    expect(gam.respiration).toBeCloseTo(-0.5, 4);
  });
});

describe('default fourteen-lineage landscape', () => {
  let s: SimState;
  beforeAll(() => {
    s = createSimulation({ seed: 'stage2-default' });
    runTicks(s, 365 * 5);
  }, 300_000);

  it('starts every lineage and keeps every individual at the ploidy its phase requires', () => {
    expect(s.lineages.map((l) => l.templateId).sort()).toEqual([...TEMPLATE_ORDER].sort());
    for (const ind of s.individuals) {
      expect(ind.ploidy).toBe(ind.genome.sets.length);
      expect(ind.ploidy).toBe(expectedPloidy(s, ind));
    }
  });

  it('every lineage completes a sexual cycle within five years (zygote, then a new zygote on the maternal line)', () => {
    for (const id of TEMPLATE_ORDER) {
      expect(counter(s, `syngamy:${id}`), id).toBeGreaterThan(0);
      expect(s.lineages.find((l) => l.templateId === id)!.maxGenerationIndex, id).toBeGreaterThanOrEqual(1);
    }
  });
});

describe('bryophytes', () => {
  it('liverwort: gemmae from the haploid thallus establish as clonal thalli of the same genet and ploidy', () => {
    const s = world('liverwort-gemmae', [{ templateId: 'liverwort', count: 16, region: WET }]);
    runTicks(s, 365 * 2);
    expect(counter(s, 'released:liverwort:gemma')).toBeGreaterThan(0);
    const clones = s.individuals.filter((i) => i.templateId === 'liverwort' && i.originEvent === 'clonal');
    expect(clones.length).toBeGreaterThan(0);
    for (const c of clones) {
      expect(c.phase).toBe('gametophyte');
      expect(c.ploidy).toBe(1);
    }
    // A gemma keeps its parent's genet id; sexual offspring (spores) start new genets.
    const parentGenet = new Set(s.individuals.filter((i) => i.originEvent === 'founder').map((i) => i.genetId));
    expect(clones.some((c) => parentGenet.has(c.genetId))).toBe(true);
  });

  it('liverwort (dioicous): sexual reproduction needs both sexes; males and females come 1:1 from spores', () => {
    const s = world('liverwort-sex', [{ templateId: 'liverwort', count: 16, region: WET }]);
    runTicks(s, 365 * 3);
    expect(counter(s, 'syngamy:liverwort')).toBeGreaterThan(0);
    const fromSpores = s.individuals.filter((i) => i.templateId === 'liverwort' && i.originEvent === 'spore');
    if (fromSpores.length >= 30) {
      const males = fromSpores.filter((i) => i.reproduction.sex === 'male').length;
      expect(males / fromSpores.length).toBeGreaterThan(0.3);
      expect(males / fromSpores.length).toBeLessThan(0.7);
    }
  });

  it('hornwort (monoicous): one gametophyte can self, giving sporophytes homozygous at every locus', () => {
    const s = world('hornwort-self', [{ templateId: 'hornwort', count: 12, region: WET }]);
    let found: Individual | undefined;
    for (let t = 0; t < 365 * 2 && !found; t++) {
      step(s);
      found = s.individuals.find((i) => i.templateId === 'hornwort' && i.phase === 'sporophyte' && i.originEvent === 'selfing');
    }
    expect(counter(s, 'intragametophyticSelfing:hornwort')).toBeGreaterThan(0);
    expect(found).toBeDefined();
    expect(homozygousEverywhere(found!)).toBe(true);
  });

  it('hornwort: the photosynthetic horn releases spores progressively, not in one capsule burst', () => {
    const s = world('hornwort-release', [{ templateId: 'hornwort', count: 12, region: WET }]);
    const releases = new Map<number, Set<number>>();
    for (let t = 0; t < 365 * 2; t++) {
      step(s);
      for (const c of s.cohorts) if (c.templateId === 'hornwort' && c.kind === 'spore') {
        const set = releases.get(c.parentId) ?? new Set<number>();
        set.add(c.releasedTick); releases.set(c.parentId, set);
      }
    }
    const maxReleases = Math.max(0, ...[...releases.values()].map((x) => x.size));
    expect(maxReleases).toBeGreaterThan(3);
    expect(TEMPLATES.hornwort.stages.find((x) => x.id === 'hornSporophyte')!.photosynthetic).toBe(true);
    expect(TEMPLATES.hornwort.stages.find((x) => x.id === 'hornSporophyte')!.lifestyle).toBe('attached');
  });
});

describe('lycophytes', () => {
  it('clubmoss: spores germinate only where a mycorrhizal fungus is present; with no fungus there is no gametophyte', () => {
    const s = world('clubmoss-nofungus', [{ templateId: 'clubmoss', count: 14, region: ALL }]);
    s.world.layers.mycorrhiza.fill(0);
    // Static fungus field: without the stage-5 feedback the hosts cannot rebuild the inoculum.
    s.params.interactions.mycorrhizalFeedback = 0;
    runTicks(s, 365 * 2);
    expect(counter(s, 'released:clubmoss:spore')).toBeGreaterThan(0);
    expect(counter(s, 'germinationBlockedNoFungus:clubmoss')).toBeGreaterThan(0);
    expect(counter(s, 'born:clubmoss:gametophyte')).toBe(0);
  });

  it('clubmoss: with the fungus, subterranean gametophytes grow without light and sperm swim through wet soil', () => {
    const s = world('clubmoss-fungus', [{ templateId: 'clubmoss', count: 14, region: ALL }]);
    s.world.layers.mycorrhiza.fill(0.9);
    runTicks(s, 365 * 3);
    expect(counter(s, 'born:clubmoss:gametophyte')).toBeGreaterThan(0);
    const g = s.individuals.filter((i) => i.templateId === 'clubmoss' && i.stage === 'gametophyte');
    expect(g.some((i) => i.size.biomass_gC > 0.01)).toBe(true); // grew on fungal carbon
    expect(TEMPLATES.clubmoss.stages.find((x) => x.id === 'gametophyte')!.photosynthetic).toBe(false);
    expect(counter(s, 'syngamy:clubmoss')).toBeGreaterThan(0);
  });

  it('spikemoss: microspores give male and megaspores give female endosporic gametophytes, each haploid', () => {
    const s = world('selaginella-hetero', [{ templateId: 'selaginella', count: 24, region: WET }]);
    runTicks(s, 365 * 2);
    const males = s.individuals.filter((i) => i.stage === 'microgametophyte');
    const females = s.individuals.filter((i) => i.stage === 'megagametophyte');
    expect(counter(s, 'born:selaginella:microgametophyte')).toBeGreaterThan(0);
    expect(counter(s, 'born:selaginella:megagametophyte')).toBeGreaterThan(0);
    for (const m of males) expect(m.reproduction.sex).toBe('male');
    for (const f of females) expect(f.reproduction.sex).toBe('female');
    for (const i of [...males, ...females]) expect(i.ploidy).toBe(1);
    expect(counter(s, 'syngamy:selaginella')).toBeGreaterThan(0);
  });
});

describe('ferns', () => {
  it('water fern: sporocarps open only when flooded; with no flooding there are no gametophytes', () => {
    const s = world('waterfern-dry', [{ templateId: 'waterFern', count: 16, region: WET }]);
    // A site that never floods: the flooding thresholds are set out of reach (soil and film stay below 1).
    s.templateParams.waterFern.floodMoisture = 1.01;
    s.templateParams.waterFern.floodFilm = 1.01;
    runTicks(s, 365 * 2);
    expect(counter(s, 'released:waterFern:megaspore')).toBeGreaterThan(0);
    expect(counter(s, 'born:waterFern:megagametophyte')).toBe(0);
    expect(counter(s, 'syngamy:waterFern')).toBe(0);
  });

  it('water fern: in flooded ground the endosporic gametophytes form and new sporophytes arise', () => {
    const s = world('waterfern-wet', [{ templateId: 'waterFern', count: 16, region: { x0: 0, y0: 13, x1: 27, y1: 17 } }], (p) => { p.seepage_mm_d = 8; });
    runTicks(s, 365 * 2);
    expect(counter(s, 'born:waterFern:megagametophyte')).toBeGreaterThan(0);
    expect(counter(s, 'syngamy:waterFern')).toBeGreaterThan(0);
  });
});

describe('gymnosperms', () => {
  it('cycads and Ginkgo fertilize with motile sperm released inside the ovule: no external water film is needed', () => {
    const s = world('motile-sperm-dry', [
      { templateId: 'cycad', count: 14, region: DRYISH },
      { templateId: 'ginkgo', count: 14, region: DRYISH },
      { templateId: 'fern', count: 12, region: WET },
    ], (p) => { p.filmThreshold = 1.01; });
    runTicks(s, 400);
    expect(counter(s, 'syngamy:cycad')).toBeGreaterThan(0);
    expect(counter(s, 'motileSpermInOvule:cycad')).toBe(counter(s, 'syngamy:cycad'));
    expect(counter(s, 'syngamy:ginkgo')).toBeGreaterThan(0);
    expect(counter(s, 'motileSpermInOvule:ginkgo')).toBe(counter(s, 'syngamy:ginkgo'));
    expect(counter(s, 'syngamy:fern')).toBe(0); // free-swimming sperm are blocked in the same world
  });

  it('dioecious Ginkgo with only female trees makes ovules but no seed', () => {
    const s = world('ginkgo-females', [{ templateId: 'ginkgo', count: 12, region: DRYISH }]);
    for (const i of s.individuals) { i.reproduction.sex = 'female'; for (const set of i.genome.sets) set[LOCUS_INDEX.sexUV] = 0; }
    runTicks(s, 365);
    expect(counter(s, 'ovules:ginkgo')).toBeGreaterThan(0);
    expect(counter(s, 'pollination:ginkgo')).toBe(0);
    expect(counter(s, 'seeds:ginkgo')).toBe(0);
    expect(counter(s, 'ovuleAborted:ginkgo')).toBeGreaterThan(0);
  });

  it('cycad with no pollinator activity makes ovules but no seed (insect pollination)', () => {
    const s = world('cycad-nopollinators', [{ templateId: 'cycad', count: 14, region: DRYISH }]);
    s.templateParams.cycad.pollinatorVisitRate_d = 0;
    runTicks(s, 365);
    expect(counter(s, 'ovules:cycad')).toBeGreaterThan(0);
    expect(counter(s, 'seeds:cycad')).toBe(0);
  });

  it('Ephedra: the second sperm fuses with the ventral canal nucleus (extra zygote), but there is no endosperm', () => {
    const s = world('ephedra', [{ templateId: 'ephedra', count: 16, region: DRYISH }]);
    runTicks(s, 400);
    expect(counter(s, 'seeds:ephedra')).toBeGreaterThan(0);
    expect(counter(s, 'secondFertilization:ephedra')).toBeGreaterThan(0);
    expect(counter(s, 'doubleFertilization:ephedra')).toBe(0);
    const seeds = s.individuals.filter((i) => i.templateId === 'ephedra' && i.stage === 'seed' && i.originEvent !== 'founder');
    expect(seeds.length).toBeGreaterThan(0);
    for (const sd of seeds) expect(sd.reproduction.seedTissue!.nutritive).toBe('femaleGametophyte');
    expect(seeds.some((sd) => (sd.reproduction.seedTissue!.extraEmbryos ?? 0) > 0)).toBe(true);
  });
});

describe('angiosperms', () => {
  it('gametophytic self-incompatibility: pollen is rejected when its S allele matches either pistil allele', () => {
    const s = world('si-unit', [{ templateId: 'perennialHerb', count: 1, region: DRYISH }]);
    const ctx = createContext(s);
    const plant = s.individuals[0];
    const [a, b] = sAlleles(plant.genome);
    const pollen = (allele: number) => { const g = { sets: [plant.genome.sets[0].slice()] }; g.sets[0][LOCUS_INDEX.sLocus] = allele; return g; };
    expect(siRejects(ctx, plant, pollen(a))).toBe(true);
    expect(siRejects(ctx, plant, pollen(b))).toBe(true);
    const other = [...Array(30).keys()].map((x) => x + 1).find((x) => x !== a && x !== b)!;
    expect(siRejects(ctx, plant, pollen(other))).toBe(false);
    // Heteroallelic diploid pollen (from a tetraploid) is accepted: polyploidy breaks GSI.
    const dip = { sets: [pollen(a).sets[0], pollen(other).sets[0]] };
    expect(siRejects(ctx, plant, dip)).toBe(false);
  });

  it('a lone self-incompatible perennial sets no seed; its population outcrosses only', () => {
    const lone = world('si-lone', [{ templateId: 'perennialHerb', count: 1, region: { x0: 14, y0: 4, x1: 14, y1: 4 } }]);
    expect(lone.individuals.length).toBe(1);
    runTicks(lone, 365);
    expect(counter(lone, 'siRejectedSelf:perennialHerb')).toBeGreaterThan(0);
    expect(counter(lone, 'seeds:perennialHerb')).toBe(0);

    const pop = world('si-pop', [{ templateId: 'perennialHerb', count: 20, region: { x0: 8, y0: 0, x1: 27, y1: 10 } }]);
    runTicks(pop, 365);
    expect(counter(pop, 'seeds:perennialHerb')).toBeGreaterThan(0);
    expect(counter(pop, 'selfPollination:perennialHerb')).toBe(0);
    expect(counter(pop, 'doubleFertilization:perennialHerb')).toBeGreaterThan(0);
  });

  it('a lone self-compatible annual still sets seed by selfing', () => {
    // A lone seedling can die before flowering or before its seeds mature, so several seeds are
    // tried: every pollination of a lone plant is a self-pollination, and at least two lone plants set seed.
    let seeded = 0;
    for (const seed of ['a', 'b', 'c', 'd', 'e', 'f']) {
      const s = world(seed, [{ templateId: 'annualHerb', count: 1, region: { x0: 8, y0: 4, x1: 27, y1: 12 } }]);
      expect(s.individuals.length).toBe(1);
      runTicks(s, 365);
      expect(counter(s, 'selfPollination:annualHerb'), seed).toBe(counter(s, 'pollination:annualHerb'));
      if (counter(s, 'seeds:annualHerb') > 0) seeded++;
    }
    expect(seeded).toBeGreaterThanOrEqual(2);
  });

  it('dioecious wind-pollinated shrub: seeds only with both sexes, and offspring sex is about 1:1 (XY)', () => {
    const females = world('shrub-females', [{ templateId: 'windShrub', count: 12, region: WET }]);
    for (const i of females.individuals) { i.reproduction.sex = 'female'; for (const set of i.genome.sets) set[LOCUS_INDEX.sexUV] = 0; }
    runTicks(females, 200);
    expect(counter(females, 'ovules:windShrub')).toBeGreaterThan(0);
    expect(counter(females, 'seeds:windShrub')).toBe(0);

    const both = world('shrub-both', [{ templateId: 'windShrub', count: 14, region: WET }]);
    runTicks(both, 200);
    const sexes = both.individuals.filter((i) => i.originEvent !== 'founder').map((i) => i.reproduction.sex);
    expect(counter(both, 'seeds:windShrub')).toBeGreaterThan(0);
    if (sexes.length >= 40) {
      const m = sexes.filter((x) => x === 'male').length / sexes.length;
      expect(m).toBeGreaterThan(0.3);
      expect(m).toBeLessThan(0.7);
    }
  });
});

describe('ploidy: a tetraploid lineage', () => {
  it('tetraploid fern: diploid gametophytes and tetraploid sporophytes; meiosis halves and syngamy restores ploidy', () => {
    const s = world('fern-4x', [{ templateId: 'fern', count: 14, region: WET, ploidy: 4 }]);
    runTicks(s, 365 * 3);
    expect(s.lineages[0].sporophytePloidy).toBe(4);
    expect(counter(s, 'born:fern:prothallus')).toBeGreaterThan(0);
    for (const i of s.individuals) expect(i.ploidy).toBe(i.phase === 'sporophyte' ? 4 : 2);
    expect(counter(s, 'syngamy:fern')).toBeGreaterThan(0);
  });

  it('tetraploid annual herb: pollen and embryo sacs 2x, embryo 4x, endosperm 6x', () => {
    const s = world('herb-4x', [{ templateId: 'annualHerb', count: 20, region: { x0: 8, y0: 0, x1: 27, y1: 10 }, ploidy: 4 }]);
    runTicks(s, 365);
    const seeds = s.individuals.filter((i) => i.stage === 'seed' && i.originEvent !== 'founder');
    expect(seeds.length).toBeGreaterThan(0);
    for (const sd of seeds) {
      expect(sd.ploidy).toBe(4);
      expect(sd.reproduction.seedTissue).toEqual({ nutritive: 'endosperm', nutritivePloidy: 6 });
    }
  });

  it('refuses an odd sporophyte ploidy', () => {
    expect(() => world('odd', [{ templateId: 'fern', count: 2, region: WET, ploidy: 3 }])).toThrow();
  });
});
