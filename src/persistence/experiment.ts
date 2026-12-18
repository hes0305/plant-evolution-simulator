/**
 * Experiment save format (JSON). A save carries everything needed to reproduce and continue a run:
 * the random seed, simulation version, schema version, scenario settings, global and lineage
 * parameters, the full simulation state (including every RNG stream position and the user command
 * log), and a state hash so a corrupted or hand-edited file is detected on load.
 */
import type { SimState } from '../engine/core/types';
import { SCHEMA_VERSION, SIM_VERSION } from '../engine/core/params';
import { stateHash } from '../engine/core/hash';

export const SAVE_FORMAT = 'plant-evolution-simulator/experiment';

export interface ExperimentFile {
  format: typeof SAVE_FORMAT;
  schemaVersion: number;
  simVersion: string;
  name: string;
  /** Wall-clock save time; metadata only, never read by the engine. */
  savedAt: string;
  seed: string;
  tick: number;
  scenario: SimState['scenario'];
  params: SimState['params'];
  templateParams: SimState['templateParams'];
  stateHash: string;
  state: SimState;
}

export function toExperiment(state: SimState, name: string, savedAt = new Date().toISOString()): ExperimentFile {
  const snapshot = structuredClone(state);
  return {
    format: SAVE_FORMAT,
    schemaVersion: SCHEMA_VERSION,
    simVersion: SIM_VERSION,
    name,
    savedAt,
    seed: snapshot.seed,
    tick: snapshot.tick,
    scenario: snapshot.scenario,
    params: snapshot.params,
    templateParams: snapshot.templateParams,
    stateHash: stateHash(snapshot),
    state: snapshot,
  };
}

export function serializeExperiment(state: SimState, name: string, savedAt?: string): string {
  return JSON.stringify(toExperiment(state, name, savedAt));
}

export interface LoadResult {
  state: SimState;
  name: string;
  warnings: string[];
}

export class SaveFormatError extends Error {}

export function parseExperiment(json: string): LoadResult {
  let data: unknown;
  try {
    data = JSON.parse(json);
  } catch {
    throw new SaveFormatError('Not a JSON file.');
  }
  const f = data as Partial<ExperimentFile>;
  if (!f || f.format !== SAVE_FORMAT) throw new SaveFormatError('Not a plant simulator experiment file.');
  if (f.schemaVersion !== SCHEMA_VERSION) throw new SaveFormatError(`Unsupported save schema ${f.schemaVersion}; this build reads schema ${SCHEMA_VERSION}.`);
  if (!f.state || typeof f.seed !== 'string') throw new SaveFormatError('The file has no simulation state or seed.');
  const warnings: string[] = [];
  if (f.simVersion !== SIM_VERSION) {
    warnings.push(`Saved with simulator ${f.simVersion}; this is ${SIM_VERSION}. The run continues, but results may differ from a replay in the original version.`);
  }
  const h = stateHash(f.state);
  if (h !== f.stateHash) throw new SaveFormatError('State hash mismatch: the file was modified or corrupted.');
  if (f.state.seed !== f.seed) throw new SaveFormatError('Seed in the header does not match the state.');
  return { state: f.state, name: f.name ?? 'Untitled', warnings };
}
