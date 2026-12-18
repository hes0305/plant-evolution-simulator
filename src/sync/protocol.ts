/** Messages between the page and the engine worker. */
import type { CommandInput, SimState } from '../engine';
import type { CellDetail, SimView, TraitQuery, TraitSummaryData } from './view';

export type RunTarget = 'season' | 'year';

export type ToWorker =
  | { type: 'setState'; state: SimState }
  | { type: 'run'; speed: number }
  | { type: 'pause' }
  | { type: 'speed'; speed: number }
  | { type: 'step' }
  | { type: 'runTo'; target: RunTarget }
  | { type: 'commands'; cmds: CommandInput[]; apply: boolean }
  | { type: 'getState'; id: number }
  | { type: 'queryCell'; id: number; cell: number }
  | { type: 'queryTraits'; id: number; q: TraitQuery }
  | { type: 'ack' };

export type ViewReason = 'init' | 'tick' | 'paused' | 'step' | 'target' | 'edit';

export type FromWorker =
  | { type: 'ready' }
  | { type: 'view'; view: SimView; censusReplace: boolean; reason: ViewReason; msPerTick: number }
  | { type: 'state'; id: number; state: SimState }
  | { type: 'cell'; id: number; detail: CellDetail }
  | { type: 'traits'; id: number; data: TraitSummaryData }
  | { type: 'error'; message: string };
