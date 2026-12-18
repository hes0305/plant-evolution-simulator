/**
 * Environment presets (stage 4): contrasting starting worlds. Each preset is only a scenario
 * (terrain, geology, habitat mix, founders) plus parameter overrides; every value stays editable
 * afterwards (World tab and Model tab), and saves record the full scenario and parameters.
 * Values are model choices meant to produce contrasting conditions, not calibrated sites [A/S].
 */
import { defaultParams, defaultScenario, type ScenarioSettings, type SimParams, type ClimateParams } from '../core/params';
import type { TemplateId } from '../core/types';

export interface Preset {
  id: string;
  label: string;
  description: string;
  scenario: ScenarioSettings;
  params: Omit<Partial<SimParams>, 'climate'> & { climate?: Partial<ClimateParams> };
}

const ALL: TemplateId[] = ['moss', 'liverwort', 'hornwort', 'clubmoss', 'selaginella', 'fern', 'waterFern', 'conifer', 'cycad', 'ginkgo', 'ephedra', 'annualHerb', 'perennialHerb', 'windShrub'];
const COUNTS: Record<TemplateId, number> = { moss: 20, liverwort: 14, hornwort: 14, clubmoss: 16, selaginella: 24, fern: 18, waterFern: 14, conifer: 10, cycad: 10, ginkgo: 10, ephedra: 12, annualHerb: 40, perennialHerb: 16, windShrub: 12 };
const suitableFounders = (scale = 1) => ALL.map((templateId) => ({ templateId, count: Math.max(2, Math.round(COUNTS[templateId] * scale)), placement: 'suitable' as const }));

function base(name: string, over: Partial<ScenarioSettings>): ScenarioSettings {
  return { ...defaultScenario(), name, founders: suitableFounders(), ...over };
}

export const PRESETS: Preset[] = [
  {
    id: 'temperate', label: 'Temperate valley (default)',
    description: 'The demonstration landscape: dry open upland in the north, a wet valley floor with a pond in the south, woodland, meadow, rock outcrops and wet hollows on shale, granite and limestone.',
    scenario: defaultScenario(), params: {},
  },
  {
    id: 'montane', label: 'Montane slope',
    description: 'A 960 m x 640 m mountainside (20 m cells) falling 450 m to a stream valley: about 3 degC colder at the top (lapse rate), sunny south-facing and cool north-facing slopes, granite and shale bands, thin soils on ridges.',
    scenario: base('Montane slope', {
      cellSize_m: 20, latitude_deg: 47, patchCount: 16,
      patchWeights: { woodland: 0.45, meadow: 0.3, rockOutcrop: 0.2, wetHollow: 0.05 },
      terrain: { tilt_m: 450, relief_m: 25, featureSize_cells: 9, valleyDepth_m: 40, streamThreshold_cells: 60, ponds: 1, boulderChance: 0.06 },
      geology: { materials: { granite: 0.45, shale: 0.35, limestone: 0.2 }, layout: 'bands', meanDepth_cm: 40 },
    }),
    params: { climate: { meanTemp_C: 6, tempAmplitude_C: 9, wetAfterWet: 0.66, wetAfterDry: 0.36 }, fireIgnitionsPerYear: 0.05 },
  },
  {
    id: 'mediterranean', label: 'Mediterranean scrub',
    description: 'Hot dry summers and mild wet winters (strong rainfall seasonality), frequent drought spells and heat waves, fire, grazing on meadows, limestone and sandstone soils.',
    scenario: base('Mediterranean scrub', {
      latitude_deg: 38, patchWeights: { meadow: 0.5, rockOutcrop: 0.25, woodland: 0.15, wetHollow: 0.1 },
      terrain: { tilt_m: 12, relief_m: 3, featureSize_cells: 8, valleyDepth_m: 2, streamThreshold_cells: 0, ponds: 0, boulderChance: 0.08 },
      geology: { materials: { limestone: 0.6, sandstone: 0.4 }, layout: 'patches', meanDepth_cm: 70 },
    }),
    params: {
      climate: { meanTemp_C: 15, tempAmplitude_C: 8, precipSeasonality: -0.6, droughtsPerYear: 0.5, droughtLength_d: 25, heatWavesPerYear: 1, heatWaveAnomaly_C: 6 },
      fireIgnitionsPerYear: 1, meadowGrazing: 0.2,
    },
  },
  {
    id: 'boreal', label: 'Boreal peatland',
    description: 'Long cold winters, short summers, flat waterlogged ground with ponds, acid peat and granite: a test of cold, acidity and waterlogging tolerance.',
    scenario: base('Boreal peatland', {
      latitude_deg: 60, patchWeights: { wetHollow: 0.45, woodland: 0.35, meadow: 0.15, rockOutcrop: 0.05 },
      terrain: { tilt_m: 2, relief_m: 1, featureSize_cells: 10, valleyDepth_m: 0, streamThreshold_cells: 0, ponds: 3, boulderChance: 0.02 },
      geology: { materials: { peat: 0.55, granite: 0.45 }, layout: 'patches', meanDepth_cm: 60 },
    }),
    params: { climate: { meanTemp_C: 1, tempAmplitude_C: 14, heatWavesPerYear: 0.1, droughtsPerYear: 0.1 }, fireIgnitionsPerYear: 0.3 },
  },
  {
    id: 'serpentine', label: 'Serpentine and limestone mosaic',
    description: 'Bands of ultramafic serpentinite (low Ca:Mg, little N, P, K, toxic Ni and Cr), limestone (alkaline) and shale: an edaphic mosaic for local adaptation and niche shifts.',
    scenario: base('Serpentine and limestone mosaic', {
      latitude_deg: 40,
      geology: { materials: { serpentine: 0.4, limestone: 0.3, shale: 0.3 }, layout: 'bands', meanDepth_cm: 35 },
    }),
    params: { climate: { meanTemp_C: 13, tempAmplitude_C: 9, precipSeasonality: -0.4 }, fireIgnitionsPerYear: 0.3 },
  },
  {
    id: 'coastal', label: 'Coastal salt marsh',
    description: 'Flat, saline marine sediments and alluvium with ponds and marsh, a mild oceanic climate and a strong onshore wind.',
    scenario: base('Coastal salt marsh', {
      latitude_deg: 50, patchWeights: { wetHollow: 0.4, meadow: 0.45, woodland: 0.1, rockOutcrop: 0.05 },
      terrain: { tilt_m: 3, relief_m: 0.6, featureSize_cells: 8, valleyDepth_m: 0, streamThreshold_cells: 0, ponds: 2, boulderChance: 0.01 },
      geology: { materials: { marine: 0.6, alluvium: 0.4 }, layout: 'bands', meanDepth_cm: 70 },
    }),
    params: { climate: { meanTemp_C: 11, tempAmplitude_C: 6, prevailingWindToward_deg: 90, prevailingWindStrength: 0.7 }, fireIgnitionsPerYear: 0 },
  },
  {
    id: 'tropical', label: 'Tropical wet lowland',
    description: 'Hot and wet all year with a weak dry season, deep weathered soils on alluvium and shale: a test of heat tolerance for temperate lineages.',
    scenario: base('Tropical wet lowland', {
      latitude_deg: 8, patchWeights: { woodland: 0.55, meadow: 0.2, wetHollow: 0.2, rockOutcrop: 0.05 },
      terrain: { tilt_m: 6, relief_m: 2, featureSize_cells: 8, valleyDepth_m: 2, streamThreshold_cells: 0, ponds: 1, boulderChance: 0.02 },
      geology: { materials: { alluvium: 0.5, shale: 0.5 }, layout: 'patches', meanDepth_cm: 90 },
    }),
    params: { climate: { meanTemp_C: 26, tempAmplitude_C: 1.5, precipScale: 2, wetAfterWet: 0.8, wetAfterDry: 0.5, precipSeasonality: 0.3, heatWavesPerYear: 0.5 }, fireIgnitionsPerYear: 0 },
  },
  {
    id: 'divided', label: 'Divided landscape (barrier)',
    description: 'The default valley cut in two by a north-south barrier with one narrow corridor: an experiment in isolation and gene flow.',
    scenario: { ...defaultScenario(), name: 'Divided landscape', barriers: [{ x0: 23, y0: 0, x1: 24, y1: 13 }, { x0: 23, y0: 17, x1: 24, y1: 31 }] },
    params: {},
  },
];

/** Full parameters for a preset (defaults plus the preset's overrides). */
export function presetParams(p: Preset): SimParams {
  const d = defaultParams();
  const { climate, ...rest } = p.params;
  return { ...d, ...rest, climate: { ...d.climate, ...(climate ?? {}) } };
}
