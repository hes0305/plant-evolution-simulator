/**
 * Reproducible demonstration: runs the default scenario for 10 simulated years and prints, per
 * starter template, the population by stage at each year start plus reproduction counters.
 * Run with `npm run demo`.
 */
import { test, expect } from 'vitest';
import { createSimulation, step, stateHash, TEMPLATE_ORDER, TEMPLATES, meanGenerationTime_d, summarizeLifeHistory, closure, defaultParams, type SimState } from '../../src/engine';

function ecologyReport(s: SimState) {
  const last = s.census[s.census.length - 1];
  console.log('Stage 5: realized life histories and demography at the last census');
  for (const l of s.lineages) {
    const d = last.demography?.[l.id];
    const lh = summarizeLifeHistory(l.lifeHistory);
    console.log(`  ${l.name}: N ${d?.n ?? 0}, lambda ${d?.lambda ?? '-'}, seed bank ${d?.seedBank ?? 0}, spore bank ${d?.propaguleBank ?? 0}, patches ${d?.patches.length ?? 0}, genets/ramets ${d?.genets ?? 0}/${d?.ramets ?? 0}; ${lh ? `${lh.label} (n ${lh.reproducers}, semelparous ${(lh.semelparousShare * 100).toFixed(0)}%, mean lifespan ${lh.meanLifespan_d.toFixed(0)} d)` : 'life history: too few deaths'}`);
  }
  const types: Record<string, number> = {};
  for (const e of s.events) types[e.type] = (types[e.type] ?? 0) + 1;
  console.log(`  events in the log by type: ${JSON.stringify(types)}`);
  console.log(`  cumulative colonizations ${s.counters.colonizations ?? 0}, local extinctions ${s.counters.localExtinctions ?? 0}`);
  const r = (x: number) => Math.round(x * 100) / 100;
  for (const y of s.ledger.filter((x) => x.days >= 365)) {
    const c = closure(y);
    console.log(`  ledger year ${y.year + 1}: GPP ${r(y.carbon.gpp)}, plant resp ${r(y.carbon.autoResp + y.carbon.growthResp)}, decomposers ${r(y.carbon.heteroResp)}, fire ${r(y.carbon.fire)}, herbivores ${r(y.carbon.grazed)} gC/m2; N uptake ${r(y.nitrogen.uptake)}, mineralized ${r(y.nitrogen.mineralized)}, leached ${r(y.nitrogen.leached)}; precip ${r(y.water.precip)}, ET ${r(y.water.evapotranspiration)} mm; closure C ${c.carbon}, W ${c.water}, N ${c.nitrogen}, P ${c.phosphorus}`);
  }
}

test('ten-year demonstration run', () => {
  const seed = process.env.SEED ?? 'demo-1';
  const years = Number(process.env.YEARS ?? 10);
  const s = createSimulation({ seed });
  const t0 = performance.now();
  for (let y = 1; y <= years; y++) {
    for (let d = 0; d < 365; d++) step(s);
    const last = s.census[s.census.length - 1];
    const line = TEMPLATE_ORDER.map((id) => `${id}: ${JSON.stringify(last.byStage[id] ?? {})}`).join('\n   ');
    console.log(`Year ${y} (tick ${s.tick}), individuals ${s.individuals.length}, cohorts ${s.cohorts.length}\n   ${line}`);
  }
  const ms = performance.now() - t0;
  console.log(`Ran ${years * 365} ticks in ${ms.toFixed(0)} ms; state hash ${stateHash(s)}`);
  const keys = Object.keys(s.counters).filter((k) => /^(syngamy|seeds|released|pollination|selfPollination|intragametophytic|doubleFertilization|fertilizationBlocked|fertilizationNoMale|gametangia|ovules)/.test(k)).sort();
  for (const k of keys) console.log(`  ${k} = ${s.counters[k]}`);
  const deaths = Object.entries(s.counters).filter(([k]) => k.startsWith('death:')).sort();
  for (const [k, v] of deaths) console.log(`  ${k} = ${v}`);
  for (const l of s.lineages) console.log(`  lineage ${l.name}: zygotes ${l.zygotes}, max generation ${l.maxGenerationIndex}, mean generation time ${meanGenerationTime_d(l)?.toFixed(0) ?? 'n/a'} d, extinct ${l.extinctTick}`);
  const gen = [...s.census].reverse().find((c) => c.genetics)?.genetics ?? {};
  console.log('Population genetics at the last census (neutral markers):');
  for (const l of s.lineages) {
    const g = gen[l.id];
    if (g) console.log(`  ${l.name}: N ${g.n}, He ${g.He.toFixed(3)}, Ho ${g.Ho?.toFixed(3) ?? 'n/a'}, Fis ${g.Fis?.toFixed(3) ?? 'n/a'}, Fst ${g.Fst?.toFixed(3) ?? 'n/a'}, alleles/locus ${g.allelicRichness.toFixed(1)}, Ne(harmonic) ${g.NeHarmonic?.toFixed(0) ?? 'n/a'}, selfed ${g.selfingShare === null ? 'n/a' : (g.selfingShare * 100).toFixed(0) + '%'}`);
  }
  ecologyReport(s);
  for (const id of TEMPLATE_ORDER) expect(TEMPLATES[id]).toBeDefined();
});

test('ecology demonstration with animal agents', () => {
  const seed = process.env.SEED ?? 'demo-1';
  const years = Number(process.env.ANIMAL_YEARS ?? 4);
  const params = defaultParams();
  params.animals = { pollinators: 80, grazers: 6, frugivores: 12 };
  const s = createSimulation({ seed, params });
  for (let y = 1; y <= years; y++) {
    for (let d = 0; d < 365; d++) step(s);
    const a: Record<string, number> = {};
    for (const x of s.animals) a[x.species] = (a[x.species] ?? 0) + 1;
    console.log(`Animals year ${y}: ${JSON.stringify(a)}; individuals ${s.individuals.length}`);
  }
  const keys = Object.keys(s.counters).filter((k) => /^(animal|seedsDispersedByBirds|seedsDestroyedByBirds|grazerMeals|pollination:)/.test(k)).sort();
  for (const k of keys) console.log(`  ${k} = ${s.counters[k]}`);
  ecologyReport(s);
  console.log(`State hash ${stateHash(s)}`);
});
