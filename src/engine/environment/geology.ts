/**
 * Geology and soils [A] (stage 4). Geology (parent material) is a static property of each cell;
 * soil is a set of dynamic properties that start from the parent material, topography and
 * vegetation and then change through slow soil processes. The two are linked only through these
 * documented processes (weathering supplies cations and phosphorus; carbonate parent material
 * buffers pH; ultramafic rock supplies Mg and toxic metals; marine sediments supply salts).
 *
 * Units: depth cm; sand, clay and organic matter %; pH units; salinity dS m-1 (electrical
 * conductivity of the saturation extract); nutrient pools are plant-available indices 0..1
 * relative to a fertile reference soil (not kg ha-1) [A]; litter gC m-2.
 *
 * Slow processes (every `soilStep_d` days, rates per year x `soilTimeAcceleration` [S]):
 *  - weathering: cation and P supply toward the parent material's potential, faster when warm and
 *    moist; soil deepens slowly (soil formation);
 *  - leaching: water percolating below the root zone removes base cations, N and salts; pH falls
 *    as base saturation falls, except where carbonates buffer it;
 *  - organic matter: litter decomposes (temperature and moisture dependent, slowed by
 *    waterlogging); part becomes soil organic matter, which mineralizes and releases N;
 *  - erosion and deposition: runoff on bare, steep ground removes soil, which is deposited
 *    downslope (D8 receiver) and on flooded ground.
 */
import type { PatchKind, World } from '../core/types';
import { SUBSTRATE, WATER } from '../core/types';
import type { Rng } from '../core/rng';
import type { GeologySettings, SimParams } from '../core/params';
import { fractalNoise } from './terrain';

export interface ParentMaterial {
  id: string;
  label: string;
  /** Texture of soils formed on it (% sand, % clay). */
  sand: number;
  clay: number;
  /** Weathering potential: K, Ca, Mg and P supplied (0..1 relative), and relative weathering rate. */
  k: number; ca: number; mg: number; p: number;
  weathering: number;
  /** Initial pH and carbonate buffering (0 none .. 1 free carbonate keeps pH near pH0). */
  pH0: number;
  buffer: number;
  /** Toxic metals (0..1) and salts (dS m-1) supplied. */
  metals: number;
  salinity: number;
  /** Organic matter of young soils on it (%). */
  om: number;
  note: string;
}

/** Parent materials [A, directions from soil-science textbooks; values are model choices]. */
export const PARENT_MATERIALS: ParentMaterial[] = [
  { id: 'granite', label: 'Granite (acid igneous)', sand: 65, clay: 10, k: 0.7, ca: 0.3, mg: 0.25, p: 0.35, weathering: 0.5, pH0: 5.4, buffer: 0, metals: 0.02, salinity: 0, om: 3, note: 'Coarse, acid, base-poor soils; K from feldspars.' },
  { id: 'limestone', label: 'Limestone (carbonate)', sand: 25, clay: 30, k: 0.45, ca: 1, mg: 0.45, p: 0.35, weathering: 1, pH0: 7.9, buffer: 0.85, metals: 0.02, salinity: 0, om: 4, note: 'Calcareous, alkaline soils buffered by carbonate; P can be poorly available at high pH.' },
  { id: 'sandstone', label: 'Sandstone (quartz-rich)', sand: 82, clay: 6, k: 0.25, ca: 0.15, mg: 0.15, p: 0.2, weathering: 0.4, pH0: 5.0, buffer: 0, metals: 0.01, salinity: 0, om: 2, note: 'Sandy, drought-prone, nutrient-poor and acid.' },
  { id: 'shale', label: 'Shale (mudstone)', sand: 20, clay: 38, k: 0.75, ca: 0.6, mg: 0.6, p: 0.55, weathering: 0.8, pH0: 6.5, buffer: 0.1, metals: 0.04, salinity: 0, om: 4, note: 'Clay-rich, fertile, slowly draining.' },
  { id: 'serpentine', label: 'Serpentinite (ultramafic)', sand: 40, clay: 22, k: 0.15, ca: 0.12, mg: 1, p: 0.12, weathering: 0.7, pH0: 6.9, buffer: 0.2, metals: 0.75, salinity: 0, om: 2.5, note: 'Low Ca:Mg ratio, little N, P, K and high Ni, Cr and Co: a classic edaphic filter.' },
  { id: 'alluvium', label: 'Alluvium (river sediment)', sand: 40, clay: 20, k: 0.7, ca: 0.7, mg: 0.55, p: 0.65, weathering: 1.1, pH0: 6.8, buffer: 0.1, metals: 0.03, salinity: 0, om: 4, note: 'Deep, fertile, regularly renewed by flood deposits.' },
  { id: 'peat', label: 'Peat (organic deposit)', sand: 10, clay: 5, k: 0.15, ca: 0.1, mg: 0.1, p: 0.15, weathering: 0.1, pH0: 4.2, buffer: 0, metals: 0.01, salinity: 0, om: 60, note: 'Waterlogged organic soil: acid, nutrient-poor, slow decomposition.' },
  { id: 'marine', label: 'Marine sediment (coastal)', sand: 55, clay: 15, k: 0.7, ca: 0.7, mg: 0.7, p: 0.4, weathering: 0.9, pH0: 7.6, buffer: 0.4, metals: 0.02, salinity: 8, om: 3, note: 'Saline, alkaline coastal ground.' },
];
export const PM_INDEX: Record<string, number> = Object.fromEntries(PARENT_MATERIALS.map((m, i) => [m.id, i]));

const clamp = (x: number, lo: number, hi: number) => (x < lo ? lo : x > hi ? hi : x);
const r1 = (x: number) => (Math.round(x * 10) / 10 || 0);
const r2 = (x: number) => (Math.round(x * 100) / 100 || 0);
const r3 = (x: number) => (Math.round(x * 1000) / 1000 || 0);

const OM_BONUS: Record<PatchKind, number> = { woodland: 3, meadow: 1.5, wetHollow: 4, rockOutcrop: 0 };

/** Assigns parent material per cell (bands, noise patches or uniform). */
export function assignParentMaterial(world: World, g: GeologySettings, rng: Rng): void {
  const L = world.layers;
  const entries = Object.entries(g.materials).filter(([id, w]) => PM_INDEX[id] !== undefined && (w ?? 0) > 0) as [string, number][];
  if (!entries.length) entries.push(['shale', 1]);
  const total = entries.reduce((a, [, w]) => a + w, 0);
  const pick = (u: number) => {
    let acc = 0;
    for (const [id, w] of entries) { acc += w / total; if (u <= acc) return PM_INDEX[id]; }
    return PM_INDEX[entries[entries.length - 1][0]];
  };
  const { width: W, height: H } = world;
  if (g.layout === 'uniform') { L.parentMaterial.fill(PM_INDEX[entries[0][0]]); return; }
  if (g.layout === 'bands') {
    const wobble = fractalNoise(W, H, 6, rng, 2);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const u = clamp(x / W + 0.06 * wobble[y * W + x], 0, 0.9999);
      L.parentMaterial[y * W + x] = pick(u);
    }
    return;
  }
  // Patches: rank cells by a smooth noise field and cut it at the cumulative weights.
  const f = fractalNoise(W, H, 9, rng, 2);
  const order = f.map((_, i) => i).sort((a, b) => f[a] - f[b] || a - b);
  order.forEach((c, rank) => { L.parentMaterial[c] = pick((rank + 0.5) / order.length); });
}

/** Initial soil properties from parent material, topography and vegetation (patch kind). */
export function initialSoils(world: World, g: GeologySettings, rng: Rng): void {
  const L = world.layers;
  const n = L.elevation_m.length;
  for (let c = 0; c < n; c++) {
    const pm = PARENT_MATERIALS[L.parentMaterial[c]];
    const kind = world.patches[L.patchId[c]].kind;
    const rock = L.substrate[c] === SUBSTRATE.rock;
    const lf = L.landform[c];
    const lfDepth = lf === 1 ? 0.55 : lf === 2 ? 0.8 : lf === 5 ? 1.35 : lf === 6 ? 1.5 : 1;
    const slopeF = Math.max(0.3, 1 - Math.sin((L.slope_deg[c] * Math.PI) / 180) * 1.2);
    let depth = g.meanDepth_cm * lfDepth * slopeF * (1 + rng.range(-0.2, 0.2));
    if (pm.id === 'peat') depth = Math.max(depth, 90);
    if (rock) depth = rng.range(1, 5);
    L.soilDepth_cm[c] = r1(clamp(depth, 1, 200));
    L.sand_pct[c] = r1(clamp(pm.sand + rng.range(-8, 8), 2, 95));
    L.clay_pct[c] = r1(clamp(pm.clay + rng.range(-6, 6), 1, 100 - L.sand_pct[c]));
    const om = pm.om + (rock ? 0 : OM_BONUS[kind]) + 3 * L.wetness[c] + rng.range(-0.5, 0.5);
    L.organicMatter_pct[c] = r1(clamp(om, 0.5, 90));
    L.pH[c] = r2(clamp(pm.pH0 - 0.025 * L.organicMatter_pct[c] - (kind === 'woodland' ? 0.25 : 0) + rng.range(-0.2, 0.2), 3.2, 9.5));
    const fresh = rock ? 0.45 : 1;
    L.potassium[c] = r3(clamp(pm.k * fresh + rng.range(-0.08, 0.08), 0.02, 1));
    L.calcium[c] = r3(clamp(pm.ca * fresh + rng.range(-0.08, 0.08), 0.02, 1));
    L.magnesium[c] = r3(clamp(pm.mg * fresh + rng.range(-0.08, 0.08), 0.02, 1));
    L.phosphorus[c] = r3(clamp((pm.p + 0.2) * fresh + rng.range(-0.08, 0.08), 0.02, 1));
    L.nitrogen[c] = r3(clamp((0.35 + 0.06 * Math.min(L.organicMatter_pct[c], 8)) * fresh + rng.range(-0.08, 0.08), 0.02, 1));
    L.salinity_dSm[c] = r2(clamp(pm.salinity + (kind === 'wetHollow' ? 0.6 : 0) + rng.range(0, 0.3), 0, 40));
    L.metals[c] = r3(clamp(pm.metals + (rock ? 0.05 : 0) + rng.range(-0.02, 0.02), 0, 1));
    L.litter_gC_m2[c] = kind === 'woodland' ? 150 : kind === 'meadow' ? 60 : kind === 'wetHollow' ? 80 : 10;
  }
}

/** Phosphorus and micronutrient availability by pH: highest near 6.5 [E direction; A shape]. */
export function pHAvailability(pH: number): number {
  return Math.exp(-0.5 * ((pH - 6.5) / 1.8) ** 2);
}

/** Aluminium toxicity index 0..1: rises as pH falls below 5 [E direction: Al3+ solubility; A shape]. */
export function aluminiumToxicity(pH: number): number {
  return clamp((5 - pH) / 1.5, 0, 1);
}

/** Available water capacity of the fine earth (mm of water per cm of soil) from texture and organic matter [A, after standard texture tables]. */
export function awc_mm_per_cm(sand: number, clay: number, om: number): number {
  const silt = Math.max(0, 100 - sand - clay);
  return clamp(0.6 + 0.012 * silt + 0.008 * clay + 0.04 * Math.min(om, 20) - 0.002 * sand, 0.5, 2.6);
}

/**
 * Derived soil properties: water-holding capacity, infiltration capacity, fertility (the nutrient
 * supply plants see), and combined mineral stress. Call after any soil change.
 */
export function deriveSoil(world: World, cells?: Iterable<number>): void {
  const L = world.layers;
  const list = cells ?? L.elevation_m.keys();
  for (const c of list) {
    const rock = L.substrate[c] === SUBSTRATE.rock;
    const awc = awc_mm_per_cm(L.sand_pct[c], L.clay_pct[c], L.organicMatter_pct[c]);
    const depth = Math.min(L.soilDepth_cm[c], 100);
    L.whc_mm[c] = rock ? 6 : Math.max(6, Math.round(awc * depth));
    if (L.soilWater_mm[c] > L.whc_mm[c]) L.soilWater_mm[c] = L.whc_mm[c];
    const inf = (15 + 1.6 * L.sand_pct[c] - 0.25 * L.clay_pct[c] + 2 * Math.min(L.organicMatter_pct[c], 20)) * (1 - 0.6 * L.trampling[c]);
    L.infiltration_mm_d[c] = Math.round(Math.max(3, rock ? 8 : inf));
    const avail = pHAvailability(L.pH[c]);
    const base = Math.pow(L.nitrogen[c], 0.45) * Math.pow(L.phosphorus[c], 0.3) * Math.pow(L.potassium[c], 0.1)
      * Math.pow(L.calcium[c], 0.075) * Math.pow(L.magnesium[c], 0.075);
    // Low Ca:Mg (serpentine syndrome) lowers effective fertility.
    const caMg = L.calcium[c] / Math.max(0.02, L.magnesium[c]);
    const caMgF = caMg < 0.5 ? 0.6 + 0.8 * caMg : 1;
    const shallow = Math.min(1, 0.3 + L.soilDepth_cm[c] / 30);
    L.fertility[c] = r3(clamp(base * (0.55 + 0.45 * avail) * caMgF * shallow, 0, 1));
    L.mineralStress[c] = r3(clamp(L.salinity_dSm[c] / 12 + L.metals[c] + 0.5 * aluminiumToxicity(L.pH[c]), 0, 1));
  }
}

/**
 * Slow soil processes over one step of `soilStep_d` days. Deterministic (no random draws).
 * `meanTemp_C` and `meanMoist` describe the step's conditions.
 */
export function soilProcesses(world: World, p: SimParams, meanTemp_C: number): void {
  const L = world.layers;
  const n = L.elevation_m.length;
  const years = (p.soilStep_d / 365) * p.soilTimeAcceleration;
  const tF = Math.max(0, Math.min(2, Math.pow(2, (meanTemp_C - 10) / 10)));
  const depositDepth = new Array(n).fill(0);
  const depositNut = new Array(n).fill(0);
  for (let c = 0; c < n; c++) {
    if (L.water[c] === WATER.pond || L.water[c] === WATER.stream) { L.percolation_mm[c] = 0; L.runoff_mm[c] = 0; continue; }
    const pm = PARENT_MATERIALS[L.parentMaterial[c]];
    const rock = L.substrate[c] === SUBSTRATE.rock;
    const moist = L.whc_mm[c] > 0 ? L.soilWater_mm[c] / L.whc_mm[c] : 0;
    const sat = moist > 0.95 || L.floodDays[c] > 0;
    // Weathering: supply toward the parent material's potential (rate ~5%/yr of the gap).
    const wk = 0.05 * pm.weathering * tF * (0.3 + 0.7 * Math.min(1, moist + 0.2)) * years;
    L.potassium[c] += wk * (pm.k - L.potassium[c]);
    L.calcium[c] += wk * (pm.ca - L.calcium[c]);
    L.magnesium[c] += wk * (pm.mg - L.magnesium[c]);
    L.phosphorus[c] += 0.5 * wk * (pm.p + 0.2 - L.phosphorus[c]);
    L.metals[c] += 0.5 * wk * (pm.metals - L.metals[c]);
    if (!rock) L.soilDepth_cm[c] += 0.02 * pm.weathering * tF * years; // ~0.2 mm/yr soil formation
    // Leaching by percolating water (per 100 mm): cations, N and salts; carbonate buffering slows it.
    const perc = L.percolation_mm[c];
    const leach = Math.min(0.5, 0.004 * (perc / 100) * (1 - 0.8 * pm.buffer) * p.soilTimeAcceleration);
    L.calcium[c] -= leach * L.calcium[c];
    L.magnesium[c] -= leach * L.magnesium[c];
    L.potassium[c] -= 0.7 * leach * L.potassium[c];
    L.nitrogen[c] -= 0.5 * leach * L.nitrogen[c];
    L.salinity_dSm[c] -= Math.min(L.salinity_dSm[c], 0.02 * (perc / 100) * p.soilTimeAcceleration * L.salinity_dSm[c]);
    // Salts return from saline parent material or groundwater where evaporation dominates.
    if (pm.salinity > 0 && L.waterTable_m[c] < 1) L.salinity_dSm[c] += 0.1 * years * (pm.salinity - L.salinity_dSm[c]);
    // pH follows base saturation, buffered by carbonate.
    const baseSat = (L.calcium[c] + L.magnesium[c] + L.potassium[c]) / 3;
    const target = (1 - pm.buffer) * (4 + 3.6 * baseSat) + pm.buffer * pm.pH0;
    L.pH[c] += Math.min(1, 0.1 * years) * (target - L.pH[c]);
    // Litter decomposition (k ~0.4/yr at 10 degC, moist; slowed when waterlogged) and organic matter.
    const kLit = 0.4 * tF * (0.2 + 0.8 * Math.min(1, moist * 1.5)) * (sat ? 0.25 : 1);
    const decomposed = L.litter_gC_m2[c] * Math.min(0.9, kLit * years);
    L.litter_gC_m2[c] -= decomposed;
    // 30% of decomposed litter carbon enters soil organic matter; 1% OM ~ 400 gC m-2 in 30 cm [A].
    L.organicMatter_pct[c] += (0.3 * decomposed) / 400;
    const omLoss = L.organicMatter_pct[c] * Math.min(0.5, 0.02 * tF * (sat ? 0.1 : 1) * years);
    L.organicMatter_pct[c] -= omLoss;
    // Mineralization releases N (and some P) from organic matter and decomposing litter.
    L.nitrogen[c] += 0.02 * omLoss + 0.0004 * decomposed;
    L.phosphorus[c] += 0.004 * omLoss + 0.00005 * decomposed;
    // Erosion: runoff on steep ground with little cover removes soil (cm), deposited downslope.
    const cover = Math.min(1, L.leafArea_m2[c] / (world.cellSize_m ** 2) + L.litter_gC_m2[c] / 300);
    const silt = Math.max(0, 100 - L.sand_pct[c] - L.clay_pct[c]);
    const erodibility = 0.5 + silt / 100;
    const s = Math.sin((L.slope_deg[c] * Math.PI) / 180);
    const loss = rock ? 0 : Math.min(L.soilDepth_cm[c] * 0.2, 0.002 * L.runoff_mm[c] * s * erodibility * (1 - 0.9 * cover) * p.soilTimeAcceleration);
    if (loss > 0) {
      L.soilDepth_cm[c] -= loss;
      const to = L.flowTo[c];
      if (to >= 0) { depositDepth[to] += loss; depositNut[to] += loss * 0.02; }
      L.nitrogen[c] -= Math.min(L.nitrogen[c] * 0.5, loss * 0.02);
      L.phosphorus[c] -= Math.min(L.phosphorus[c] * 0.5, loss * 0.02);
    }
    // Flood deposition of fine sediment and nutrients (alluvium).
    if (L.floodDays[c] > 0) { depositDepth[c] += 0.05 * years; depositNut[c] += 0.01 * years; }
    L.percolation_mm[c] = 0;
    L.runoff_mm[c] = 0;
  }
  for (let c = 0; c < n; c++) {
    if (depositDepth[c] > 0 && L.water[c] !== WATER.pond && L.water[c] !== WATER.stream) {
      L.soilDepth_cm[c] += depositDepth[c];
      L.nitrogen[c] += depositNut[c];
      L.phosphorus[c] += depositNut[c];
    }
    L.soilDepth_cm[c] = r1(clamp(L.soilDepth_cm[c], 0.5, 250));
    L.potassium[c] = r3(clamp(L.potassium[c], 0.01, 1));
    L.calcium[c] = r3(clamp(L.calcium[c], 0.01, 1));
    L.magnesium[c] = r3(clamp(L.magnesium[c], 0.01, 1));
    L.phosphorus[c] = r3(clamp(L.phosphorus[c], 0.01, 1));
    L.nitrogen[c] = r3(clamp(L.nitrogen[c], 0.01, 1));
    L.metals[c] = r3(clamp(L.metals[c], 0, 1));
    L.salinity_dSm[c] = r2(clamp(L.salinity_dSm[c], 0, 60));
    L.pH[c] = r2(clamp(L.pH[c], 3, 10));
    L.organicMatter_pct[c] = r2(clamp(L.organicMatter_pct[c], 0.2, 95));
    L.litter_gC_m2[c] = r1(Math.max(0, L.litter_gC_m2[c]));
  }
  deriveSoil(world);
}

export { r3 as round3 };
