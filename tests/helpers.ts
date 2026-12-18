import { createSimulation, defaultParams, type ScenarioSettings, type SimParams, type SimState, type TemplateId } from '../src/engine';

/** A smaller world than the default demo, for fast tests. */
export function smallScenario(templates: TemplateId[] = ['moss', 'selaginella', 'fern', 'conifer', 'annualHerb'], scale = 1): ScenarioSettings {
  const all: ScenarioSettings['founders'] = [
    { templateId: 'moss', count: Math.round(14 * scale), region: { x0: 0, y0: 10, x1: 27, y1: 17 } },
    { templateId: 'selaginella', count: Math.round(20 * scale), region: { x0: 0, y0: 10, x1: 18, y1: 17 } },
    { templateId: 'fern', count: Math.round(14 * scale), region: { x0: 0, y0: 8, x1: 14, y1: 17 } },
    { templateId: 'conifer', count: Math.round(8 * scale), region: { x0: 0, y0: 2, x1: 27, y1: 11 } },
    { templateId: 'annualHerb', count: Math.round(30 * scale), region: { x0: 8, y0: 0, x1: 27, y1: 11 } },
  ];
  return {
    name: 'Small test world', width: 28, height: 18, cellSize_m: 1, latitude_deg: 45, patchCount: 8,
    founders: all.filter((f) => templates.includes(f.templateId)),
  };
}

export function sim(seed: string, templates?: TemplateId[], mutate?: (p: SimParams) => void): SimState {
  const params = defaultParams();
  mutate?.(params);
  return createSimulation({ seed, scenario: smallScenario(templates), params });
}

export function counter(s: SimState, key: string): number {
  return s.counters[key] ?? 0;
}

/** A 28 x 18 test world with an explicit founder list (dry at the top, wet at the bottom). */
export function world(seed: string, founders: ScenarioSettings['founders'], mutate?: (p: SimParams) => void): SimState {
  const params = defaultParams();
  mutate?.(params);
  return createSimulation({
    seed, params,
    scenario: { name: 'Stage-2 test world', width: 28, height: 18, cellSize_m: 1, latitude_deg: 45, patchCount: 8, founders },
  });
}
