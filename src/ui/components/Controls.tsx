import { useState } from 'react';
import { SPEEDS, type RunMode } from '../useSimulation';

interface Props {
  mode: RunMode;
  busy: boolean;
  speed: number;
  seed: string;
  onStart(): void;
  onPause(): void;
  onStep(): void;
  onSeason(): void;
  onYear(): void;
  onSpeed(s: number): void;
  onReset(seed: string): void;
}

export function Controls(p: Props) {
  const [seedInput, setSeedInput] = useState(p.seed);
  const running = p.mode === 'running';
  const label = p.mode === 'idle' ? 'Start' : running ? 'Pause' : 'Resume';
  return (
    <div className="controls">
      <button className="primary" onClick={running ? p.onPause : p.onStart} title="Start, pause or resume continuous simulation">{label}</button>
      <button onClick={p.onStep} disabled={p.busy} title="Advance exactly one tick (one day)">Step 1 day</button>
      <button onClick={p.onSeason} disabled={p.busy} title="Run to the first day of the next season">Advance season</button>
      <button onClick={p.onYear} disabled={p.busy} title="Run to the first day of the next year">Advance year</button>
      <label className="speed" title="Days simulated per second of real time">
        Speed
        <input type="range" min={0} max={SPEEDS.length - 1} value={Math.max(0, SPEEDS.indexOf(p.speed as (typeof SPEEDS)[number]))}
          onChange={(e) => p.onSpeed(SPEEDS[Number(e.target.value)])} />
        <span className="speed-value">{p.speed === 0 ? 'max' : `${p.speed} d/s`}</span>
      </label>
      <span className="spacer" />
      <label className="seed" title="Random seed: the same seed, version and settings reproduce the same run">
        Seed
        <input value={seedInput} onChange={(e) => setSeedInput(e.target.value)} spellCheck={false} />
      </label>
      <button onClick={() => p.onReset(seedInput.trim() || 'seed')} title="Rebuild the world from tick 0 with this seed">Reset</button>
      <button onClick={() => { const s = Math.random().toString(36).slice(2, 8); setSeedInput(s); p.onReset(s); }} title="Reset with a new random seed">New seed</button>
    </div>
  );
}
