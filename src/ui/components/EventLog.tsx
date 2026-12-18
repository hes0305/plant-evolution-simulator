import { useMemo, useState } from 'react';
import { formatDate, TEMPLATES } from '../../engine';
import type { SimView } from '../../sync/view';

/** Event groups for the log filter (stage 5). Types not listed fall under "Other". */
const GROUPS: [string, string, string[]][] = [
  ['all', 'All events', []],
  ['ecology', 'Populations and communities', ['colonization', 'localExtinction', 'recruitmentPulse', 'bloom', 'crash', 'extinction', 'firstSeeds']],
  ['animals', 'Animals', ['animalExtinction', 'animalImmigration']],
  ['disturbance', 'Disturbance', ['fire', 'disturbance']],
  ['evolution', 'Lineages and evolution', ['generation', 'speciation', 'polyploidy', 'introduction', 'founders', 'lineage']],
  ['edits', 'Edits and calendar', ['edit', 'calendar', 'start']],
];

export function EventLog({ sim }: { sim: SimView }) {
  const [onlyNotable, setOnlyNotable] = useState(false);
  const [group, setGroup] = useState('all');
  const [lineage, setLineage] = useState<string>('');
  const types = GROUPS.find((g) => g.at(0) === group)?.[2] ?? [];
  const known = useMemo(() => new Set(GROUPS.flatMap((g) => g[2])), []);
  const events = sim.events.filter((e) => {
    if (onlyNotable && e.level === 'info') return false;
    if (group === 'other') return !known.has(e.type);
    if (group !== 'all' && !types.includes(e.type)) return false;
    if (lineage && e.templateId !== lineage) return false;
    return true;
  }).slice(-200).reverse();
  return (
    <div className="panel log">
      <div className="row">
        <h3>Event log</h3>
        <select value={group} onChange={(e) => setGroup(e.target.value)} aria-label="Event type">
          {GROUPS.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
          <option value="other">Other</option>
        </select>
        <select value={lineage} onChange={(e) => setLineage(e.target.value)} aria-label="Organism">
          <option value="">All organisms</option>
          {Object.values(TEMPLATES).map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
        </select>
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
        {events.length === 0 && <li className="muted">No events match.</li>}
      </ul>
    </div>
  );
}
