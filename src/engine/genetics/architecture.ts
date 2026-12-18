/**
 * Genetic architecture (stage 3): the fixed, documented map from inherited loci to traits.
 *
 * Every lineage shares one architecture in this version: 6 chromosomes with loci at fixed map
 * positions (cM). What varies between individuals are the allele values carried at those loci.
 *
 *  - Structural QTLs ('qtl'): continuous allele values; each locus affects one to three traits
 *    (pleiotropy) with fixed coefficients, several of them opposing (built-in trade-offs, e.g. a
 *    photosynthesis allele also raises respiration). Each locus has a dominance coefficient h used
 *    when two or more chromosome sets are present; haploid carriers express their single allele.
 *  - Regulatory loci ('reg'): parameters of the gene-regulatory network (see grn.ts): node biases,
 *    signal-input weights, cross-regulation weights and module weights.
 *  - Neutral markers ('marker'): integer microsatellite-like states, stepwise mutation; used by the
 *    population-genetics statistics only.
 *  - 'sexUV' and 'sLocus': the sex-determining region and the self-incompatibility S-locus.
 *
 * Linkage: loci on one chromosome recombine by crossovers (Poisson number, uniform positions,
 * no interference: Haldane map). Loci on different chromosomes assort independently.
 * Epistasis: a few pairs of QTLs interact multiplicatively on one trait (EPISTASIS).
 *
 * Evidence: the existence of linkage, dominance, pleiotropy, epistasis and genetic correlations is
 * textbook quantitative genetics [E] (Falconer and Mackay 1996; Lynch and Walsh 1998). The specific
 * loci, coefficients and map are invented, interpretable model choices [A].
 */
import type { Phase } from '../core/types';

export type LocusKind = 'qtl' | 'reg' | 'marker' | 'sexUV' | 'sLocus';

export const CHROMOSOMES = [
  { id: 1, length_cM: 120 },
  { id: 2, length_cM: 110 },
  { id: 3, length_cM: 100 },
  { id: 4, length_cM: 90 },
  { id: 5, length_cM: 80 },
  { id: 6, length_cM: 80 },
] as const;

export type TraitDomain = 'morphology' | 'physiology' | 'phenology' | 'reproduction' | 'lifeHistory';
export type CladeId = 'bryophyte' | 'lycophyte' | 'fern' | 'gymnosperm' | 'angiosperm';
const ALL_CLADES: CladeId[] = ['bryophyte', 'lycophyte', 'fern', 'gymnosperm', 'angiosperm'];
const VASCULAR: CladeId[] = ['lycophyte', 'fern', 'gymnosperm', 'angiosperm'];
const SEED: CladeId[] = ['gymnosperm', 'angiosperm'];

export interface TraitDef {
  name: string;
  domain: TraitDomain;
  /** Clades in which the trait has an effect in the model (others carry it but it does nothing). */
  clades: CladeId[];
  /** What the trait does, in model terms. 0 is the template default; units are standardized. */
  effect: string;
}

export const TRAITS: TraitDef[] = [
  // Morphology
  { name: 'stature', domain: 'morphology', clades: ALL_CLADES, effect: 'Baseline allocation to stem or supporting tissue (height), via the leaf-allocation module.' },
  { name: 'branching', domain: 'morphology', clades: ALL_CLADES, effect: 'Photosynthetic area per gram x exp(0.05 x value); raises clonal spread.' },
  { name: 'photosyntheticSurface', domain: 'morphology', clades: ALL_CLADES, effect: 'Leaf or thallus area per gram (SLA) x exp(0.12 x value); baseline leaf allocation.' },
  { name: 'rootInvestment', domain: 'morphology', clades: ALL_CLADES, effect: 'Baseline allocation to roots (vascular sporophytes) or rhizoids (gametophytes).' },
  { name: 'reproductiveOrgans', domain: 'morphology', clades: ALL_CLADES, effect: 'Number of sporangia, cones or flowers: propagule output x exp(0.1 x value).' },
  // Physiology
  { name: 'photosynthesis', domain: 'physiology', clades: ALL_CLADES, effect: 'Maximum carbon gain x exp(0.12 x value).' },
  { name: 'respiration', domain: 'physiology', clades: ALL_CLADES, effect: 'Maintenance respiration x exp(0.12 x value).' },
  { name: 'waterUse', domain: 'physiology', clades: VASCULAR, effect: 'Wilting point - 0.05 x value (drought tolerance of vascular uptake).' },
  { name: 'desiccationTolerance', domain: 'physiology', clades: ['bryophyte', 'lycophyte', 'fern'], effect: 'Days a poikilohydric stage survives dry x exp(0.3 x value).' },
  { name: 'thermalTolerance', domain: 'physiology', clades: ALL_CLADES, effect: 'Frost-kill temperature - 2 x value degC; optimum temperature + 1 x value degC.' },
  { name: 'nutrientUptake', domain: 'physiology', clades: ALL_CLADES, effect: 'Mineral-nutrient uptake efficiency x exp(0.2 x value).' },
  { name: 'mineralTolerance', domain: 'physiology', clades: ALL_CLADES, effect: 'Salinity tolerance: salinity halving growth x exp(0.4 x value).' },
  { name: 'metalTolerance', domain: 'physiology', clades: ALL_CLADES, effect: 'Toxic-metal and aluminium tolerance: metal stress x exp(-0.7 x value); costs respiration.' },
  { name: 'pHOptimum', domain: 'physiology', clades: ALL_CLADES, effect: 'Soil pH optimum = template optimum + 0.5 x value.' },
  { name: 'pHBreadth', domain: 'physiology', clades: ALL_CLADES, effect: 'pH tolerance breadth x exp(0.25 x value); a wider niche lowers the peak (x exp(-0.12 x positive value)).' },
  { name: 'shadeTolerance', domain: 'physiology', clades: ALL_CLADES, effect: 'Light half-saturation x exp(-0.35 x value) (better in shade); costs photosynthesis.' },
  { name: 'floodTolerance', domain: 'physiology', clades: VASCULAR, effect: 'Waterlogging and flood tolerance; costs drought tolerance.' },
  { name: 'heatTolerance', domain: 'physiology', clades: ALL_CLADES, effect: 'Heat-damage threshold + 2 x value degC; costs frost tolerance.' },
  // Phenology
  { name: 'dormancy', domain: 'phenology', clades: ALL_CLADES, effect: 'Baseline of the dormancy module: chilling needed by seeds or spores; stress dormancy.' },
  { name: 'germinationCue', domain: 'phenology', clades: ALL_CLADES, effect: 'Baseline of the germination module: readiness to germinate once cues pass.' },
  { name: 'activityTiming', domain: 'phenology', clades: ALL_CLADES, effect: 'Shifts seasonal reproductive timing by 5 x value days (positive = later).' },
  { name: 'maturationRate', domain: 'phenology', clades: ALL_CLADES, effect: 'Baseline of the maturation module: age and size at reproductive maturity.' },
  // Reproduction
  { name: 'reproEffort', domain: 'reproduction', clades: ALL_CLADES, effect: 'Baseline of the reproduction module: propagule output.' },
  { name: 'selfing', domain: 'reproduction', clades: ['angiosperm'], effect: 'Autonomous self-pollination probability x exp(0.4 x value) in self-compatible plants.' },
  { name: 'dispersal', domain: 'reproduction', clades: ALL_CLADES, effect: 'Dispersal-kernel mean x exp(0.2 x value).' },
  { name: 'propaguleSize', domain: 'reproduction', clades: SEED, effect: 'Seed reserve x exp(0.2 x value) (more reserve per seed, fewer seeds via pleiotropy).' },
  { name: 'clonality', domain: 'reproduction', clades: ALL_CLADES, effect: 'Baseline of the clonal module: fragmentation, gemmae, rhizome ramets.' },
  // Life history
  { name: 'longevity', domain: 'lifeHistory', clades: ALL_CLADES, effect: 'Baseline of the senescence module (negative): time before senescence.' },
  { name: 'defense', domain: 'lifeHistory', clades: ALL_CLADES, effect: 'Background hazard x exp(-0.25 x value); palatability to grazers x exp(-0.5 x value); costs respiration (x 1 + 0.05 x positive value).' },
  { name: 'storageInvestment', domain: 'lifeHistory', clades: ALL_CLADES, effect: 'Baseline of the storage module: carbon put into reserves.' },
  { name: 'vernalization', domain: 'lifeHistory', clades: ['angiosperm'], effect: 'Annual herb: chance that a seedling defers flowering to its second year after a winter as a rosette (biennial habit) = logistic(2 x (value - 1.5)).' },
  { name: 'perennation', domain: 'lifeHistory', clades: ['angiosperm'], effect: 'Annual herb: chance that a plant survives seed release and flowers again in a later year (iteroparity) = logistic(2 x (value - 1.5)); costs reproductive effort.' },
];
export const TRAIT_NAMES = TRAITS.map((t) => t.name);

export interface LocusDef {
  name: string;
  kind: LocusKind;
  chrom: number;
  pos_cM: number;
  /** Dominance coefficient for the larger allele value (0.5 additive; 1 complete dominance of the larger allele). */
  h: number;
  /** Phases in which the locus is expressed. */
  expressedIn: Phase[];
  /** QTL pleiotropic effects on traits (trait units per allele unit). */
  effects?: Record<string, number>;
  /** Founder allele mean and SD (reg loci have non-zero defaults; QTLs centre on 0). */
  founderMean: number;
  founderSD: number;
  /** Allowed allele range (clamped after mutation). */
  min: number;
  max: number;
  description: string;
}

const BOTH: Phase[] = ['gametophyte', 'sporophyte'];
const SPO: Phase[] = ['sporophyte'];
const GAM: Phase[] = ['gametophyte'];

function qtl(name: string, chrom: number, pos: number, h: number, effects: Record<string, number>, expressedIn: Phase[] = BOTH): LocusDef {
  const desc = Object.entries(effects).map(([t, e]) => `${t} ${e > 0 ? '+' : ''}${e}`).join(', ');
  return { name, kind: 'qtl', chrom, pos_cM: pos, h, expressedIn, effects, founderMean: 0, founderSD: 0.3, min: -4, max: 4, description: `QTL: ${desc}` };
}

/**
 * Structural QTLs with pleiotropy and dominance. Opposing coefficients are the model's
 * physiological trade-offs [A]; linked pairs (same chromosome, close positions) create genetic
 * correlations that recombination slowly breaks.
 */
const QTLS: LocusDef[] = [
  qtl('PHS1', 1, 8, 0.5, { photosynthesis: 1, respiration: 0.6 }, SPO),
  qtl('PHS2', 1, 14, 0.7, { photosynthesis: 0.8, waterUse: -0.4 }),
  qtl('GPH1', 1, 30, 0.5, { photosynthesis: 1, respiration: 0.5 }, GAM),
  qtl('WUE1', 1, 52, 0.5, { waterUse: 1, photosynthesis: -0.3 }, SPO),
  qtl('DES1', 1, 75, 0.5, { desiccationTolerance: 1, photosynthesis: -0.3 }, GAM),
  qtl('THM1', 1, 100, 0.3, { thermalTolerance: 1, respiration: 0.3 }),
  qtl('HEA1', 1, 110, 0.5, { heatTolerance: 1, thermalTolerance: -0.4 }),
  qtl('NUP1', 2, 10, 0.5, { nutrientUptake: 1, rootInvestment: 0.3 }),
  qtl('SHD1', 2, 30, 0.5, { shadeTolerance: 1, photosynthesis: -0.3 }),
  qtl('ROT1', 2, 18, 0.6, { rootInvestment: 1, stature: -0.3 }),
  qtl('STA1', 2, 45, 0.5, { stature: 1, branching: -0.4 }, SPO),
  qtl('BRA1', 2, 70, 0.5, { branching: 1, clonality: 0.5 }),
  qtl('SLA1', 2, 95, 0.5, { photosyntheticSurface: 1, desiccationTolerance: -0.4 }),
  qtl('MIN1', 3, 12, 0.2, { mineralTolerance: 1, photosynthesis: -0.2 }),
  qtl('PHO1', 3, 62, 0.5, { pHOptimum: 1 }),
  qtl('PHB1', 3, 90, 0.5, { pHBreadth: 1 }),
  qtl('DOG1', 3, 40, 0.8, { dormancy: 1, germinationCue: -0.3 }),
  qtl('GER1', 3, 48, 0.5, { germinationCue: 1 }),
  qtl('TIM1', 3, 80, 0.5, { activityTiming: 1 }),
  qtl('TIM2', 4, 10, 0.5, { activityTiming: 0.5, maturationRate: 0.5 }),
  qtl('MAT1', 4, 35, 0.5, { maturationRate: 1, longevity: -0.5 }),
  qtl('REP1', 4, 60, 0.5, { reproEffort: 1, longevity: -0.5 }),
  qtl('ORG1', 4, 66, 0.5, { reproEffort: 0.5, reproductiveOrgans: 1 }),
  qtl('SLF1', 5, 10, 0.5, { selfing: 1 }, SPO),
  qtl('DSP1', 5, 30, 0.5, { dispersal: 1, propaguleSize: -0.5 }),
  qtl('SIZ1', 5, 36, 0.5, { propaguleSize: 1, reproEffort: -0.4 }, SPO),
  qtl('CLO1', 5, 60, 0.5, { clonality: 1, reproEffort: -0.4 }),
  qtl('FLD1', 5, 70, 0.5, { floodTolerance: 1, waterUse: -0.4 }, SPO),
  qtl('LON1', 6, 12, 0.5, { longevity: 1, defense: 0.4 }),
  qtl('MET1', 6, 25, 0.3, { metalTolerance: 1, respiration: 0.3 }),
  qtl('DEF1', 6, 40, 0.7, { defense: 1, photosynthesis: -0.3 }),
  qtl('STO1', 6, 55, 0.5, { storageInvestment: 1, stature: -0.2 }),
  qtl('STO2', 6, 70, 0.5, { storageInvestment: 0.5, dormancy: 0.3 }),
  // Stage 5: life-history switches (after FLC/FRI vernalization and PEP1 perenniality genes).
  qtl('VRN1', 4, 20, 0.8, { vernalization: 1 }, SPO),
  qtl('PEP1', 4, 50, 0.5, { perennation: 1, reproEffort: -0.3 }, SPO),
];

/** Pairwise epistasis: trait += coefficient x value_a x value_b (genotypic values at the two loci). */
export const EPISTASIS: { a: string; b: string; trait: string; coefficient: number; note: string }[] = [
  { a: 'PHS1', b: 'PHS2', trait: 'photosynthesis', coefficient: -0.3, note: 'Diminishing returns when both photosynthesis loci are high.' },
  { a: 'MAT1', b: 'REP1', trait: 'longevity', coefficient: -0.3, note: 'Fast maturation with high effort shortens life further.' },
  { a: 'DOG1', b: 'GER1', trait: 'dormancy', coefficient: 0.2, note: 'Dormancy and germination-cue loci interact.' },
];

function marker(name: string, chrom: number, pos: number): LocusDef {
  return { name, kind: 'marker', chrom, pos_cM: pos, h: 0.5, expressedIn: [], founderMean: 0, founderSD: 0, min: 0, max: 31, description: 'Neutral microsatellite-like marker (integer state 0..31, stepwise mutation).' };
}

const MARKERS: LocusDef[] = [
  marker('M1a', 1, 60), marker('M1b', 1, 115), marker('M2', 2, 100), marker('M3', 3, 95),
  marker('M4', 4, 85), marker('M5a', 5, 5), marker('M5b', 5, 75), marker('M6', 6, 78),
];

const SPECIAL: LocusDef[] = [
  { name: 'sexUV', kind: 'sexUV', chrom: 4, pos_cM: 50, h: 0.5, expressedIn: BOTH, founderMean: 0, founderSD: 0, min: 0, max: 1, description: 'Sex-determining region: U (0, female) / V (1, male) in dioicous bryophytes; X (0) / Y (1) in dioecious seed plants, where XY is male.' },
  { name: 'sLocus', kind: 'sLocus', chrom: 3, pos_cM: 20, h: 0.5, expressedIn: BOTH, founderMean: 0, founderSD: 0, min: 1, max: 24, description: 'Self-incompatibility S-allele (integer 1..24); read only by self-incompatible angiosperms.' },
];

/** Regulatory loci are generated from the network topology in grn.ts and placed on chromosomes here. */
export interface RegLocusSpec { name: string; founderMean: number; description: string }

export function buildLoci(reg: RegLocusSpec[]): LocusDef[] {
  // Regulatory loci are spread over all chromosomes in blocks (so modules can be linked).
  const regLoci: LocusDef[] = reg.map((r, i) => {
    const chrom = 1 + (i % 6);
    const slot = Math.floor(i / 6);
    return { name: r.name, kind: 'reg' as const, chrom, pos_cM: 3 + slot * 9.5, h: 0.5, expressedIn: BOTH, founderMean: r.founderMean, founderSD: 0.08, min: -4, max: 4, description: r.description };
  });
  const all = [...QTLS, ...MARKERS, ...SPECIAL, ...regLoci];
  // Genome vector order: by chromosome, then by map position (ties broken by name).
  all.sort((x, y) => x.chrom - y.chrom || x.pos_cM - y.pos_cM || (x.name < y.name ? -1 : 1));
  return all;
}

/** Haldane map function: recombination fraction for map distance d (cM), no interference. */
export function haldane(d_cM: number): number {
  return 0.5 * (1 - Math.exp(-2 * d_cM / 100));
}
