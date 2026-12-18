/** Public engine API. The engine has no React or DOM dependencies. */
export * from './core/types';
export * from './core/clock';
export * from './core/params';
export * from './core/rng';
export { createSimulation, step, runTicks, runUntil, advanceSeason, advanceYear, queueCommand, PIPELINE, defaultTemplateParams, createContext } from './core/simulation';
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
