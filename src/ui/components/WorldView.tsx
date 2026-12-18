import { useEffect, useRef } from 'react';
import type { PointerEvent as RPointerEvent } from 'react';
import type { TemplateId } from '../../engine';
import { renderWorld, LAYER_LABELS, type MapLayer } from '../../rendering/worldRenderer';
import type { SimView } from '../../sync/view';

interface Props {
  sim: SimView;
  version: number;
  layer: MapLayer;
  onLayer(l: MapLayer): void;
  showIndividuals: boolean;
  onShowIndividuals(v: boolean): void;
  hidden: Set<TemplateId>;
  selectedCell: number | null;
  onSelectCell(c: number): void;
  introduce: TemplateId | null;
  /** When set, taps and drags paint with the active editing tool instead of selecting. */
  painting: boolean;
  onPaintCell(c: number): void;
}

const CELL_PX = 16;

export function WorldView(p: Props) {
  const ref = useRef<HTMLCanvasElement>(null);
  const drag = useRef<{ last: number } | null>(null);
  const cellAt = (e: RPointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const sx = (e.clientX - rect.left) * (width * CELL_PX / rect.width);
    const sy = (e.clientY - rect.top) * (height * CELL_PX / rect.height);
    const x = Math.floor(sx / CELL_PX), y = Math.floor(sy / CELL_PX);
    return x >= 0 && y >= 0 && x < width && y < height ? y * width + x : -1;
  };
  const { width, height } = p.sim.world;
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const g = c.getContext('2d');
    if (!g) return;
    renderWorld(g, p.sim, { cellPx: CELL_PX, layer: p.layer, showIndividuals: p.showIndividuals, hidden: p.hidden, selectedCell: p.selectedCell });
  }, [p.sim, p.version, p.layer, p.showIndividuals, p.hidden, p.selectedCell]);

  return (
    <div className="world">
      <div className="world-toolbar">
        <label>Map layer{' '}
          <select value={p.layer} onChange={(e) => p.onLayer(e.target.value as MapLayer)}>
            {(Object.keys(LAYER_LABELS) as MapLayer[]).map((l) => <option key={l} value={l}>{LAYER_LABELS[l]}</option>)}
          </select>
        </label>
        <label><input type="checkbox" checked={p.showIndividuals} onChange={(e) => p.onShowIndividuals(e.target.checked)} /> Show plants</label>
        <span className="hint">{p.painting ? 'Tap or drag to edit (World tab)' : p.introduce ? 'Click a cell to introduce founders' : 'Click a cell to inspect it'} · {width} x {height} cells of {p.sim.world.cellSize_m} m</span>
      </div>
      <canvas
        ref={ref}
        width={width * CELL_PX}
        height={height * CELL_PX}
        className={p.painting ? 'painting' : p.introduce ? 'introducing' : ''}
        style={p.painting ? { touchAction: 'none' } : undefined}
        onPointerDown={(e) => {
          const c = cellAt(e);
          if (c < 0) return;
          if (p.painting) {
            e.currentTarget.setPointerCapture(e.pointerId);
            drag.current = { last: c };
            p.onPaintCell(c);
          } else p.onSelectCell(c);
        }}
        onPointerMove={(e) => {
          if (!drag.current || !p.painting) return;
          const c = cellAt(e);
          if (c >= 0 && c !== drag.current.last) { drag.current.last = c; p.onPaintCell(c); }
        }}
        onPointerUp={() => { drag.current = null; }}
        onPointerCancel={() => { drag.current = null; }}
      />
    </div>
  );
}
