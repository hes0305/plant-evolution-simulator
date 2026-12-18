/**
 * Local saves in IndexedDB (no server). Each record keeps the serialized experiment JSON plus a few
 * fields for listing. The IDBFactory can be injected for tests.
 */
import { serializeExperiment } from './experiment';
import type { SimState } from '../engine/core/types';

const DB_NAME = 'plant-evolution-simulator';
const STORE = 'saves';
const DB_VERSION = 1;

export interface SaveSummary {
  id: number;
  name: string;
  savedAt: string;
  seed: string;
  tick: number;
  simVersion: string;
}

interface SaveRecord extends Omit<SaveSummary, 'id'> { id?: number; json: string }

function openDb(factory: IDBFactory): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = factory.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: 'id', autoIncrement: true });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function tx<T>(factory: IDBFactory, mode: IDBTransactionMode, fn: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return openDb(factory).then((db) => new Promise<T>((resolve, reject) => {
    const t = db.transaction(STORE, mode);
    const req = fn(t.objectStore(STORE));
    t.oncomplete = () => { db.close(); resolve(req.result); };
    t.onerror = () => { db.close(); reject(t.error); };
  }));
}

function defaultFactory(): IDBFactory {
  if (typeof indexedDB === 'undefined') throw new Error('IndexedDB is not available in this browser.');
  return indexedDB;
}

export async function saveToBrowser(state: SimState, name: string, factory: IDBFactory = defaultFactory()): Promise<number> {
  const rec: SaveRecord = { name, savedAt: new Date().toISOString(), seed: state.seed, tick: state.tick, simVersion: state.simVersion, json: serializeExperiment(state, name) };
  const key = await tx(factory, 'readwrite', (s) => s.add(rec));
  return key as number;
}

export async function listBrowserSaves(factory: IDBFactory = defaultFactory()): Promise<SaveSummary[]> {
  const all = await tx<SaveRecord[]>(factory, 'readonly', (s) => s.getAll() as IDBRequest<SaveRecord[]>);
  return all.map(({ json: _json, ...rest }) => rest as SaveSummary).sort((a, b) => b.id - a.id);
}

export async function loadBrowserSave(id: number, factory: IDBFactory = defaultFactory()): Promise<string> {
  const rec = await tx<SaveRecord | undefined>(factory, 'readonly', (s) => s.get(id) as IDBRequest<SaveRecord | undefined>);
  if (!rec) throw new Error(`No save with id ${id}`);
  return rec.json;
}

export async function deleteBrowserSave(id: number, factory: IDBFactory = defaultFactory()): Promise<void> {
  await tx(factory, 'readwrite', (s) => s.delete(id));
}
