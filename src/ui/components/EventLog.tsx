import { useState } from 'react';
import { formatDate, type SimState, TEMPLATES } from '../../engine';

export function EventLog({ sim }: { sim: SimState }) {
  const [onlyNotable, setOnlyNotable] = useState(false);
  const events = sim.events.filter((e) => !onlyNotable || e.level !== 'info').slice(-200).reverse();
  return (
    <div className="panel log">
      <div className="row">
        <h3>Event log</h3>
        <label className="small"><input type="checkbox" checked={onlyNotable} onChange={(e) => setOnlyNotable(e.target.checked)} /> notable only</label>
      </div>
      <ul>
        {events.map((e, i) => (
          <li key={`${e.tick}-${i}`} className={e.level}>
            <span className="when">{formatDate(e.tick).replace(/ \(tick.*\)/, '')}</span>
            {e.templateId && <span className="swatch" style={{ background: TEMPLATES[e.templateId].color }} />}
            {e.message}
          </li>
        ))}
      </ul>
    </div>
  );
}
