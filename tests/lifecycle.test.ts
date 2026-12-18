/**
 * State-transition tests for the five starter life cycles: ploidy of every stage, attachment,
 * successful cycles in a mixed world, and failure under unsuitable conditions.
 */
import { describe, it, expect, beforeAll } from 'vitest';
import { step, runTicks, TEMPLATES, TEMPLATE_ORDER, createContext, type SimState, meanGenerationTime_d } from '../src/engine';
import { setStage, kill } from '../src/engine/organisms/individual';
import { LOCUS_INDEX } from '../src/engine/genetics/genome';
import { sim, counter } from './helpers';

describe('declared life-cycle structure', () => {
  it('every template declares stages with phase-consistent ploidy', () => {
    for (const id of TEMPLATE_ORDER) {
      for (const s of TEMPLATES[id].stages) {
        expect(s.ploidy).toBe(s.phase === 'gametophyte' ? 'P/2' : 'P');
      }
    }
  });

  it('pollination exists only in seed plants; water-film sperm only in free-sporing plants', () => {
    for (const id of TEMPLATE_ORDER) {
      const t = TEMPLATES[id];
      if (t.seedHabit) {
        expect(t.maleGameteDelivery).not.toBe('waterFilmSperm');
        expect(t.isReceptiveFemale).toBeUndefined();
        expect(t.pollinate).toBeDefined();
      } else {
        expect(t.maleGameteDelivery).toBe('waterFilmSperm');
        expect(t.pollinate).toBeUndefined();
        expect(t.cohortKinds).not.toContain('pollen');
      }
    }
  });

  it('bryophytes have a dominant gametophyte; the other four groups a dominant sporophyte', () => {
    expect(TEMPLATES.moss.dominantPhase).toBe('gametophyte');
    for (const id of ['selaginella', 'fern', 'conifer', 'annualHerb'] as const) expect(TEMPLATES[id].dominantPhase).toBe('sporophyte');
  });

  it('the engine refuses an undeclared stage change', () => {
    const s = sim('undeclared', ['moss']);
    const ctx = createContext(s);
    const moss = s.individuals.find((i) => i.templateId === 'moss')!;
    expect(() => setStage(ctx, moss, 'capsule', 'grow')).toThrow(/undeclared transition/);
  });
});

describe('five-lineage world over six years', () => {
  let s: SimState;
  beforeAll(() => {
    s = sim('lifecycle-test');
    runTicks(s, 365 * 6);
  });

  it('every individual carries the ploidy its stage requires', () => {
    for (const ind of s.individuals) {
      const sd = TEMPLATES[ind.templateId].stages.find((x) => x.id === ind.stage)!;
      expect(ind.ploidy).toBe(ind.genome.sets.length);
      expect(ind.ploidy).toBe(sd.ploidy === 'P' ? 2 : 1);
      expect(ind.phase).toBe(sd.phase);
    }
  });

  it('every lineage completed at least one sexual cycle (zygote to new sporophyte)', () => {
    for (const id of ['moss', 'selaginella', 'fern', 'conifer', 'annualHerb'] as const) {
      expect(counter(s, `syngamy:${id}`), id).toBeGreaterThan(0);
      const lin = s.lineages.find((l) => l.templateId === id)!;
      expect(lin.maxGenerationIndex, id).toBeGreaterThanOrEqual(1);
    }
  });

  it('non-seed lineages released spores by meiosis and germinated gametophytes from them', () => {
    expect(counter(s, 'released:moss:spore')).toBeGreaterThan(0);
    expect(counter(s, 'born:moss:protonema')).toBeGreaterThan(0);
    expect(counter(s, 'released:selaginella:microspore')).toBeGreaterThan(0);
    expect(counter(s, 'released:selaginella:megaspore')).toBeGreaterThan(0);
    expect(counter(s, 'born:selaginella:megagametophyte')).toBeGreaterThan(0);
    expect(counter(s, 'born:selaginella:microgametophyte')).toBeGreaterThan(0);
    expect(counter(s, 'born:fern:prothallus')).toBeGreaterThan(0);
  });

  it('attached sporophytes point to a living gametophyte host of the same lineage', () => {
    const attached = s.individuals.filter((i) => i.hostId !== null);
    for (const a of attached) {
      const host = s.individuals.find((h) => h.id === a.hostId);
      expect(host).toBeDefined();
      expect(host!.phase).toBe('gametophyte');
      expect(a.phase).toBe('sporophyte');
      expect(host!.lineageId).toBe(a.lineageId);
    }
  });

  it('seed plants made seeds with the right nutritive tissue: haploid female gametophyte (conifer), triploid endosperm (angiosperm)', () => {
    expect(counter(s, 'seeds:conifer')).toBeGreaterThan(0);
    expect(counter(s, 'seeds:annualHerb')).toBeGreaterThan(0);
    expect(counter(s, 'doubleFertilization:annualHerb')).toBeGreaterThan(0);
    expect(counter(s, 'doubleFertilization:conifer')).toBe(0);
    for (const i of s.individuals.filter((x) => x.stage === 'seed' && x.originEvent !== 'founder')) {
      if (i.templateId === 'conifer') expect(i.reproduction.seedTissue).toEqual({ nutritive: 'femaleGametophyte', nutritivePloidy: 1 });
      if (i.templateId === 'annualHerb') expect(i.reproduction.seedTissue).toEqual({ nutritive: 'endosperm', nutritivePloidy: 3 });
    }
  });

  it('fern intragametophytic selfing gives sporophytes homozygous at every locus', () => {
    expect(counter(s, 'intragametophyticSelfing:fern')).toBeGreaterThan(0);
    const selfed = s.individuals.filter((i) => i.templateId === 'fern' && i.originEvent === 'selfing' && i.phase === 'sporophyte');
    expect(selfed.length).toBeGreaterThan(0);
    const homozygous = selfed.filter((i) => i.genome.sets[0].every((v, k) => v === i.genome.sets[1][k]));
    // Mitotic mutation (1e-5 per locus) can rarely break exact homozygosity.
    expect(homozygous.length / selfed.length).toBeGreaterThan(0.95);
  });

  it('generation time is measured per lineage and is not one year by assumption', () => {
    const herb = meanGenerationTime_d(s.lineages.find((l) => l.templateId === 'annualHerb')!);
    expect(herb).not.toBeNull();
    expect(herb!).toBeGreaterThanOrEqual(300);
    const others = s.lineages.filter((l) => l.templateId !== 'annualHerb').map(meanGenerationTime_d).filter((g): g is number => g !== null);
    expect(others.some((g) => Math.abs(g - herb!) > 120)).toBe(true);
  });
});

describe('failure under unsuitable conditions', () => {
  it('a film that never reaches the sperm threshold blocks water-film fertilization but not seed plants', () => {
    const s = sim('film-threshold', undefined, (p) => { p.filmThreshold = 1.01; });
    runTicks(s, 400);
    expect(counter(s, 'syngamy:moss')).toBe(0);
    expect(counter(s, 'syngamy:selaginella')).toBe(0);
    expect(counter(s, 'syngamy:fern')).toBe(0);
    expect(counter(s, 'fertilizationBlockedNoFilm:moss') + counter(s, 'fertilizationBlockedNoFilm:selaginella') + counter(s, 'fertilizationBlockedNoFilm:fern')).toBeGreaterThan(0);
    expect(counter(s, 'syngamy:conifer') + counter(s, 'syngamy:annualHerb')).toBeGreaterThan(0);
  });

  it('a rainless, dewless world has no water film and no water-film fertilization', () => {
    const s = sim('dry', ['moss', 'fern', 'selaginella'], (p) => { p.climate.precipScale = 0; p.climate.dewEnabled = false; p.seepage_mm_d = 0; });
    runTicks(s, 400);
    expect(s.world.layers.film.every((f) => f === 0)).toBe(true);
    expect(counter(s, 'syngamy:moss') + counter(s, 'syngamy:selaginella') + counter(s, 'syngamy:fern')).toBe(0);
  });

  it('a dioicous moss with only females present reproduces only clonally', () => {
    const s = sim('one-sex', ['moss']);
    for (const i of s.individuals) {
      i.reproduction.sex = 'female';
      i.genome.sets[0][LOCUS_INDEX.sexUV] = 0; // U allele
    }
    runTicks(s, 500);
    expect(counter(s, 'syngamy:moss')).toBe(0);
    expect(counter(s, 'fertilizationNoMale:moss')).toBeGreaterThan(0);
    expect(s.individuals.every((i) => i.phase === 'gametophyte')).toBe(true);
  });

  it('a gymnosperm with no pollen sets no seed', () => {
    const s = sim('no-pollen', ['conifer']);
    s.templateParams.conifer.pollenUnitsPerYear = 0;
    runTicks(s, 365);
    expect(counter(s, 'ovules:conifer')).toBeGreaterThan(0);
    expect(counter(s, 'pollination:conifer')).toBe(0);
    expect(counter(s, 'seeds:conifer')).toBe(0);
    expect(counter(s, 'ovuleAborted:conifer')).toBeGreaterThan(0);
  });

  it('an angiosperm with no pollinators and no autonomous selfing sets no seed', () => {
    const s = sim('no-pollinators', ['annualHerb']);
    s.templateParams.annualHerb.pollinatorVisitRate_d = 0;
    s.templateParams.annualHerb.autonomousSelfing = 0;
    runTicks(s, 365);
    expect(counter(s, 'stage:annualHerb:flowering')).toBeGreaterThan(0);
    expect(counter(s, 'seeds:annualHerb')).toBe(0);
  });

  it('an attached bryophyte sporophyte dies when its maternal gametophyte dies', () => {
    const s = sim('host-death', ['moss']);
    let spo = undefined as SimState['individuals'][number] | undefined;
    for (let t = 0; t < 600 && !spo; t++) { step(s); spo = s.individuals.find((i) => i.stage === 'sporophyte'); }
    expect(spo).toBeDefined();
    const host = s.individuals.find((i) => i.id === spo!.hostId)!;
    const before = counter(s, 'death:moss:hostDied');
    kill(createContext(s), host, 'testRemoval');
    step(s);
    expect(s.individuals.find((i) => i.id === host.id)).toBeUndefined();
    expect(s.individuals.find((i) => i.id === spo!.id)).toBeUndefined();
    expect(counter(s, 'death:moss:hostDied')).toBe(before + 1);
  });
});
