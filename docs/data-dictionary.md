# Data dictionary (schema version 3, simulator 0.5.0)

All state is plain JSON. Types are in `src/engine/core/types.ts`.

## SimState

| Field | Type / unit | Meaning |
| --- | --- | --- |
| `schemaVersion` | integer | Save schema version (3 from simulator 0.5.0; older schemas are refused). |
| `simVersion` | string | Simulator version that created the state. |
| `seed` | string | Random seed. |
| `scenario` | ScenarioSettings | World size, cell size (m), latitude (°), patch count and optional `patchWeights`, `terrain` (TerrainSettings), `geology` (GeologySettings), `barriers` (rectangles), founders. |
| `params` | SimParams | Global parameters (below). |
| `templateParams` | map template → map name → number | Lineage parameters, units in names. |
| `tick` | integer, d | Days elapsed. Tick 0 is the initial state. |
| `nextId` | integer | Next id for individuals, cohorts and lineages. |
| `rng` | map stream → 4 × uint32 | Position of each named random stream. |
| `world` | World | Grid, patches and layers. |
| `weather` | Weather | Today's weather. |
| `individuals` | Individual[] | Living individuals, in id order. |
| `cohorts` | PropaguleCohort[] | Spore, microspore, megaspore and pollen packets. |
| `lineages` | LineageRecord[] | One per founding lineage in this stage. |
| `events` | LifeEvent[] | Rolling log (last 400). |
| `counters` | map key → number | Cumulative counts, e.g. `syngamy:fern`, `death:moss:hostDied`, `released:conifer:pollen`. |
| `census` | CensusRecord[] | Every 30 ticks: counts by template and stage, propagule units by kind, and `genetics` (PopGenRecord by lineage id, below). |
| `commandQueue` / `commandLog` | Command[] | User commands waiting / applied (with the tick applied). See "Commands". |
| `climateLog` | ClimateYear[] | One record per simulated year (last 500): `year`, `days`, `meanTemp_C`, `precip_mm`, `wetDays`, `frostDays` (min < 0 °C), `hotDays` (max ≥ 30 °C), `droughtDays`, `heatWaveDays`, `minTemp_C`, `maxTemp_C`, `fires`, `burnedCells`. |

## World

| Field | Unit | Meaning |
| --- | --- | --- |
| `width`, `height` | cells | Grid size; cell index = y × width + x. |
| `cellSize_m` | m | Side of a cell. |
| `latitude_deg` | ° | For day length. |
| `patches[]` | — | `id`, `kind` (meadow, woodland, rockOutcrop, wetHollow), seed point `x`, `y` (cells). |
| `layers.patchId` | — | Patch of each cell. |
| `layers.substrate` | code | 0 soil, 1 rock. |
| `layers.elevation_m` | m | Elevation. |
| `layers.wetness` | 0–1 | Landscape wetness from relative elevation, the topographic wetness index, water bodies, habitat and small-scale noise (recomputed after edits). |
| `layers.canopyOpenness` | 0–1 | Fraction of above-canopy light reaching the plant layer. |
| `layers.whc_mm` | mm | Water-holding capacity. |
| `layers.soilWater_mm` | mm | Soil water today. |
| `layers.film` | 0–1 | Surface water film index today. |
| `layers.filmHours` | h | Film duration today. |
| `layers.leafArea_m2` | m² | Leaf area of living plants in the cell. |
| `layers.pollinators` | 0–1 | Pollinator activity. |
| `layers.fertility` | 0–1, relative | Nutrient supply capacity, derived from N, P, K, Ca, Mg, pH, Ca:Mg and depth (recomputed after soil changes). |
| `layers.soilNutrients` | 0–1, relative | Available mineral nutrients today; depleted by growth (0.0015 per gC m⁻²), resupplied toward fertility at `nutrientResupply_d`. |
| `layers.mineralStress` | 0–1 | Combined salinity, metal and aluminium stress, for display only (plants respond to each factor separately). |

### Stage 4 layers

| Layer | Unit | Meaning |
| --- | --- | --- |
| `slope_deg` | ° | Slope from finite differences. |
| `aspect_deg` | ° clockwise from north | Direction the slope faces; −1 on flat ground. |
| `flowTo` | cell index | D8 receiver (steepest downhill neighbour); −1 at an outlet or pit. |
| `flowAccum` | cells | Upslope contributing area, including the cell. |
| `landform` | code | 0 flat, 1 ridge, 2 upper slope, 3 mid slope, 4 lower slope, 5 valley floor, 6 depression (`LANDFORMS`). |
| `water` | code | 0 none, 1 stream, 2 pond, 3 marsh (`WATER`). |
| `barrier` | 0/1 | Blocks establishment, dispersal and fire. |
| `tempOffset_C` | °C | Microclimate offset from the station temperature (lapse rate, aspect). |
| `radiation` | ratio | Relative solar radiation (1 = flat), 0.4–1.4. |
| `canopyBase` | 0–1 | Openness the unsimulated overstory returns to after disturbance. |
| `sideShade` | m² m⁻² | Mean leaf-area index of tall plants in the 8 neighbouring cells. |
| `parentMaterial` | code | Index into `PARENT_MATERIALS`: 0 granite, 1 limestone, 2 sandstone, 3 shale, 4 serpentine, 5 alluvium, 6 peat, 7 marine. |
| `soilDepth_cm` | cm | Soil depth (0.5–250). |
| `sand_pct`, `clay_pct` | % | Texture; silt = 100 − sand − clay. |
| `pH` | pH units | Soil pH (3–10). |
| `organicMatter_pct` | % | Soil organic matter. |
| `nitrogen`, `phosphorus`, `potassium`, `calcium`, `magnesium` | 0–1, relative | Plant-available nutrient indices relative to a fertile reference soil. |
| `salinity_dSm` | dS m⁻¹ | Electrical conductivity of the saturation extract. |
| `metals` | 0–1 | Toxic-metal index (ultramafic Ni, Cr, Co lumped). |
| `litter_gC_m2` | gC m⁻² | Litter and fine fuel. |
| `surfaceWater_mm` | mm | Standing water (ponds, flooded ground). |
| `waterTable_m` | m | Depth to the water table (static, from wetness). |
| `floodDays` | d | Consecutive days with more than 10 mm standing water. |
| `percolation_mm`, `runoff_mm` | mm | Accumulated since the last soil step (drive leaching and erosion). |
| `infiltration_mm_d` | mm d⁻¹ | Infiltration capacity. |
| `grazing`, `trampling` | 0–1 | Disturbance pressures. |
| `lastFire`, `lastDisturbance` | tick | Tick of the last fire / disturbance; −1 = never. |

### TerrainSettings (`scenario.terrain`; defaults)

`tilt_m` 4 (drop north to south), `relief_m` 0.8 (fractal relief amplitude), `featureSize_cells`
10, `valleyDepth_m` 0, `streamThreshold_cells` 0 (no streams), `ponds` 1, `boulderChance` 0.04.

### GeologySettings (`scenario.geology`; defaults)

`materials` {shale 0.5, granite 0.3, limestone 0.2}, `layout` 'patches' (or 'bands', 'uniform'),
`meanDepth_cm` 70.

## Commands

Every edit is a command with the tick it applies at, kept in `commandLog` for replay.

| `type` | Fields | Effect |
| --- | --- | --- |
| `introduce` | `templateId`, `cell`, `count`, optional `traitShift` (trait → standardized shift), optional `newLineage` (name) | Adds founders; with `newLineage`, as a separate lineage; with `traitShift`, with edited genomes. |
| `editCells` | `cells`, `layer` (one of `EDITABLE_LAYERS`), `mode` 'set' or 'add', `value` | Changes a soil, terrain, light or disturbance-pressure layer, clamped to its range; derived layers recomputed. |
| `setWater` | `cells`, `water` (0–3) | Adds or removes streams, ponds, marsh. |
| `setBarrier` | `cells`, `value` 0/1 | Builds or removes barriers. |
| `paintHabitat` | `cells`, `kind` | Paints a habitat patch (corridor); removes barriers. |
| `disturb` | `cells`, `kind` 'fire', 'flood', 'erode' or 'clear' | User disturbance. |
| `setParam` | `path`, `value` | `climate.<name>`, `<global name>`, `interactions.<name>`, `animals.<name>` (releases animals at once), `tp.<templateId>.<name>` or `world.latitude_deg`; clamped by `PARAM_LIMITS`. |

### Mycorrhiza layer

`layers.mycorrhiza[cell]` (0–1, static): mycorrhizal soil inoculum; woodland ≈ 0.8, meadow ≈ 0.4,
wet hollow ≈ 0.3, rock ≈ 0.05–0.1, ± 0.15 noise. Gates clubmoss spore germination and feeds its
gametophyte.

### FounderSpec

`templateId`, `count`, optional `region` (cells, inclusive), optional `ploidy` (sporophyte ploidy of
the founded lineage, default 2).

## Weather

`wet` (bool), `precip_mm` (mm), `tmin_C`, `tmax_C`, `tmean_C` (°C), `anomaly_C` (°C, AR(1) state),
`rh_pct` (%), `dew` (bool), `dayLength_h` (h), `par_mol` (mol m⁻² d⁻¹), `windDir_rad` (rad, direction
the wind blows toward), `windSpeed_ms` (m s⁻¹).

## Individual

| Field | Unit | Meaning |
| --- | --- | --- |
| `id`, `lineageId`, `genetId` | — | Identity; ramets of one genet share `genetId`. |
| `alive` | bool | False once dead (removed at the end of the phase). |
| `templateId` | — | moss, liverwort, hornwort, clubmoss, selaginella, fern, waterFern, conifer, cycad, ginkgo, ephedra, annualHerb, perennialHerb, windShrub. |
| `phase` | — | gametophyte or sporophyte. |
| `stage` | — | Template stage id (see the Life cycles tab). |
| `ploidy` | chromosome sets | Equals `genome.sets.length`; P/2 for gametophytes and P for sporophytes, where P is the lineage's `sporophytePloidy`. |
| `motherId`, `fatherId` | — | Parents (father null for spores and clonal ramets; mother is the spore's parent sporophyte for gametophytes). |
| `originEvent` | — | founder, syngamy, selfing, spore, clonal. |
| `bornTick`, `stageEnteredTick` | tick | Birth (seeds: release) and current stage entry. |
| `cell`, `pos` | index, m | Cell, and position inside the cell. |
| `hostId` | — | Gametophyte this sporophyte is attached to, or null. |
| `genome.sets` | allele values | One vector per chromosome set (loci in `LOCI`). |
| `traits` | standardized trait units (0 = template default) | 24 expressed trait values for the individual's phase and ploidy (dominance, pleiotropy, epistasis applied). Names and effects: `TRAITS` in `genetics/architecture.ts`. |
| `dev.act` | −1..1 | Activations of the 5 regulators (PHOTO, STRESS, SUGAR, AGE, SHADE). |
| `dev.out` | 0..1 | Realized developmental module values today (germination, dormancy, maturation, reproduction, senescence, clonal, rootAllocation, leafAllocation, storage). 0.5 = template default. |
| `dev.ref` | 0..1 | Genotypic module values in the neutral reference environment (inherited component). |
| `resources.carbon_gC` | gC | Labile carbon (reserves for seeds and endosporic gametophytes). |
| `resources.storage_gC` | gC | Storage reserves (≤ half the biomass). |
| `resources.nutrientStatus` | 0–1 | Yesterday's nutrient-supply factor (1 for dependants). |
| `size.rootFraction`, `size.leafFraction` | fraction of biomass | Roots (free-living vascular sporophytes) or rhizoids/absorptive tissue (others); photosynthetic tissue. Stem/support = 1 − both. |
| `size.biomass_gC`, `size.height_m`, `size.leafArea_m2` | gC, m, m² | Structural biomass, height, photosynthetic area. |
| `health.stress` | 0–1 | Raises mortality hazard. |
| `health.dormant`, `health.dryDays` | bool, d | Inactive (desiccated or seed); consecutive dry days. |
| `reproduction.sex` | — | female, male, bisexual or none. |
| `reproduction.gametangiaMature` | bool | Antheridia/archegonia mature. |
| `reproduction.organsInitiated` | bool | Cones or flowers initiated this year (perennial seed plants). |
| `reproduction.lastReleaseTick` | tick | Last spore or seed release. |
| `reproduction.attachedCount` | count | Attached sporophytes on this gametophyte. |
| `reproduction.ovules[]` | — | Seed plants: `femaleGametophyte` genome (P/2), `initiatedTick`, `pollinatedTick`, `pollenGenome`, `pollenParentId`, `selfed`, `fertilizedTick`, `embryo` (P), `nutritivePloidy`, `extraEmbryos` (Ephedra second fertilization). |
| `reproduction.seedTissue` | — | Seeds: nutritive tissue (`endosperm` 3P/2 or `femaleGametophyte` P/2) and, for Ephedra, `extraEmbryos`. |
| `reproduction.chillDays` | d | Days below 5 °C experienced by a seed. |
| `generationIndex` | count | Syngamy events on the maternal line since the founders. |
| `lineageZygoteTick` | tick | Zygote that began the current sporophyte generation on the maternal line. |
| `activeDays` | d | Days active in the current stage (development clock). |
| `dispersing` | — | Set on newly released seeds until the dispersal phase. |
| `history[]` | — | Up to 24 life events `{tick, event}`. |

## PropaguleCohort

`id`, `kind` (spore, microspore, megaspore, pollen, gemma), `templateId`, `lineageId`, `parentId`, `parentGenetId`,
`parentGenome` (P), `parentGenerationIndex`, `parentZygoteTick`, `ploidy` (P/2; gemmae carry the gametophyte's own ploidy), `count` (units),
`releasedTick`, `cell`, `pendingDispersal`, `kernelMean_m` (m), `windBiased`.

## LineageRecord

`id`, `templateId`, `name`, `sporophytePloidy` (P, even, ≥ 2), `founderTick`, `extinctTick`, `zygotes`, `intervalSum_d` and
`intervalCount` (zygote-to-zygote intervals, d), `maxGenerationIndex`.

## SimParams (defaults)

| Name | Default | Unit / meaning |
| --- | --- | --- |
| `climate.*` | see biological-model.md §4.4 | Climate statistics: `meanTemp_C`, `tempAmplitude_C`, `tempLag_d`, `tempAnomalySD_C`, `tempAnomalyAR`, `wetAfterWet`, `wetAfterDry`, `rainShape`, `rainScale_mm`, `precipScale`, `precipSeasonality`, `tempTrend_C_per_decade`, `precipTrend_pct_per_decade`, `droughtsPerYear`, `droughtLength_d`, `heatWavesPerYear`, `heatWaveLength_d`, `heatWaveAnomaly_C`, `lapseRate_C_per_m`, `prevailingWindToward_deg`, `prevailingWindStrength`, `dewEnabled`. |
| `canopyExtinctionK` | 0.5 | Beer–Lambert coefficient. |
| `seepage_mm_d` | 4 | Groundwater seepage where the water table is at the surface, falling to 0 at 0.9 m depth (mm d⁻¹). |
| `soilStep_d` | 30 | Days between slow soil-process steps. |
| `soilTimeAcceleration` | 10 | Soil processes run this many times faster than real time [S]. |
| `interception_mm_per_LAI` | 0.3 | Rain held per unit leaf-area index (mm). |
| `drainage_d` | 0.25 | Fraction of water above 75% capacity drained per day (scaled by sand). |
| `interflowShare` | 0.6 | Share of drainage moving downslope as interflow. |
| `fireIgnitionsPerYear` | 0.1 | Ignition attempts per year (× dryness). |
| `fireSpread` | 0.35 | Base spread probability to a neighbour. |
| `meadowGrazing` | 0 | Grazing pressure given to meadow cells at world construction. |
| `floodToleranceDays` | 10 | Days of continuous flooding after which flood-intolerant vascular plants (flood factor < 0.5) gain stress (+0.02 per day). |
| `filmThreshold` | 0.5 | Film index needed for swimming sperm. |
| `filmMinHours` | 2 | Film duration needed (h). |
| `soilWaterFertilization` | 0.6 | Soil-moisture fraction needed for sperm of subterranean gametophytes (clubmoss). |
| `censusInterval` | 30 | Ticks between censuses. |
| `mutationRatePerLocus` | 0.001 | Per locus per meiosis. |
| `mutationEffectSD` | 0.05 | Allele units (QTL); regulatory loci use 2×. |
| `nutrientResupply_d` | 0.01 | Fraction of the gap to fertility restored per day (d⁻¹). |
| `maxIndividuals` | 12000 | Performance cap on establishment. |
| `maxSporophytesPerCell` / `maxGametophytesPerCell` / `maxSeedsPerCell` | 4 / 6 / 6 | Per-cell slots. |
| `maxCohortsPerCellPerKind` | 2 | Propagule cohorts kept per cell for each lineage and propagule kind. |
| `eventLogLength`, `censusLength` | 400, 1200 | Rolling buffers. |

## Genome

`genome.sets`: P/2 or P arrays of 85 numbers in `LOCI` order. Locus kinds: `qtl` (27, continuous,
−4..4), `marker` (8, integers 0..31, neutral), `sexUV` (0 = U or X, 1 = V or Y), `sLocus` (1..24),
`reg` (48 regulatory network parameters, −4..4). Each locus has chromosome (1–6), position (cM),
dominance `h`, and expressing phases.

## PopGenRecord (census `genetics[lineageId]`)

`lineageId`; `n` (individuals sampled: living, non-seed); `geneCopies`; `breeders`; `He`, `Ho`
(0–1); `Fis`, `Fst` (null when undefined); `Nm` (migrants per generation, island model);
`allelicRichness` (alleles per marker); `NeHarmonic`, `NeVariance` (individuals); `selfingShare`
(0–1); `marker1` (allele → frequency for `M1a`).

## Experiment file

`format` ("plant-evolution-simulator/experiment"), `schemaVersion`, `simVersion`, `name`,
`savedAt` (ISO time, metadata only), `seed`, `tick`, `scenario`, `params`, `templateParams`,
`stateHash` (FNV-1a 64-bit of canonical state JSON), `state`.

## Template parameters added in stage 2 (per lineage, saved in `templateParams`)

| Name | Unit | Lineages | Meaning |
| --- | --- | --- | --- |
| `gemmaEstablishment_d` | d⁻¹ per unit | liverwort | Daily establishment chance of a gemma in the bank. |
| `releaseInterval_d`, `hornLifespan_d` | d | hornwort | Progressive spore release from the horn. |
| `mycorrhizaThreshold` | 0–1 | clubmoss | Inoculum needed for spore germination. |
| `floodMoisture`, `floodFilm` | fraction, index | water fern | Flooding that opens sporocarps. |
| `bankDecay_yr` | fraction yr⁻¹ | any (water fern 0.1) | Spore-bank viability loss. |
| `coneDay` | day of year | perennial seed plants | Day cones or flowers open (after phenology shift). |
| `pollinationWindow_d` | d | perennial seed plants | Ovule receptivity; unpollinated ovules then abort. |
| `pollenCloudRadius_cells` | cells | wind-pollinated seed plants | Radius over which the pollen cloud is averaged (0 = own cell). |
| `pollinatorVisitRate_d`, `pollinatorRadius_cells`, `geitonogamyShare`, `ovulesPerVisit` | — | animal-pollinated | Pollinator visits from the pollinator field. |
| `pollinationToFertilization_d` | d | seed plants | Pollen-tube interval (120 d in cycad and Ginkgo). |
| `secondFertilizationProb` | probability | Ephedra | Second sperm fuses with the ventral canal nucleus. |
| `seedWindBiased` | 0/1 | seed plants | Seed dispersal follows the wind. |
| `germinationMinMoisture`, `chillDaysRequired`, `germinationLastDay` | fraction, d, day | seed plants | Germination cues. |

## Stage 4 additions to individuals, templates and census

* New heritable traits: `pHOptimum`, `pHBreadth`, `shadeTolerance`, `floodTolerance`,
  `heatTolerance`, `metalTolerance` (allele units, 0 = template default). `mineralTolerance` now
  means salinity tolerance. New QTLs: PHO1, PHB1, HEA1, SHD1, FLD1 (sporophyte only), MET1; 91 loci
  per set.
* New template parameters (niche centres, editable): `pHOpt` (pH), `pHBreadth` (pH units, SD of the
  Gaussian), `floodTol` (0–1), `heatMax_C` (°C), `salinityTol_dSm` (dS m⁻¹), `moistPref` (0–1,
  wetness used for founder placement).
* `FounderSpec.placement`: 'region' (default) or 'suitable' (niche-weighted rejection sampling).
* `CensusRecord.niches[lineageId]`: realized niche, `n`, and [mean, SD] of `pH`, `moisture` (soil
  water fraction), `tempOffset_C`, `light` (canopy openness), `salinity_dSm`, `metals`, plus mean
  niche `traits`.

## Stage 5 additions (schema 3)

### SimState

| Field | Type / unit | Meaning |
| --- | --- | --- |
| `animals` | Animal[] | `id`, `species` ('pollinator', 'grazer', 'frugivore'), `cell`, `energy_kJ`, `bornTick`, `activeDays` (days not in diapause or migration), `gut` (seed ids and tick eaten). |
| `ledger` | LedgerYear[] | One per calendar year (last 300). `carbon` (gC m⁻² of map per year): `gpp`, `autoResp`, `growthResp`, `litterfall`, `overstoryLitter`, `heteroResp`, `fire`, `grazed`, `propagules`. `water` (mm): `precip`, `interception`, `evapotranspiration`, `runoffOut`, `percolation`, `seepage`, `storageChange` (unused, 0). `nitrogen` / `phosphorus` (g m⁻²): `deposition` / `weathering`, `uptake`, `returned` (in dead tissue, informational), `mineralized` (incl. dung N), `leached` (incl. ceiling losses, erosion, minus deposits), `fire` (P: negative = ash input), `unmet`. `startPools` and `pools`: `plantC`, `litterC`, `soilOrganicC` (gC m⁻²), `soilWater`, `surfaceWater` (mm), `availableN`, `availableP` (g m⁻²). |
| `occupancy` | map lineage id → patch ids | Patches occupied at the last census. |
| `demoCounts` | map lineage id → {births, recruits, deaths, reproducers} | Counts since the last census (reset at each census). |
| `baseline` | {seed, scenario, params, templateParams} | Creation settings; never changed. |

### Individual.reproduction (new fields)

`seasonsReproduced`, `lastReproYear` (−1), `firstReproTick` (−1), `sexualEvents`,
`clonalOffspring`, `deferFlowering` (annual herb biennial switch), `vernalDays` (cold days as a
rosette), `establishedTick` (germination tick; −1 if born free-living).

### LineageRecord.lifeHistory

`reproducerDeaths`, `semelparous`, `iteroparous`, `annual`, `biennial`, `reproSeasonsSum`,
`ageAtFirstReproSum_d`, `lifespanSum_d`, `nonReproducerDeaths`, `sexualBirths`, `clonalBirths`.

### CensusRecord

`demography` (by lineage id): `n` (free-living), `births`, `recruits`, `deaths`, `reproducers`,
`colonized`, `vacated`, `seedBank`, `propaguleBank`, `seedBankAge_d`, `patches` (ids),
`bankOnlyPatches`, `genets`, `ramets`, `lambda`. `animals`: counts by species (when animals are on).

### SimParams

| Field | Default | Range | Meaning |
| --- | --- | --- | --- |
| `interactions.facilitation` | 0.5 | 0–3 | Nurse effect strength |
| `interactions.pathogens` | 0.5 | 0–3 | Conspecific soil-pathogen strength |
| `interactions.seedPredation` | 0.5 | 0–3 | Seed and spore bank predation |
| `interactions.mycorrhizalFeedback` | 0.5 | 0–3 | Mycorrhizal benefit, cost and inoculum dynamics |
| `interactions.decomposers` | 1 | 0–5 | Multiplier on decomposition and mineralization |
| `animals.pollinators` / `grazers` / `frugivores` | 0 / 0 / 0 | 0–500 / 0–200 / 0–200 | Starting numbers (0 = off) |
| `nDeposition_gN_m2_yr` | 1 | 0–10 | Atmospheric N deposition |

### Template parameters

Annual herb: `vernalizationDays` 40, `rosetteBreakDay` 60, `rosetteDay` 240, new stage `rosette`.
Seed plants: `runnerRate_d` (0; perennial herb 0.01), `runnerMinBiomass_gC` 6, `runnerCost_gC` 1.5,
`runnerFirstDay` 150, `runnerLastDay` 270.

### Genome

Two QTLs on chromosome 4, sporophyte-expressed: `VRN1` (20 cM; vernalization +1) and `PEP1`
(50 cM; perennation +1, reproductive effort −0.3); 93 loci per set. Traits `vernalization` and
`perennation` (angiosperms).
