/** Public engine API. The engine has no React or DOM dependencies. */
export * from './core/types';
export * from './core/clock';
export * from './core/params';
export * from './core/rng';
export { createSimulation, step, runTicks, runUntil, advanceSeason, advanceYear, queueCommand, applyPendingCommands, PIPELINE, defaultTemplateParams, createContext } from './core/simulation';
export { stateHash, canonicalJSON } from './core/hash';
export { TEMPLATES, TEMPLATE_ORDER, CLADE_ORDER, CLADE_LABEL } from './lifecycles/registry';
export type { LifeCycleTemplate, StageDef, TransitionDef } from './lifecycles/types';
export { meanGenerationTime_d } from './speciation/lineages';
export { takeCensus } from './ecology/census';
export { cellLabel, cellXY, cellIndex, soilMoistureFraction } from './environment/world';
export { LOCI } from './genetics/genome';
export { popGenStats, traitSummary, demeOf, type PopGenRecord } from './speciation/popgen';
export { TRAITS, TRAIT_NAMES, CHROMOSOMES, LOCUS_INDEX, express } from './genetics/genome';
export { NODES, MODULES, SIGNALS, REG_LOCI } from './genetics/grn';
export { mod, modRef } from './ecology/development';
export { PRESETS, presetParams, type Preset } from './environment/presets';
export { EDITABLE_LAYERS, brushCells } from './environment/editing';
export { PARENT_MATERIALS, PM_INDEX } from './environment/geology';
export { climateNormals, type MonthNormal } from './environment/climate';
export { climateAt } from './environment/weather';
export { NICHES, FACTOR_NAMES, type RealizedNiche } from './ecology/niche';
export { performanceBreakdown } from './ecology/physiology';
// Stage 5: life histories, demography, interactions, animals, ecosystem budgets, sandbox.
export { summarizeLifeHistory, switchProbability, type LifeHistorySummary } from './ecology/lifeHistory';
export { closure, emptyLedgerYear, N_REF_G, P_REF_G, type Closure } from './ecology/ledger';
export { ANIMAL_SPECS, FLESHY_FRUITED } from './ecology/animals';
export { shiftGenome, describeShift } from './ecology/sandbox';
