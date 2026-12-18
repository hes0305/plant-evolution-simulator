/**
 * Ecological niches as tolerance curves (reaction norms) [A] (stage 4).
 *
 * Performance is not one fitness number: daily carbon gain is the product of separate factors
 * (0..1), each a tolerance curve of one environmental condition, shaped by the lineage's template
 * niche (NICHES, editable template parameters) and by heritable traits:
 *
 *   light       I / (I + I_half),   I_half = 10 mol m-2 d-1 x exp(-0.35 x shadeTolerance)
 *   temperature triangular response between tBase, tOpt (+ thermalTolerance) and 35 degC, using the
 *               cell's microclimate temperature
 *   water       soil moisture between the wilting fraction and 0.5 (vascular); hydration (poikilohydric)
 *   nutrients   root or surface uptake of the cell's available nutrients (physiology.ts)
 *   pH          peak x exp(-0.5 ((pH - opt) / breadth)^2), opt = pHOpt + 0.5 x pHOptimum,
 *               breadth = pHBreadth x exp(0.25 x pHBreadth trait), peak = exp(-0.12 x max(0, pHBreadth trait))
 *               (a generalist pays with a lower peak: the specialist-generalist trade-off)
 *   salinity    1 / (1 + (EC / EC_tol)^2), EC_tol = salinityTol_dSm x exp(0.4 x mineralTolerance)
 *   metals      1 - min(0.95, 0.9 x (metals + 0.6 x Al toxicity) x exp(-0.7 x metalTolerance))
 *   flooding    1 - waterlogging x 0.8 x (1 - tolerance), tolerance = 1 - (1 - floodTol) x exp(-0.5 x floodTolerance)
 *   heat        1 above nothing; falls by 0.15 per degC of daily maximum above heatMax_C + 2 x heatTolerance
 *
 * Each tolerance trait has a cost through pleiotropy in the genetic architecture (shade tolerance
 * lowers photosynthesis, flood tolerance lowers drought tolerance, metal tolerance raises
 * respiration, heat tolerance lowers frost tolerance, salinity tolerance lowers photosynthesis), so
 * specialization involves trade-offs. Niche expansion, contraction and shifts happen when selection
 * moves these traits; the realized niche of each lineage (environment at occupied cells) is
 * recorded at every census.
 */
import type { Individual, SimState, TemplateId } from '../core/types';
import { WATER } from '../core/types';
import { aluminiumToxicity } from '../environment/geology';

export interface TemplateNiche {
  pHOpt: number;
  pHBreadth: number;
  /** Tolerance of waterlogging and flooding, 0..1. */
  floodTol: number;
  /** Daily maximum temperature (degC) above which heat damage begins. */
  heatMax_C: number;
  /** Salinity (dS m-1) at which growth is halved. */
  salinityTol_dSm: number;
  /** Preferred wetness index (used only to place founders in presets). */
  moistPref: number;
}

/** Template niches [A]: directions from the organisms each template stands for; values are model choices. */
export const NICHES: Record<TemplateId, TemplateNiche> = {
  moss: { pHOpt: 6.0, pHBreadth: 2.2, floodTol: 0.5, heatMax_C: 32, salinityTol_dSm: 2, moistPref: 0.7 },
  liverwort: { pHOpt: 6.3, pHBreadth: 1.9, floodTol: 0.6, heatMax_C: 30, salinityTol_dSm: 2, moistPref: 0.8 },
  hornwort: { pHOpt: 6.5, pHBreadth: 1.8, floodTol: 0.5, heatMax_C: 32, salinityTol_dSm: 2, moistPref: 0.75 },
  clubmoss: { pHOpt: 5.0, pHBreadth: 1.6, floodTol: 0.2, heatMax_C: 30, salinityTol_dSm: 1.5, moistPref: 0.5 },
  selaginella: { pHOpt: 6.5, pHBreadth: 2.2, floodTol: 0.4, heatMax_C: 33, salinityTol_dSm: 2, moistPref: 0.7 },
  fern: { pHOpt: 5.8, pHBreadth: 2.0, floodTol: 0.3, heatMax_C: 32, salinityTol_dSm: 2, moistPref: 0.65 },
  waterFern: { pHOpt: 7.0, pHBreadth: 2.2, floodTol: 1, heatMax_C: 34, salinityTol_dSm: 3, moistPref: 0.95 },
  conifer: { pHOpt: 5.5, pHBreadth: 2.2, floodTol: 0.15, heatMax_C: 36, salinityTol_dSm: 2.5, moistPref: 0.4 },
  cycad: { pHOpt: 6.5, pHBreadth: 2.0, floodTol: 0.1, heatMax_C: 40, salinityTol_dSm: 3, moistPref: 0.3 },
  ginkgo: { pHOpt: 6.5, pHBreadth: 2.4, floodTol: 0.2, heatMax_C: 38, salinityTol_dSm: 3, moistPref: 0.45 },
  ephedra: { pHOpt: 7.6, pHBreadth: 2.0, floodTol: 0.05, heatMax_C: 42, salinityTol_dSm: 6, moistPref: 0.15 },
  annualHerb: { pHOpt: 6.8, pHBreadth: 2.4, floodTol: 0.2, heatMax_C: 36, salinityTol_dSm: 3, moistPref: 0.35 },
  perennialHerb: { pHOpt: 6.5, pHBreadth: 2.2, floodTol: 0.3, heatMax_C: 35, salinityTol_dSm: 3, moistPref: 0.45 },
  windShrub: { pHOpt: 6.2, pHBreadth: 2.2, floodTol: 0.7, heatMax_C: 35, salinityTol_dSm: 3, moistPref: 0.75 },
};

export const NICHE_PARAM_NAMES = ['pHOpt', 'pHBreadth', 'floodTol', 'heatMax_C', 'salinityTol_dSm', 'moistPref'] as const;

export interface EnvFactors {
  light: number;
  temperature: number;
  water: number;
  nutrients: number;
  pH: number;
  salinity: number;
  metals: number;
  flood: number;
  heat: number;
}

export const FACTOR_NAMES: (keyof EnvFactors)[] = ['light', 'temperature', 'water', 'nutrients', 'pH', 'salinity', 'metals', 'flood', 'heat'];

export function lightHalfSat(ind: Individual): number {
  return 10 * Math.exp(-0.35 * (ind.traits.shadeTolerance ?? 0));
}

export function pHFactor(tp: Record<string, number>, traits: Record<string, number>, pH: number): number {
  const tb = traits.pHBreadth ?? 0;
  const opt = (tp.pHOpt ?? 6.5) + 0.5 * (traits.pHOptimum ?? 0);
  const br = (tp.pHBreadth ?? 1.5) * Math.exp(0.25 * tb);
  return Math.exp(-0.12 * Math.max(0, tb)) * Math.exp(-0.5 * ((pH - opt) / br) ** 2);
}

export function salinityFactor(tp: Record<string, number>, traits: Record<string, number>, ec: number): number {
  const tol = (tp.salinityTol_dSm ?? 2) * Math.exp(0.4 * (traits.mineralTolerance ?? 0));
  return 1 / (1 + (ec / tol) ** 2);
}

export function metalFactor(traits: Record<string, number>, metals: number, pH: number): number {
  const stress = metals + 0.6 * aluminiumToxicity(pH);
  return 1 - Math.min(0.95, 0.9 * stress * Math.exp(-0.7 * (traits.metalTolerance ?? 0)));
}

/** Waterlogging 0..1: flooded or open-water ground 1, saturated soil 0.6, marsh 0.5. */
export function waterlogging(state: SimState, cell: number): number {
  const L = state.world.layers;
  if (L.floodDays[cell] > 0 || L.water[cell] === WATER.pond || L.water[cell] === WATER.stream) return 1;
  if (L.water[cell] === WATER.marsh) return 0.5;
  return L.soilWater_mm[cell] / Math.max(1, L.whc_mm[cell]) > 0.95 ? 0.6 : 0;
}

export function floodFactor(tp: Record<string, number>, traits: Record<string, number>, logging: number): number {
  const tol = 1 - (1 - (tp.floodTol ?? 0.3)) * Math.exp(-0.5 * (traits.floodTolerance ?? 0));
  return 1 - logging * 0.8 * (1 - tol);
}

export function heatFactor(tp: Record<string, number>, traits: Record<string, number>, tmax: number): number {
  const lim = (tp.heatMax_C ?? 35) + 2 * (traits.heatTolerance ?? 0);
  return tmax <= lim ? 1 : Math.max(0.1, 1 - 0.15 * (tmax - lim));
}

/** Product of the edaphic and stress factors that do not depend on light, water or nutrients. */
export function edaphicFactors(state: SimState, ind: Individual, tp: Record<string, number>, poikilohydric: boolean) {
  const L = state.world.layers;
  const c = ind.cell;
  const t = ind.traits;
  const pH = pHFactor(tp, t, L.pH[c]);
  const salinity = salinityFactor(tp, t, L.salinity_dSm[c]);
  const metals = metalFactor(t, L.metals[c], L.pH[c]);
  const flood = poikilohydric ? 1 : floodFactor(tp, t, waterlogging(state, c));
  const heat = heatFactor(tp, t, state.weather.tmax_C + L.tempOffset_C[c]);
  return { pH, salinity, metals, flood, heat };
}

/** Rough founder-placement suitability 0..1 for a template in a cell (presets). */
export function placementSuitability(state: SimState, templateId: TemplateId, cell: number): number {
  const L = state.world.layers;
  const tp = state.templateParams[templateId];
  const none = {} as Record<string, number>;
  const moist = Math.exp(-0.5 * ((L.wetness[cell] - (tp.moistPref ?? 0.5)) / 0.25) ** 2);
  return pHFactor(tp, none, L.pH[cell]) * salinityFactor(tp, none, L.salinity_dSm[cell]) * metalFactor(none, L.metals[cell], L.pH[cell])
    * floodFactor(tp, none, waterlogging(state, cell)) * moist;
}

export interface RealizedNiche {
  n: number;
  pH: [number, number];
  moisture: [number, number];
  tempOffset_C: [number, number];
  light: [number, number];
  salinity_dSm: [number, number];
  metals: [number, number];
  /** Mean heritable niche traits of the sampled individuals. */
  traits: Record<string, number>;
}

const NICHE_TRAITS = ['pHOptimum', 'pHBreadth', 'shadeTolerance', 'floodTolerance', 'metalTolerance', 'heatTolerance', 'mineralTolerance', 'waterUse'];

/** Environment (mean, sd) at cells occupied by living free-living individuals, per lineage. */
export function realizedNiches(state: SimState): Record<number, RealizedNiche> {
  const L = state.world.layers;
  const acc = new Map<number, { xs: number[][]; tr: number[] }>();
  for (const ind of state.individuals) {
    if (!ind.alive || ind.stage === 'seed' || ind.hostId !== null) continue;
    let a = acc.get(ind.lineageId);
    if (!a) { a = { xs: [[], [], [], [], [], []], tr: new Array(NICHE_TRAITS.length).fill(0) }; acc.set(ind.lineageId, a); }
    const c = ind.cell;
    a.xs[0].push(L.pH[c]);
    a.xs[1].push(L.soilWater_mm[c] / Math.max(1, L.whc_mm[c]));
    a.xs[2].push(L.tempOffset_C[c]);
    a.xs[3].push(L.canopyOpenness[c]);
    a.xs[4].push(L.salinity_dSm[c]);
    a.xs[5].push(L.metals[c]);
    NICHE_TRAITS.forEach((t, k) => { a.tr[k] += ind.traits[t] ?? 0; });
  }
  const ms = (v: number[]): [number, number] => {
    const m = v.reduce((x, y) => x + y, 0) / v.length;
    const sd = v.length > 1 ? Math.sqrt(v.reduce((x, y) => x + (y - m) ** 2, 0) / (v.length - 1)) : 0;
    return [Math.round(m * 1000) / 1000 || 0, Math.round(sd * 1000) / 1000 || 0];
  };
  const out: Record<number, RealizedNiche> = {};
  for (const [id, a] of [...acc.entries()].sort((x, y) => x[0] - y[0])) {
    const n = a.xs[0].length;
    out[id] = {
      n, pH: ms(a.xs[0]), moisture: ms(a.xs[1]), tempOffset_C: ms(a.xs[2]), light: ms(a.xs[3]), salinity_dSm: ms(a.xs[4]), metals: ms(a.xs[5]),
      traits: Object.fromEntries(NICHE_TRAITS.map((t, k) => [t, Math.round((a.tr[k] / n) * 1000) / 1000 || 0])),
    };
  }
  return out;
}
