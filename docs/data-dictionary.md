# Data dictionary (schema version 1, simulator 0.1.0)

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
| `census` | CensusRecord[] | Every 30 ticks: counts by template and stage, propagule units by kind. |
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

## Weather

`wet` (bool), `precip_mm` (mm), `tmin_C`, `tmax_C`, `tmean_C` (°C), `anomaly_C` (°C, AR(1) state),
`rh_pct` (%), `dew` (bool), `dayLength_h` (h), `par_mol` (mol m⁻² d⁻¹), `windDir_rad` (rad, direction
the wind blows toward), `windSpeed_ms` (m s⁻¹).

## Individual

| Field | Unit | Meaning |
| --- | --- | --- |
| `id`, `lineageId`, `genetId` | — | Identity; ramets of one genet share `genetId`. |
| `alive` | bool | False once dead (removed at the end of the phase). |
| `templateId` | — | moss, selaginella, fern, conifer, annualHerb. |
| `phase` | — | gametophyte or sporophyte. |
| `stage` | — | Template stage id (see the Life cycles tab). |
| `ploidy` | chromosome sets | Equals `genome.sets.length`; 1 for gametophytes, 2 for sporophytes here. |
| `motherId`, `fatherId` | — | Parents (father null for spores and clonal ramets; mother is the spore's parent sporophyte for gametophytes). |
| `originEvent` | — | founder, syngamy, selfing, spore, clonal. |
| `bornTick`, `stageEnteredTick` | tick | Birth (seeds: release) and current stage entry. |
| `cell`, `pos` | index, m | Cell, and position inside the cell. |
| `hostId` | — | Gametophyte this sporophyte is attached to, or null. |
| `genome.sets` | allele values | One vector per chromosome set (loci in `LOCI`). |
| `traits` | trait units | Expressed values (additive mean). |
| `resources.carbon_gC` | gC | Labile carbon (reserves for seeds and endosporic gametophytes). |
| `size.biomass_gC`, `size.height_m`, `size.leafArea_m2` | gC, m, m² | Structural biomass, height, photosynthetic area. |
| `health.stress` | 0–1 | Raises mortality hazard. |
| `health.dormant`, `health.dryDays` | bool, d | Inactive (desiccated or seed); consecutive dry days. |
| `reproduction.sex` | — | female, male, bisexual or none. |
| `reproduction.gametangiaMature` | bool | Antheridia/archegonia mature. |
| `reproduction.organsInitiated` | bool | Cones initiated this year (conifer). |
| `reproduction.lastReleaseTick` | tick | Last spore or seed release. |
| `reproduction.attachedCount` | count | Attached sporophytes on this gametophyte. |
| `reproduction.ovules[]` | — | Seed plants: `femaleGametophyte` genome (P/2), `initiatedTick`, `pollinatedTick`, `pollenGenome`, `pollenParentId`, `selfed`, `fertilizedTick`, `embryo` (P), `nutritivePloidy`. |
| `reproduction.seedTissue` | — | Seeds: nutritive tissue (`endosperm` 3n or `femaleGametophyte` 1n). |
| `reproduction.chillDays` | d | Days below 5 °C experienced by a seed. |
| `generationIndex` | count | Syngamy events on the maternal line since the founders. |
| `lineageZygoteTick` | tick | Zygote that began the current sporophyte generation on the maternal line. |
| `activeDays` | d | Days active in the current stage (development clock). |
| `dispersing` | — | Set on newly released seeds until the dispersal phase. |
| `history[]` | — | Up to 24 life events `{tick, event}`. |

## PropaguleCohort

`id`, `kind` (spore, microspore, megaspore, pollen), `templateId`, `lineageId`, `parentId`,
`parentGenome` (P), `parentGenerationIndex`, `parentZygoteTick`, `ploidy` (P/2), `count` (units),
`releasedTick`, `cell`, `pendingDispersal`, `kernelMean_m` (m), `windBiased`.

## LineageRecord

`id`, `templateId`, `name`, `founderTick`, `extinctTick`, `zygotes`, `intervalSum_d` and
`intervalCount` (zygote-to-zygote intervals, d), `maxGenerationIndex`.

## SimParams (defaults)

| Name | Default | Unit / meaning |
| --- | --- | --- |
| `climate.*` | see biological-model.md §4 | Weather generator. `precipScale` multiplies rain; `dewEnabled`. |
| `canopyExtinctionK` | 0.5 | Beer–Lambert coefficient. |
| `seepage_mm_d` | 4 | Groundwater seepage at wetness 1 (mm d⁻¹). |
| `filmThreshold` | 0.5 | Film index needed for swimming sperm. |
| `filmMinHours` | 2 | Film duration needed (h). |
| `censusInterval` | 30 | Ticks between censuses. |
| `mutationRatePerLocus` | 0.001 | Per locus per meiosis. |
| `mutationEffectSD` | 0.05 | Trait units. |
| `maxIndividuals` | 12000 | Performance cap on establishment. |
| `maxSporophytesPerCell` / `maxGametophytesPerCell` / `maxSeedsPerCell` | 4 / 6 / 6 | Per-cell slots. |
| `maxCohortsPerCell` | 6 | Propagule packets kept per cell. |
| `eventLogLength`, `censusLength` | 400, 1200 | Rolling buffers. |

## Experiment file

`format` ("plant-evolution-simulator/experiment"), `schemaVersion`, `simVersion`, `name`,
`savedAt` (ISO time, metadata only), `seed`, `tick`, `scenario`, `params`, `templateParams`,
`stateHash` (FNV-1a 64-bit of canonical state JSON), `state`.
