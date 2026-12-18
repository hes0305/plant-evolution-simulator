import { useEffect, useState } from 'react';
import { type SimState, stateHash } from '../../engine';
import { serializeExperiment, parseExperiment } from '../../persistence/experiment';
import { saveToBrowser, listBrowserSaves, loadBrowserSave, deleteBrowserSave, type SaveSummary } from '../../persistence/browserStore';

interface Props { getState(): Promise<SimState>; onLoad(s: SimState): void; onMessage(m: string): void }

export function SavePanel({ getState, onLoad, onMessage }: Props) {
  const [name, setName] = useState('My experiment');
  const [saves, setSaves] = useState<SaveSummary[]>([]);
  const [hash, setHash] = useState<string | null>(null);
  const refresh = () => listBrowserSaves().then(setSaves).catch((e) => onMessage(String(e)));
  useEffect(() => { refresh(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const load = (json: string) => {
    try {
      const r = parseExperiment(json);
      onLoad(r.state);
      onMessage(`Loaded "${r.name}" at tick ${r.state.tick} (seed ${r.state.seed}).${r.warnings.length ? ' ' + r.warnings.join(' ') : ''}`);
    } catch (e) { onMessage(`Could not load: ${(e as Error).message}`); }
  };

  return (
    <div className="panel saves">
      <h3>Save and load experiments</h3>
      <p className="muted small">A save holds the seed, simulator version, scenario, all parameters, the full state (including random-number positions and your introductions) and a state hash. Loading it continues the run exactly.</p>
      <div className="row">
        <input value={name} onChange={(e) => setName(e.target.value)} />
        <button onClick={async () => {
          // The full state comes from the engine; while running, this is the state at the moment of the click.
          const full = await getState();
          const blob = new Blob([serializeExperiment(full, name)], { type: 'application/json' });
          const a = document.createElement('a');
          a.href = URL.createObjectURL(blob);
          a.download = `${name.replace(/[^a-z0-9-_]+/gi, '_')}-tick${full.tick}.json`;
          a.click();
          URL.revokeObjectURL(a.href);
        }}>Export JSON</button>
        <label className="button">Import JSON<input type="file" accept="application/json,.json" hidden onChange={async (e) => {
          const f = e.target.files?.[0]; if (!f) return; load(await f.text()); e.target.value = '';
        }} /></label>
        <button onClick={async () => { try { onMessage('Saving…'); const full = await getState(); await saveToBrowser(full, name); onMessage(`Saved "${name}" in this browser at tick ${full.tick}.`); refresh(); } catch (e) { onMessage(String(e)); } }}>Save in browser</button>
      </div>
      <div className="row small">
        <button className="small" onClick={async () => { const full = await getState(); setHash(`${stateHash(full)} at tick ${full.tick}`); }}>Compute state hash</button>
        {hash && <code>{hash}</code>}
      </div>
      <h4>Saved in this browser (IndexedDB)</h4>
      {saves.length === 0 ? <p className="muted small">No browser saves yet.</p> : (
        <table className="grid small">
          <thead><tr><th>Name</th><th>Tick</th><th>Seed</th><th>Saved</th><th /></tr></thead>
          <tbody>{saves.map((s) => (
            <tr key={s.id}>
              <td>{s.name}</td><td>{s.tick}</td><td><code>{s.seed}</code></td><td>{new Date(s.savedAt).toLocaleString()}</td>
              <td>
                <button className="small" onClick={async () => load(await loadBrowserSave(s.id))}>Load</button>{' '}
                <button className="small" onClick={async () => { await deleteBrowserSave(s.id); refresh(); }}>Delete</button>
              </td>
            </tr>
          ))}</tbody>
        </table>
      )}
    </div>
  );
}
