import 'fake-indexeddb/auto';
import { describe, it, expect } from 'vitest';
import { runTicks, stateHash, SIM_VERSION, SCHEMA_VERSION, queueCommand } from '../src/engine';
import { serializeExperiment, parseExperiment, SaveFormatError } from '../src/persistence/experiment';
import { saveToBrowser, listBrowserSaves, loadBrowserSave, deleteBrowserSave } from '../src/persistence/browserStore';
import { sim } from './helpers';

describe('experiment save format', () => {
  it('records seed, versions, scenario, parameters and a state hash', () => {
    const s = sim('save-1');
    runTicks(s, 40);
    const f = JSON.parse(serializeExperiment(s, 'test', '2026-01-01T00:00:00Z'));
    expect(f.seed).toBe('save-1');
    expect(f.simVersion).toBe(SIM_VERSION);
    expect(f.schemaVersion).toBe(SCHEMA_VERSION);
    expect(f.tick).toBe(40);
    expect(f.scenario.width).toBe(28);
    expect(f.params.filmThreshold).toBe(0.5);
    expect(f.templateParams.conifer.pollinationToFertilization_d).toBe(30);
    expect(f.state.rng.weather).toHaveLength(4);
    expect(f.stateHash).toBe(stateHash(s));
  });

  it('round-trips the state exactly', () => {
    const s = sim('save-2');
    runTicks(s, 120);
    const loaded = parseExperiment(serializeExperiment(s, 'x')).state;
    expect(stateHash(loaded)).toBe(stateHash(s));
    expect(loaded).toEqual(s);
  });

  it('a loaded run continues exactly as the original would have (including RNG streams and commands)', () => {
    const a = sim('save-3');
    runTicks(a, 100);
    queueCommand(a, { type: 'introduce', templateId: 'fern', cell: 30, count: 2 });
    runTicks(a, 50);
    const b = parseExperiment(serializeExperiment(a, 'mid')).state;
    runTicks(a, 200);
    runTicks(b, 200);
    expect(stateHash(b)).toBe(stateHash(a));
    expect(b.commandLog).toHaveLength(1);
  });

  it('rejects files that are not experiments, have another schema, or were altered', () => {
    const s = sim('save-4');
    const json = serializeExperiment(s, 'x');
    expect(() => parseExperiment('not json')).toThrow(SaveFormatError);
    expect(() => parseExperiment('{"format":"other"}')).toThrow(/Not a plant simulator/);
    const f = JSON.parse(json);
    expect(() => parseExperiment(JSON.stringify({ ...f, schemaVersion: 999 }))).toThrow(/schema/);
    f.state.tick = 12345;
    expect(() => parseExperiment(JSON.stringify(f))).toThrow(/hash mismatch/);
  });

  it('warns but loads when the simulator version differs', () => {
    const s = sim('save-5');
    const f = JSON.parse(serializeExperiment(s, 'x'));
    f.simVersion = '0.0.1';
    const r = parseExperiment(JSON.stringify(f));
    expect(r.warnings[0]).toMatch(/0\.0\.1/);
  });
});

describe('browser saves (IndexedDB)', () => {
  it('saves, lists, loads and deletes', async () => {
    const s = sim('idb');
    runTicks(s, 30);
    const id = await saveToBrowser(s, 'idb test');
    const list = await listBrowserSaves();
    expect(list.find((x) => x.id === id)).toMatchObject({ name: 'idb test', tick: 30, seed: 'idb' });
    const back = parseExperiment(await loadBrowserSave(id)).state;
    expect(stateHash(back)).toBe(stateHash(s));
    await deleteBrowserSave(id);
    expect((await listBrowserSaves()).find((x) => x.id === id)).toBeUndefined();
  });
});
