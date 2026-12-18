# Data dictionary (schema version 1, simulator 0.3.0)

All state is plain JSON. Types are in `src/engine/core/types.ts`.

## SimState

| Field | Type / unit | Meaning |
| --- | --- | --- |
| `schemaVersion` | integer | Save schema version (1). |
| `simVersion` | string | Simulator version that created the state. |
| `seed` | string | Random seed. |
| `scenario` | ScenarioSettings | World size, cell size (m), latitude (°), patch count, founders. |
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
| `commandQueue` / `commandLog` | Command[] | User commands waiting / applied (with the tick applied). |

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
| `layers.wetness` | 0–1 | Static topographic wetness. |
| `layers.canopyOpenness` | 0–1 | Fraction of above-canopy light reaching the plant layer. |
| `layers.whc_mm` | mm | Water-holding capacity. |
| `layers.soilWater_mm` | mm | Soil water today. |
| `layers.film` | 0–1 | Surface water film index today. |
| `layers.filmHours` | h | Film duration today. |
| `layers.leafArea_m2` | m² | Leaf area of living plants in the cell. |
| `layers.pollinators` | 0–1 | Pollinator activity. |
| `layers.fertility` | 0–1, relative | Long-term nutrient supply capacity (static; patch-based). |
| `layers.soilNutrients` | 0–1, relative | Available mineral nutrients today; depleted by growth (0.0015 per gC m⁻²), resupplied toward fertility at `nutrientResupply_d`. |
| `layers.mineralStress` | 0–1 | Salinity or toxic-mineral stress (static); cuts carbon gain unless tolerant. |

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
| `climate.*` | see biological-model.md §4 | Weather generator. `precipScale` multiplies rain; `dewEnabled`. |
| `canopyExtinctionK` | 0.5 | Beer–Lambert coefficient. |
| `seepage_mm_d` | 4 | Groundwater seepage at wetness 1 (mm d⁻¹). |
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
