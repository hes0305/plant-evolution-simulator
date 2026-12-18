import { useState } from 'react';
import {
  type EditableLayer, type PatchKind, type DisturbanceKind, type CommandInput,
  EDITABLE_LAYERS, PARENT_MATERIALS, PRESETS, presetParams, climateNormals, climateAt,
} from '../../engine';
import { ParamInput } from './ParamInput';
import type { SimView } from '../../sync/view';

export type Tool =
  | { kind: 'inspect' }
  | { kind: 'paint'; layer: EditableLayer; mode: 'set' | 'add'; value: number }
  | { kind: 'water'; water: number }
  | { kind: 'barrier'; value: 0 | 1 }
  | { kind: 'habitat'; patch: PatchKind }
  | { kind: 'disturb'; disturb: DisturbanceKind };

export function toolCommand(tool: Tool, cells: number[]): CommandInput | null {
  switch (tool.kind) {
    case 'paint': return { type: 'editCells', cells, layer: tool.layer, mode: tool.mode, value: tool.value };
    case 'water': return { type: 'setWater', cells, water: tool.water };
    case 'barrier': return { type: 'setBarrier', cells, value: tool.value };
    case 'habitat': return { type: 'paintHabitat', cells, kind: tool.patch };
    case 'disturb': return { type: 'disturb', cells, kind: tool.disturb };
    default: return null;
  }
}

const CLIMATE_FIELDS: [string, string][] = [
  ['meanTemp_C', 'Mean annual temperature (degC, at mean elevation)'],
  ['tempAmplitude_C', 'Seasonal temperature amplitude (degC)'],
  ['tempAnomalySD_C', 'Day-to-day temperature variability (SD, degC)'],
  ['precipScale', 'Rainfall multiplier'],
  ['precipSeasonality', 'Rainfall seasonality (-1 dry summers .. 1 wet summers)'],
  ['wetAfterWet', 'Chance of rain after a wet day'],
  ['wetAfterDry', 'Chance of rain after a dry day'],
  ['tempTrend_C_per_decade', 'Warming trend (degC per decade)'],
  ['precipTrend_pct_per_decade', 'Rainfall trend (% per decade)'],
  ['droughtsPerYear', 'Drought spells per year'],
  ['droughtLength_d', 'Mean drought length (days)'],
  ['heatWavesPerYear', 'Heat waves per year'],
  ['heatWaveAnomaly_C', 'Heat-wave temperature excess (degC)'],
  ['lapseRate_C_per_m', 'Lapse rate (degC per m)'],
  ['prevailingWindToward_deg', 'Prevailing wind blows toward (degrees from north)'],
  ['prevailingWindStrength', 'Prevailing wind strength (0 to 1)'],
];

const DISTURBANCE_FIELDS: [string, string][] = [
  ['fireIgnitionsPerYear', 'Fire ignitions per year (hot, dry days)'],
  ['fireSpread', 'Fire spread scale'],
  ['floodToleranceDays', 'Days of flooding before non-tolerant plants are stressed'],
  ['soilTimeAcceleration', 'Soil-process acceleration (x real rates)'],
];

const MONTHS = ['Mar-Apr', 'Apr-May', 'May-Jun', 'Jun-Jul', 'Jul-Aug', 'Aug-Sep', 'Sep-Oct', 'Oct-Nov', 'Nov-Dec', 'Dec-Jan', 'Jan-Feb', 'Feb-Mar'];

interface Props {
  sim: SimView;
  tool: Tool;
  onTool(t: Tool): void;
  brush: number;
  onBrush(r: number): void;
  onCommand(cmd: CommandInput): void;
  onPreset(seed: string, presetId: string): void;
}

export function EnvironmentPanel({ sim, tool, onTool, brush, onBrush, onCommand, onPreset }: Props) {
  const [presetId, setPresetId] = useState('temperate');
  const [seed, setSeed] = useState(sim.seed);
  const [layer, setLayer] = useState<EditableLayer>('pH');
  const [mode, setMode] = useState<'set' | 'add'>('set');
  const [value, setValue] = useState('5');
  const preset = PRESETS.find((p) => p.id === presetId)!;
  const year = sim.tick / 365;
  const normals = climateNormals(sim.params.climate, sim.world.latitude_deg, year);
  const c = sim.params.climate;
  const setParam = (path: string, v: number) => onCommand({ type: 'setParam', path, value: v });
  const paint = (l = layer, m = mode, v = value) => {
    const num = Number(v);
    if (Number.isFinite(num)) onTool({ kind: 'paint', layer: l, mode: m, value: num });
  };
  const toolButton = (label: string, t: Tool, active: boolean) => (
    <button className={active ? 'active' : ''} onClick={() => onTool(t)}>{label}</button>
  );

  return (
    <div className="panel environment">
      <h3>Edit the world</h3>
      <p className="muted small">Choose a tool, then tap or drag on the map. Every edit is recorded with the day it took effect, so a saved experiment replays exactly.</p>
      <div className="row small toolbar">
        {toolButton('Inspect', { kind: 'inspect' }, tool.kind === 'inspect')}
        {toolButton('Soil and terrain', { kind: 'paint', layer, mode, value: Number(value) || 0 }, tool.kind === 'paint')}
        {toolButton('Water', { kind: 'water', water: 2 }, tool.kind === 'water')}
        {toolButton('Barrier', { kind: 'barrier', value: 1 }, tool.kind === 'barrier')}
        {toolButton('Habitat corridor', { kind: 'habitat', patch: 'woodland' }, tool.kind === 'habitat')}
        {toolButton('Disturb', { kind: 'disturb', disturb: 'fire' }, tool.kind === 'disturb')}
      </div>
      {tool.kind !== 'inspect' && (
        <div className="row small">
          Brush radius{' '}
          <input type="range" min={0} max={4} value={brush} onChange={(e) => onBrush(Number(e.target.value))} /> {brush} cell(s)
        </div>
      )}
      {tool.kind === 'paint' && (
        <div className="tool-options small">
          <label>Property{' '}
            <select value={layer} onChange={(e) => { const l = e.target.value as EditableLayer; setLayer(l); paint(l); }}>
              {(Object.keys(EDITABLE_LAYERS) as EditableLayer[]).map((k) => <option key={k} value={k}>{EDITABLE_LAYERS[k].label}</option>)}
            </select>
          </label>
          <div className="row">
            <label><input type="radio" checked={mode === 'set'} onChange={() => { setMode('set'); paint(layer, 'set'); }} /> set to</label>
            <label><input type="radio" checked={mode === 'add'} onChange={() => { setMode('add'); paint(layer, 'add'); }} /> raise or lower by</label>
            {layer === 'parentMaterial' && mode === 'set' ? (
              <select value={value} onChange={(e) => { setValue(e.target.value); paint(layer, mode, e.target.value); }}>
                {PARENT_MATERIALS.map((m, i) => <option key={m.id} value={i}>{m.label}</option>)}
              </select>
            ) : (
              <input className="num-input" inputMode="decimal" value={value} onChange={(e) => { setValue(e.target.value); paint(layer, mode, e.target.value); }} />
            )}
          </div>
          <p className="muted">Range {EDITABLE_LAYERS[layer].min} to {EDITABLE_LAYERS[layer].max}. Changing elevation recomputes slope, drainage, wetness and microclimate; soil edits recompute water capacity and fertility.</p>
        </div>
      )}
      {tool.kind === 'water' && (
        <div className="row small">
          {([[2, 'Pond'], [1, 'Stream'], [3, 'Marsh'], [0, 'Dry ground']] as [number, string][]).map(([w, l]) => (
            <label key={w}><input type="radio" checked={tool.water === w} onChange={() => onTool({ kind: 'water', water: w })} /> {l}</label>
          ))}
        </div>
      )}
      {tool.kind === 'barrier' && (
        <div className="row small">
          <label><input type="radio" checked={tool.value === 1} onChange={() => onTool({ kind: 'barrier', value: 1 })} /> Build barrier</label>
          <label><input type="radio" checked={tool.value === 0} onChange={() => onTool({ kind: 'barrier', value: 0 })} /> Remove</label>
          <span className="muted">Barriers block establishment, seed, spore and pollen dispersal, and fire.</span>
        </div>
      )}
      {tool.kind === 'habitat' && (
        <div className="row small">
          {(['woodland', 'meadow', 'wetHollow', 'rockOutcrop'] as PatchKind[]).map((k) => (
            <label key={k}><input type="radio" checked={tool.patch === k} onChange={() => onTool({ kind: 'habitat', patch: k })} /> {k}</label>
          ))}
          <span className="muted">Paint strips of habitat to connect patches (corridors); it also removes barriers.</span>
        </div>
      )}
      {tool.kind === 'disturb' && (
        <div className="row small">
          {([['fire', 'Start a fire (spreads)'], ['clear', 'Clear all plants'], ['flood', 'Flood'], ['erode', 'Erosion (strip soil)']] as [DisturbanceKind, string][]).map(([k, l]) => (
            <label key={k}><input type="radio" checked={tool.disturb === k} onChange={() => onTool({ kind: 'disturb', disturb: k })} /> {l}</label>
          ))}
        </div>
      )}

      <h3>Climate (long-term statistics)</h3>
      <p className="muted small">Weather is drawn each day from these statistics. Changes take effect from the next day and are recorded. Effective now: mean {climateAt(c, year).meanTemp_C.toFixed(1)} degC, rainfall x {climateAt(c, year).precipFactor.toFixed(2)}.</p>
      <table className="kv small"><tbody>
        <tr><th>Latitude (degrees)</th><td><ParamInput value={sim.world.latitude_deg} onCommit={(v) => setParam('world.latitude_deg', v)} /></td></tr>
        {CLIMATE_FIELDS.map(([k, label]) => (
          <tr key={k}><th>{label}</th><td><ParamInput value={(c as unknown as Record<string, number>)[k]} onCommit={(v) => setParam(`climate.${k}`, v)} /></td></tr>
        ))}
        {DISTURBANCE_FIELDS.map(([k, label]) => (
          <tr key={k}><th>{label}</th><td><ParamInput value={(sim.params as unknown as Record<string, number>)[k]} onCommit={(v) => setParam(k, v)} /></td></tr>
        ))}
      </tbody></table>
      <details className="small"><summary>Expected monthly climate (normals) this year</summary>
        <table className="grid small"><thead><tr><th>Month</th><th>Mean temp</th><th>Rain</th><th>Wet days</th><th>Day length</th></tr></thead>
          <tbody>{normals.map((m) => <tr key={m.month}><td>{MONTHS[m.month]}</td><td className="num">{m.meanTemp_C} degC</td><td className="num">{m.precip_mm} mm</td><td className="num">{m.wetDays}</td><td className="num">{m.dayLength_h} h</td></tr>)}</tbody>
        </table>
        <p className="muted">Months start at the spring equinox (day 0). Rain is the expected total including the effect of drought spells.</p>
      </details>
      <details className="small" open><summary>Observed climate by year (weather actually drawn)</summary>
        <table className="grid small"><thead><tr><th>Year</th><th>Mean temp</th><th>Rain</th><th>Frost days</th><th>Days over 30 degC</th><th>Drought days</th><th>Heat-wave days</th><th>Fires (cells)</th></tr></thead>
          <tbody>{sim.climateLog.slice(-12).map((y) => (
            <tr key={y.year}><td>{y.year + 1}{y.days < 365 ? ` (${y.days} d)` : ''}</td><td className="num">{y.meanTemp_C.toFixed(1)}</td><td className="num">{Math.round(y.precip_mm)} mm</td><td className="num">{y.frostDays}</td><td className="num">{y.hotDays}</td><td className="num">{y.droughtDays}</td><td className="num">{y.heatWaveDays}</td><td className="num">{y.fires} ({y.burnedCells})</td></tr>
          ))}</tbody>
        </table>
      </details>

      <h3>Start a new world from a preset</h3>
      <div className="row small">
        <select value={presetId} onChange={(e) => setPresetId(e.target.value)}>
          {PRESETS.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
        </select>
        <label>Seed <input value={seed} onChange={(e) => setSeed(e.target.value)} size={10} /></label>
        <button onClick={() => onPreset(seed || 'preset', presetId)}>Build world</button>
      </div>
      <p className="small">{preset.description}</p>
      <p className="muted small">{preset.scenario.width} x {preset.scenario.height} cells of {preset.scenario.cellSize_m} m, latitude {preset.scenario.latitude_deg} degrees, mean temperature {presetParams(preset).climate.meanTemp_C} degC. All values stay editable after the world is built.</p>
    </div>
  );
}
