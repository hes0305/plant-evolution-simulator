/**
 * Reproducible demonstration: runs the default scenario for 10 simulated years and prints, per
 * starter template, the population by stage at each year start plus reproduction counters.
 * Run with `npm run demo`.
 */
import { test, expect } from 'vitest';
import { createSimulation, step, stateHash, TEMPLATE_ORDER, TEMPLATES, meanGenerationTime_d } from '../../src/engine';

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
  for (const id of TEMPLATE_ORDER) expect(TEMPLATES[id]).toBeDefined();
});
