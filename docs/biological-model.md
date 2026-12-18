# Biological model guide (stage 4: environment and niches, simulator 0.4.0)

Evidence tags, as in the design spec and in the app's Model tab:
**[E]** established biology (textbook or review consensus); **[A]** model abstraction chosen for
tractability; **[S]** speculative or playability choice with no calibration.

Every number below is a model default, not a biological constant. Units are in parameter names
(`_d` days, `_m` metres, `_gC` grams of carbon, `_C` degrees Celsius, `_mm` millimetres, `_h` hours).
Lineage parameters are listed per template in the app (Model tab) and saved with every experiment.

## 1. Units of time

| Unit | Definition | Tag |
| --- | --- | --- |
| tick | 1 simulated day; the only atomic step | [A] |
| season | 4 blocks of 91.25 d; day 0 is the northern spring equinox, so season 0 is spring | [A] |
| year | 365 ticks | [A] |
| generation | **not a time unit**. Measured per lineage as the mean zygote-to-zygote interval on the maternal line, from individual records | [E] concept, [A] estimator |

In the default demonstration (seed `demo-1`, 12 years) the measured mean generation times were:
annual herb 398 d, spikemoss 523 d, fern 1,826 d, moss 2,001 d, conifer 3,334 d. They depend on
parameters and conditions and are not calibrated to real species.

## 2. Individuals, phases and ploidy

* **Modeled [E]:** every free-living or attached body of one life-cycle phase is an individual with
  an id, lineage, genet, phase, stage, ploidy, mother and father ids, origin event, birth tick, cell
  and position, host (if attached), genome, expressed traits, carbon pool, size, health,
  reproductive state, lineage generation index and a capped life history.
* Gametophytes carry P/2 chromosome sets and sporophytes P. P is a property of the **lineage**
  (`LineageRecord.sporophytePloidy`, even, ≥ 2; default 2). A scenario can found a polyploid lineage
  (`FounderSpec.ploidy`, e.g. 4): its gametophytes, spores and pollen are then 2x, its sporophytes 4x
  and an angiosperm's endosperm 6x. Meiosis of a polyploid draws P/2 of the P sets at each locus
  independently (polysomic inheritance [A]; real allopolyploids are often disomic).
  Exactly four actions change ploidy or genetic identity: **meiosis** (P → P/2: spores, micro- and
  megaspores, pollen, the megaspore that forms an ovule's female gametophyte), **mitotic
  gametogenesis** (P/2 → P/2 gametes), **syngamy** (P/2 + P/2 → P) and **clonal propagation** (no
  change). The engine refuses any individual whose genome ploidy does not match its stage.
* **Simplified [A]:** spores and pollen are cohorts (packets) with genotypes drawn only when a unit
  establishes or fertilizes. Seed-plant female gametophytes live in ovule records on the parent
  sporophyte, never as free agents (they are never free-living [E]).
* **Not yet modeled:** origin of polyploids within a run (unreduced gametes), mixed-ploidy crosses, apomixis and apogamy (Prompts 4, 8).

## 3. Genome, inheritance and expression (stage 3)

Code: `src/engine/genetics/architecture.ts` (loci and traits), `genome.ts` (meiosis, syngamy,
mutation, expression), `grn.ts` (regulatory network). Tests: `tests/genome.test.ts`.

### 3.1 Architecture [A, built on E principles]

* **Chromosomes and map:** 6 chromosomes per set, 120, 110, 100, 90, 80 and 80 cM long. Every
  lineage shares this map in this stage (a lineage-specific karyotype is a later increment).
* **Loci per chromosome set (85 in all):**
  * 27 quantitative trait loci (QTLs) with continuous allele values (founder mean 0, SD 0.3,
    clamped to ±4), each with a map position, a dominance coefficient *h*, the phases that express it,
    and **pleiotropic** effects on one or more traits (e.g. `PHS1` adds +1 photosynthesis and +0.6
    respiration; `WUE1` adds +1 water-use efficiency and −0.3 photosynthesis; `DEF1` adds +1 defense
    and −0.3 photosynthesis). The full table is in the app (Genetics tab, "Loci in map order").
  * 8 neutral microsatellite-like markers (`M1a`, `M1b`, `M2` … `M6`), integer alleles 0 to 31,
    stepwise mutation. `M1a` and `M1b` are 55 cM apart on chromosome 1 (expected recombination
    fraction 0.33 under Haldane's map) to demonstrate linkage.
  * The sex-determining region `sexUV` (chromosome 4) and the S-locus `sLocus` (chromosome 3, 24
    alleles), as in stage 2; neither mutates.
  * 48 regulatory loci that set the weights, biases and baselines of the gene-regulatory network
    (section 3.4), spread over all 6 chromosomes.
* **Traits:** 24 heritable traits in 5 domains (morphology, physiology, phenology, reproduction,
  life history). Each trait lists the clades in which it acts (e.g. autonomous `selfing` acts only in angiosperms, seed traits only in seed plants). A trait value of 0 is the
  template default (the life-cycle templates already encode each clade's anatomy, so e.g.
  `rootInvestment` in a bryophyte gametophyte acts on rhizoids, never roots); trait units are standardized (effects are multiplicative, typically
  × exp(0.1 to 0.3 × value)).

### 3.2 Inheritance [E mechanisms, A parameters]

* **Meiosis** happens only where it happens in the life cycle: in sporangia of the sporophyte
  (bryophyte capsules, lycophyte and fern sporangia, micro- and megasporangia of seed plants).
  For each chromosome, two homologues (of the P sets) are paired at random; the number of crossovers
  is Poisson with mean L/100 (L in cM; Haldane 1919: no interference) at uniform positions; one
  recombinant chromatid goes to each daughter set. Chromosomes assort independently, so loci on
  different chromosomes recombine at 0.5 and linked loci at r = ½(1 − e^(−2d)). Polyploid meiosis
  (P = 4) pairs sets at random as bivalents (no quadrivalents, no double reduction) [A].
* **Gametes of haploid gametophytes are mitotic** (no meiosis, no recombination): the egg or sperm
  of a moss or fern gametophyte is a copy of the gametophyte's single set (with the low mitotic
  mutation rate). Seed-plant pollen and embryo sacs are the products of meiosis followed by mitoses,
  likewise [E].
* **Syngamy** joins the egg's and sperm's sets: the zygote has P sets. Intragametophytic selfing in a
  bisexual bryophyte or fern gametophyte joins two copies of one set, giving a sporophyte that is
  homozygous at every locus in one generation [E: Klekowski 1969; Haufler et al. 2016].
* **Mutation [S: accelerated]:** per locus per meiosis, `mutationRatePerLocus` = 1e-3 (range 0 to
  1e-2). QTL alleles change by N(0, `mutationEffectSD` = 0.05). Regulatory alleles: 10% of mutations
  are loss of function (value set to 0, removing that link), otherwise N(0, 0.1), clamped to ±4.
  Marker alleles step ±1. Mitotic mutation (clonal ramets, gametes from haploid tissue) is 1/100 of the
  meiotic rate. Real per-locus rates are lower (roughly 1e-8 per site; 1e-3 to 1e-4 per generation for
  microsatellites) — the accelerated rate keeps runs of a few hundred years informative.

### 3.3 Expression by ploidy and phase [E principle, A detail]

* Every locus lists the phases that express it (`expressedIn`). Gametophyte-only loci (e.g. `GPH1`
  photosynthesis, `DES1` desiccation tolerance) are invisible in sporophytes and vice versa, so
  selection on the two generations can differ. A locus not expressed in a phase contributes 0 there.
* **Haploid tissue (one set) expresses its single allele directly.** There is no dominance in a
  haploid; recessive alleles are exposed to selection in every gametophyte [E].
* **Two or more sets:** value = mean + (2h − 1) × (max − min) / 2, where h is the locus's
  dominance coefficient for the larger allele (h = 0.5 additive; h = 1 the larger allele is
  completely dominant; h = 0 the smaller). This applies to diploid sporophytes and to the diploid
  gametophytes of autotetraploid lineages. **Dosage beyond two sets is not modeled.**
* **Epistasis [A]:** three pairs of QTLs interact multiplicatively on one trait (PHS1 × PHS2 on
  photosynthesis, coefficient −0.3, diminishing returns; MAT1 × REP1 on longevity, −0.3; DOG1 ×
  GER1 on dormancy, +0.2). The regulatory network adds further, nonlinear, epistasis between
  regulatory loci.
* **Genetic correlations** arise from pleiotropy (shared loci) and from linkage disequilibrium
  between nearby loci (e.g. PHS1 and PHS2, 6 cM apart). The Genetics tab shows the correlation
  matrix among individuals of a lineage.

### 3.4 Gene-regulatory network and development [A, inspired by artificial-life GRNs]

Plants are modeled as running an inherited, bounded regulatory program, not arbitrary code.

* **Signals (9):** day length, temperature, water, light, carbon status, size, age, accumulated
  chilling, nutrient status, each scaled to about −1..1.
* **Regulators (5):** PHOTO (photoperiod/vernalization integrator), STRESS (ABA-like water and cold
  signalling), SUGAR (sugar/TOR-like carbon and nutrient status), AGE (developmental age, like the
  miR156/SPL timer) and SHADE (phytochrome-like shade signal). Each activation a = tanh(bias +
  w₁ s₁ + w₂ s₂ + c × a_other); each of these numbers is an inherited regulatory locus.
  The biological analogies are loose: the nodes are named for the processes they stand for.
* **Developmental modules (9):** germination, dormancy, maturation, reproduction, senescence,
  clonal growth, root/rhizoid allocation, leaf/photosynthetic allocation, storage. Each output
  o = sigmoid(Σ W × a + bias + 0.8 × trait baseline) in 0..1, where 0.5 reproduces the template's
  stage-2 behaviour. Life-cycle templates read the modules: maturation thresholds × (1.5 − maturation),
  reproductive output × (0.5 + reproduction), seed and spore chilling need × (0.5 + dormancy),
  germination chance, clonal rates, maximum age × (1.5 − senescence), allocation fractions.
* **Plasticity versus inherited variation:** each individual stores both its **realized** module
  values (`dev.out`, today's signals) and its **genotypic** values (`dev.ref`, the same network in a
  neutral reference environment, all signals 0). The inspector shows both; their difference is the
  environmentally induced part of the phenotype.
* **Mutation** of a regulatory locus changes one link weight or bias, which can alter several
  modules (and so several traits) at once. Loss-of-function mutations remove a link.
* **Safety limits:** fixed size (5 regulators, 9 modules, 48 parameters), weights clamped to ±4,
  bounded activations (tanh, sigmoid), and one synchronous update every 2 days for active individuals
  and every 5 days for seeds (staggered by individual id). There is no loop or executable code.
* **Dormant stress quiescence:** an active vascular plant whose dormancy module exceeds 0.9 (e.g. in
  drought) becomes quiescent.

## 4. World and environment (stage 4)

Code: `src/engine/environment/` (`terrain.ts`, `geology.ts`, `hydrology.ts`, `weather.ts`,
`climate.ts`, `world.ts`, `editing.ts`, `presets.ts`) and `src/engine/ecology/` (`disturbance.ts`,
`niche.ts`). Every environmental value lives in a per-cell layer (data dictionary, "World") that
the player can show on the map, inspect cell by cell, and edit (section 4.9).

### 4.1 Grid, habitat patches and heterogeneity [A]

| Modeled | Simplified / assumed | Parameters (default, range) | Tag |
| --- | --- | --- | --- |
| Square cells (`cellSize_m` 1 m; 0.1 to 100), default 48 × 32 | Every process works at cell resolution; one weather station for the world | `width`, `height`, `cellSize_m` | [A] |
| Discontinuous patches: a Voronoi mosaic of meadow, woodland, rock outcrop and wet hollow, weighted by `patchWeights`; 4% scattered boulders; painted patches (corridors) | Sharp patch edges | `patchCount` 14, `patchWeights` | [A] |
| Continuous gradients: elevation, wetness, canopy openness, soil properties | — | — | [A] |
| Fine-grained microhabitats: fractal noise in elevation (feature size `featureSize_cells`), per-cell wetness noise, patchy parent material and boulders put contrasting conditions (rock and soil, wet and dry, acid and base) within a few metres | Noise is synthetic, not a real landscape | `terrain.relief_m`, `terrain.featureSize_cells`, `geology.layout` | [A] |

### 4.2 Terrain and topography [E methods, A values]

* **Elevation** = tilted plane (`tilt_m` over the map, falling north to south by default) + an
  optional valley trough + fractal value noise (3 octaves). [A]
* **Slope and aspect** by central finite differences; aspect is the downhill direction in degrees
  clockwise from north (−1 on flat ground). [E method]
* **Flow routing**: each cell drains to its steepest downhill neighbour (D8; O'Callaghan and Mark
  1984). Contributing area (`flowAccum`, cells) accumulates from high to low; cells with no lower
  neighbour inside the map are closed depressions. [E method]
* **Wetness** combines relative elevation, the topographic wetness index ln(a / tan β) (Beven and
  Kirkby 1979), water bodies and habitat. Water-table depth = 3 m × (1 − wetness). [A]
* **Landform classes** (flat, ridge, upper, mid and lower slope, valley floor, depression) from
  relative elevation, slope and a topographic position index (radius 2 cells). [A]
* **Water bodies**: ponds (radius 1 to 2 cells) are placed in the lowest ground with a marsh fringe;
  streams occupy cells whose contributing area exceeds `streamThreshold_cells`. Ponds and streams
  have no establishment slots; marsh cells are waterlogged ground that flood-tolerant lineages
  (water fern, willow-like shrub) handle best. [A]

### 4.3 Microclimate [E direction, A values]

* Temperature offset = −lapse rate × (elevation − mean elevation) + 1.5 °C × sin(slope) ×
  cos(aspect − equatorward). Default lapse rate 0.0065 °C m⁻¹ (standard environmental lapse rate;
  Barry 2008). [E lapse rate, A slope term]
* Relative radiation = 1 + 0.9 × sin(slope) × cos(aspect − equatorward), clamped 0.4 to 1.4:
  equator-facing slopes are sunnier, warmer and drier (higher evapotranspiration), poleward slopes
  cooler and moister. [E direction, A magnitude]
* Every temperature an organism experiences (photosynthesis Q10, frost, heat stress, development
  cues, germination) is the station temperature plus its cell's offset.
* Not modeled: cold-air pooling, canopy buffering of temperature, snow.

### 4.4 Weather and climate [E methods, A values]

**Climate** is the long-term statistics in `ClimateParams`; **weather** is one random draw per day
from them (`drawWeather`). They are kept apart in code, in the UI (World tab: expected monthly
normals beside the observed yearly record) and in saves.

| Component | Modeled | Parameters (default) | Tag |
| --- | --- | --- | --- |
| Precipitation occurrence | Two-state wet/dry Markov chain (Richardson 1981); wet-day probability × (1 + seasonality × sin(season)): positive = summer rain, negative = Mediterranean winter rain | `wetAfterWet` 0.62, `wetAfterDry` 0.32, `precipSeasonality` 0 (−1 to 1) | [E method] |
| Amounts | Gamma-distributed rain on wet days | `rainShape` 0.8, `rainScale_mm` 6, `precipScale` 1 | [E method] |
| Temperature | Seasonal sinusoid + AR(1) anomaly; wet days 1.5 °C cooler; daily range larger on clear days | `meanTemp_C` 10, `tempAmplitude_C` 10, `tempLag_d` 28, `tempAnomalySD_C`, `tempAnomalyAR` | [E method] |
| Humidity, dew | Relative humidity from wet/dry state and season; dew on clear humid nights | `dewEnabled` | [A] |
| Wind | Direction is a random walk pulled toward the prevailing direction; speed AR(1) | `prevailingWindToward_deg` 90, `prevailingWindStrength` 0.3 | [A] |
| Day length and light | Astronomical day length (Cooper 1969 declination); PAR scaled by day length and solar elevation, × 0.45 on wet days | `latitude_deg` 45 | [E] |
| Drought spells | Start at `droughtsPerYear`, exponential length; wet-day probability × 0.15, +1 °C, lower humidity | 0.3 per year, mean 20 d | [A] |
| Heat waves | Warm half of the year only; + `heatWaveAnomaly_C` | 0.3 per year, mean 5 d, +6 °C | [A] |
| Frost and heat extremes | Emerge from the temperature process; frost uses daily minimum, heat stress uses daily maximum, both with the cell offset | — | [A] |
| Trends | Mean temperature + `tempTrend_C_per_decade` × years; precipitation × (1 + `precipTrend_pct_per_decade`/100 × decades) | 0 | [A] |

Drought and heat-wave starts are drawn from a separate random stream (`climate`), so changing their
frequency does not shift the day-to-day weather sequence. `climateNormals` gives the expected
monthly mean temperature, wet days, rainfall and day length for any year of the run (including
trends); `state.climateLog` records what actually happened, year by year (mean temperature,
rainfall, wet, frost, hot, drought and heat-wave days, extremes, fires). A test checks that 5 years
of weather match the normals.

### 4.5 Geology and soils [E direction, A values, S time acceleration]

Geology and soil chemistry are separate but linked layers (Jenny 1941: soil = f(climate,
organisms, relief, parent material, time)).

* **Parent material** (per cell, fixed unless edited): granite, limestone, sandstone, shale,
  serpentine (ultramafic), alluvium, peat, marine sediment. Each sets a texture, starting pH,
  carbonate buffering, weathering rate, potential supply of K, Ca, Mg and P, metal load (high in
  serpentine: Ni, Cr, Co are lumped as "metals") and salinity (marine). Layouts: bands, patches or
  uniform. [E direction: Brady and Weil 2017; serpentine: Brady, Kruckeberg and Bradshaw 2005]
* **Soil layers**: depth (cm), sand and clay (%), pH, organic matter (%), N, P, K, Ca, Mg
  (relative availability 0 to 1), salinity (dS m⁻¹ as electrical conductivity), metals (0 to 1),
  litter (gC m⁻²). Initial soils come from parent material, landform (shallow on ridges and steep
  slopes, deep in valleys), and habitat (organic wet hollows, thin rock outcrops). [A]
* **Derived properties** (`deriveSoil`): water-holding capacity = available water (mm per cm, from
  texture and organic matter, after the shape of Saxton and Rawls 2006) × depth (to 100 cm);
  infiltration capacity from texture, organic matter and trampling; fertility = a weighted
  geometric mean of N, P, K, Ca, Mg × pH availability (nutrients are most available near pH 6.5)
  × a Ca:Mg penalty below 0.5 (the serpentine syndrome) × a shallow-soil penalty. [A]
* **Slow processes** (`soilProcesses`, every `soilStep_d` 30 days, deterministic):
  weathering toward the parent material's supply (faster when warm and moist); soil formation
  (~0.2 mm per year); leaching of Ca, Mg, K, N and salts by percolating water, slowed by carbonate;
  pH relaxing toward a value set by base saturation (buffered toward pH 8 on limestone); litter
  decomposition (k ≈ 0.4 per year at 10 °C, slowed by cold and waterlogging) feeding soil organic
  matter and N mineralization (Chapin, Matson and Vitousek 2011); erosion of soil by runoff on
  steep bare ground, deposited in the receiving cell; flood deposition of fine sediment. [E
  direction, A rates]
* **Time acceleration** [S]: soil processes run `soilTimeAcceleration` (10) times faster than real
  time so that soil change is visible within a game session. Set it to 1 for real-time soils. This
  is a playability choice; with it, soil change is too fast relative to plant generations.

### 4.6 Hydrology [A, E concepts]

Daily water balance per cell, routed from the highest to the lowest cell (D8):

1. Interception: min(rain, 0.3 mm × LAI), LAI including the unsimulated overstory
   (4 × (1 − canopy openness)). `interception_mm_per_LAI` 0.3.
2. Infiltration up to the cell's capacity; the rest is infiltration-excess runoff (run-on to the
   receiver, lost at the map edge, ponded in a closed depression).
3. Evapotranspiration ∝ soil-water fill × relative radiation.
4. Drainage above 75% of capacity, faster in sand (`drainage_d` 0.25); `interflowShare` (0.6)
   moves downslope as interflow, the rest percolates below the root zone (drives leaching).
5. Groundwater: where the water table is within 0.9 m, seepage adds water (`seepage_mm_d` 4).
6. Saturation-excess runoff; ponds hold up to 400 mm, streams up to 40 mm and pass the rest on.
   Ground with > 10 mm standing water is flooded (`floodDays` counts consecutive days).

**Soil moisture vs free-water film.** Soil moisture (mm in the root zone) is what vascular roots
and seed germination use. The free-water film (index 0 to 1 plus hours) is set by rain, dew,
saturated soil, marsh (≥ 0.7) and standing water (1). It controls swimming sperm in bryophytes,
lycophytes and ferns and the hydration of poikilohydric gametophytes. It plays no role in seed-plant
fertilization. The two are separate variables, and a test checks that moist soil does not imply a
film. [E: free water is required for flagellate sperm, Haufler et al. 2016; A: the index]

Not modeled: snow, frozen soil, vertical soil layers, stream channels wider than a cell.

### 4.7 Light and canopy [E physics, A strata]

* PAR at the top of the simulated plants = above-canopy PAR × canopy openness × relative radiation
  × exp(−k × side shade). Side shade = 0.5 × the mean leaf-area index of tall plants (taller than
  max(1 m, half a cell)) in the 8 neighbouring cells, so a large tree shades its neighbours.
* Within a cell, Beer–Lambert attenuation by the leaf area of taller plants (Monsi and Saeki 1953),
  `canopyExtinctionK` 0.5.
* Canopy openness is the unsimulated overstory; it recovers toward its base value (`canopyBase`)
  over about 8 years after fire or clearing, so disturbance creates temporary open habitat.
* Shade tolerance is heritable: light half-saturation = 10 × exp(−0.35 × shadeTolerance); the
  QTL that raises it lowers maximum photosynthesis (trade-off; Valladares and Niinemets 2008). [A]

### 4.8 Disturbance [E concepts, A rates]

Disturbances both kill and open space: survivors and seed banks recolonize, and the open canopy and
ash nutrients favour fast recruiters (Pickett and White 1985; Bond and Keeley 2005).

| Kind | Modeled | Parameters (default) | Tag |
| --- | --- | --- | --- |
| Fire | Ignition at `fireIgnitionsPerYear` × dryness on dry days; spread to the 8 neighbours with probability from fuel (biomass + litter), dryness, `fireSpread` and wind; stopped by water and barriers. Survival: seeds 0.85, gametophytes 0.25, sporophytes rise with height, stored reserves, defense and thermal tolerance; survivors lose 60% biomass. Ash: P, K, Ca up, pH +0.2, N −10%, litter burned, canopy opens to 0.92 | 0.1 per year, `fireSpread` 0.35 | [A] |
| Grazing | Daily biomass loss 1% × grazing × palatability, palatability = exp(−0.5 × defense), sporophytes under 2 m; very small plants can die. Defense is costly (stage 3 allocation), so this is a trade-off (Coley, Bryant and Chapin 1985) | per-cell `grazing` 0 (meadows 0 by default; `meadowGrazing`) | [A] |
| Trampling | Kills plants under 0.3 m with a small daily probability; lowers infiltration | per-cell `trampling` 0 | [A] |
| Flooding | Emerges from hydrology; user floods add 150 mm standing water. Waterlogging lowers carbon gain unless flood tolerant | `floodToleranceDays` 10 | [A] |
| Erosion | Emerges from runoff (section 4.5); user erosion removes 80% of soil depth, litter, half the N and P, and 70% of individuals | — | [A] |
| Clearing | User tool: kills everything in the cells and removes seed banks and litter | — | [S tool] |

### 4.9 Niches: tolerance curves and performance [E concepts, A curves]

Performance is not one fitness number. Daily carbon gain = maximum rate × the product of factors
(each 0 to 1), shown per individual in the Inspector:

| Factor | Curve | Heritable modifier (QTL) | Trade-off |
| --- | --- | --- | --- |
| light | saturating in PAR, half-saturation from shadeTolerance | SHD1 | −0.3 photosynthesis |
| temperature | Q10 response to cell temperature, cold limitation | (stage 3 thermalTolerance) | — |
| water | soil moisture vs water-use trait; poikilohydric gametophytes use the film | (stage 3 waterUse) | — |
| nutrients | available nutrients × mycorrhiza | — | — |
| pH | Gaussian around pHOpt + 0.5 × pHOptimum, width pHBreadth × exp(0.25 × trait) | PHO1, PHB1 | breadth costs exp(−0.12 × trait) at the optimum (generalist cost) |
| salinity | 1 / (1 + (EC / tolerance)²) (Munns and Tester 2008) | mineralTolerance | (stage 3) |
| metals | 1 − 0.9 × (metals + 0.6 × Al toxicity at low pH) × exp(−0.7 × metalTolerance) (Kochian et al. 2015) | MET1 | +0.3 respiration |
| flood | 1 − waterlogging × 0.8 × (1 − tolerance) (Voesenek and Bailey-Serres 2015) | FLD1 (sporophyte) | −0.4 water-use efficiency |
| heat | 1 above heatMax_C, then −0.15 per °C | HEA1 | −0.4 thermal (cold) tolerance |

Lineage niche centres (`pHOpt`, `pHBreadth`, `floodTol`, `heatMax_C`, `salinityTol_dSm`,
`moistPref`) are template parameters, editable in the Model tab; directions follow the organisms
each template stands for (calcicole ephedra, acidophile clubmoss, flood-tolerant water fern and
willow-like shrub, drought-adapted cycad) [A values]. Because these traits are heritable QTLs, a
lineage's niche can shift, widen (niche expansion, with the generalist cost) or narrow under
selection; plasticity comes from the stage 3 regulatory network. The census records each lineage's
realized niche (mean and SD of pH, moisture, temperature offset, light, salinity and metals where
it lives, and its mean niche traits), shown in the Genetics tab, so niche shifts can be followed
through time. Specialization trades off through the costs above (Grime 1977 for the general
principle). [A]

### 4.10 Editing and presets

The World tab tools change layers through commands: soil and terrain values (elevation, parent
material, substrate, depth, texture, pH, organic matter, N, P, K, Ca, Mg, salinity, metals,
overstory openness, grazing, trampling, mycorrhiza), water bodies (stream, pond, marsh, dry),
barriers (block establishment, seed and spore dispersal, and fire) and corridors (painted habitat),
disturbances (fire, flood, erosion, clearing), and any climate or model parameter. Edits are logged
with their tick, so an edited experiment replays exactly from its seed and command log (tested).
Parameter edits are clamped to plausible ranges.

Presets (all values editable afterwards): temperate valley (default), montane slope (20 m cells,
450 m relief, so the lapse rate matters), Mediterranean scrub (winter rain, summer drought, fire,
grazing), boreal peatland (cold, short season, acid granite and peat), serpentine and limestone
mosaic, coastal salt marsh (marine sediment, salinity), tropical wet lowland (warm, wet, deep
weathered soils), and divided landscape (a barrier with one gap, for vicariance experiments). Founders in presets are placed by
niche suitability (rejection sampling). Preset values are model choices made to create contrasting
conditions, not calibrated sites. [A/S]

## 5. Physiology, resource economy and mortality (stage 3)

Code: `src/engine/ecology/physiology.ts`, `development.ts`, `mortality.ts`. Each individual has
pools of labile carbon (`carbon_gC`), storage carbon (`storage_gC`), structural biomass and a daily
nutrient-supply factor (`nutrientStatus`), and a composition (fractions of biomass in roots or
rhizoids, in photosynthetic tissue, and in stem or support).

* **Carbon gain [A]:** photosynthetic area × `maxGain_gC_m2_d` × exp(0.12 × photosynthesis trait)
  × light response I/(I + 10) × temperature response × water response × **nutrient factor** ×
  **mineral-stress factor**. Factors multiply (Liebig-style co-limitation, not addition). Area
  follows from biomass × leaf fraction × specific area (trait `photosyntheticSurface`, `branching`).
* **Water [A]:** vascular plants respond to soil moisture between a wilting fraction and 0.5; the
  wilting fraction falls with the `waterUse` trait and with more roots. Poikilohydric stages
  (bryophyte gametophytes, fern prothalli) are active only when hydrated by a water film or wet soil
  and survive dry spells for `desiccationTolerance_d` × exp(0.3 × desiccationTolerance) days [E].
* **Mineral nutrients [A]:** each cell has a fertility (patch-based: woodland 0.8, meadow 0.65, wet
  hollow 0.85, rock outcrop 0.25) and an available pool `soilNutrients` (0..1). Growth removes
  0.0015 units per gC of new biomass per m²; the pool recovers toward fertility at
  `nutrientResupply_d` = 0.01 per day (mineralization, weathering). Supply factor:
  * **free-living vascular sporophytes (roots):** 1 − exp(−3 × soil × root fraction / 0.3 ×
    uptake efficiency);
  * **gametophytes and bryophytes (no vascular roots; rhizoids and whole-surface uptake from the
    water film and soil solution) [E: bryophytes absorb nutrients over their surface]:**
    1 − exp(−3 × (0.5 soil + 0.5 film) × rhizoid term × efficiency). Bryophytes are never given roots.
  * Dependants (attached sporophytes, endosporic gametophytes, seeds) are supplied by host, spore or
    seed reserves.
* **Mineral and salinity stress [A]:** a cell layer `mineralStress` (rock 0.45, wet hollow 0.3) cuts
  carbon gain by up to 60%, less for plants with high `mineralTolerance`.
* **Respiration [A]:** biomass × `resp_d` × exp(0.12 × respiration trait) × (1 + 0.05 × defense) ×
  Q10^((T − 15)/10), Q10 = 2; 10% while dormant.
* **Growth and allocation [A]:** 80% of positive labile carbon is invested per day (scaled by room
  below the stage ceiling). A share (20% × storage module) goes to storage at 90% efficiency; the rest
  becomes biomass at 75% conversion, split between roots/rhizoids (root module: 5 to 60% for roots,
  1 to 15% for rhizoids), photosynthetic tissue (15 to 85%) and stem.
* **Storage [A]:** filled from surplus, drawn on first in deficit; capped at half the biomass.
* **Reproductive costs [A]:** every spore, pollen grain, megaspore, gemma (`UNIT_COST_GC`) and seed
  (seed reserve × exp(0.2 × `propaguleSize` trait)) is paid from the parent's labile carbon.
* **Defense and stress response [A]:** the `defense` trait lowers the background mortality hazard
  × exp(−0.25 × defense) but raises respiration; `thermalTolerance` lowers the frost-kill threshold by
  2 °C per unit and raises the temperature optimum; `longevity` and the senescence module set
  maximum age.
* **Tissue turnover [A]:** free-living individuals lose 0.02% of structural biomass per day.
* **Trade-offs (no plant can maximize everything):** pleiotropic costs (photosynthesis ↔ respiration,
  water-use efficiency ↔ photosynthesis, desiccation tolerance ↔ photosynthesis, defense ↔
  photosynthesis and respiration), allocation fractions that sum to 1, reproductive carbon paid
  out of growth, and epistasis with diminishing returns. A test checks that a high-defense plant
  grows less than the same plant without it.
* **Mortality [A]:** daily hazard = stage background × exp(−0.25 × defense) + stress² × 0.05 +
  senescence beyond maximum age + frost kill of active tissue. Dependants die with their host.
* **Crowding [A]:** per-cell slots as in stage 2; 12,000 individuals in total.

## 6. Lineage templates (14 test organisms in 5 clades)

These are test organisms, each loosely modeled on one modern lineage. They are not a species catalog
and not an ancestral ladder. The framework is shared; the stage sequences are not. Each template
declares its own stages (phase, ploidy P or P/2, lifestyle: free-living, attached, endosporic or
seed) and its own allowed transitions, and the engine refuses any other change. Four factories
build the templates: `bryophyteTemplate`, `homosporous` and `heterosporous` (free-sporing vascular
plants), and `seedPlantTemplate` (perennial seed plants); the annual herb is written out separately.

| Clade | Template | Dominant phase | Spores | Sexual system | Male gametes | Notable lineage feature |
| --- | --- | --- | --- | --- | --- | --- |
| Bryophyte | Moss | gametophyte (n) | homosporous | dioicous (U/V) | swimming sperm, surface film | protonema; capsule ripens next spring; fragmentation |
| Bryophyte | Liverwort | gametophyte (n) | homosporous | dioicous (U/V) | swimming sperm, surface film | thallus; gemmae (clonal propagules) |
| Bryophyte | Hornwort | gametophyte (n) | homosporous | monoicous | swimming sperm, surface film | green horn sporophyte, progressive spore release |
| Lycophyte | Clubmoss | sporophyte | homosporous | bisexual gametophyte | swimming sperm, wet soil | subterranean mycoheterotrophic gametophyte |
| Lycophyte | Spikemoss | sporophyte | heterosporous | sex by spore size | swimming sperm, surface film | endosporic gametophytes, strobili |
| Fern | Fern | sporophyte | homosporous | antheridiogen (bisexual or male) | swimming sperm, surface film | free-living prothallus, sori |
| Fern | Water fern | sporophyte | heterosporous | sex by spore size | swimming sperm, surface film | sporocarps open only when flooded |
| Gymnosperm | Conifer | sporophyte | heterosporous | monoecious | siphonogamy | wind pollination |
| Gymnosperm | Cycad | sporophyte | heterosporous | dioecious (XY) | motile sperm released in the ovule | insect (beetle) pollination, fleshy seed |
| Gymnosperm | Ginkgo | sporophyte | heterosporous | dioecious (XY) | motile sperm released in the ovule | wind pollination, fleshy seed coat |
| Gymnosperm | Ephedra | sporophyte | heterosporous | dioecious (XY) | siphonogamy | second fertilization gives an extra zygote |
| Angiosperm | Annual herb | sporophyte | heterosporous | hermaphrodite, self-compatible | siphonogamy | double fertilization; annual, mixed mating |
| Angiosperm | Perennial herb | sporophyte | heterosporous | hermaphrodite, gametophytic SI | siphonogamy | iteroparous; bird-dispersed berries |
| Angiosperm | Wind shrub | sporophyte | heterosporous | dioecious (XY) | siphonogamy | wind pollination; short-lived plumed seeds |

### 6.1 Bryophytes [E core: Shaw et al. 2011; Božović et al. 2024]

Shared: the haploid gametophyte is the dominant, free-living, photosynthetic and poikilohydric phase
(active only while hydrated). Antheridia and archegonia form by mitosis in a seasonal window;
flagellated sperm swim through a surface water film (film index ≥ `filmThreshold` 0.5 for at least
`filmMinHours` 2 h; same cell only). The zygote grows into a sporophyte (P) that stays attached to the
maternal gametophyte and draws carbon from it (host transfer up to 25% of host reserves per day);
if the gametophyte dies, the attached sporophyte dies. Spores form by meiosis in the
capsule/sporangium and disperse on the wind; a spore germinates into a juvenile gametophyte.
Dioicous lineages carry a U/V region that segregates 1:1 at meiosis. Monoicous gametophytes can self
(intragametophytic selfing), which gives a sporophyte homozygous at every locus.

* **Moss** (dioicous acrocarpous moss): spore → protonema → gametophore → sporophyte; capsule matures
  after ≥ 120 d and only in spring, releases spores (10 m mean) and dies; fragmentation ramets;
  at most 2 shoots per cell of each moss [A].
* **Liverwort** (dioicous thalloid liverwort, Marchantia-like): spore → sporeling → thallus.
  Gemmae: thalli release clonal gemma cohorts (0.4 m kernel, splash) that establish as new thalli
  with the parent's genome and genet id, by mitosis [E: gemma cups of Marchantia]. The sporophyte is
  short-lived: capsule after 50 d, releases spores 3 d later.
* **Hornwort** (monoicous): the embryo becomes a green horn sporophyte with stomata and a basal
  meristem that photosynthesizes partly for itself but stays attached; it releases a small spore
  cohort every 7 d until 150 d [E: progressive release from a basal meristem; Villarreal and Renner
  2013 report that about 40% of hornwort species are dioicous, so monoicy is the majority].
* Not modeled [A]: rhizoids and water conduction, sporophyte seta elongation timing, sex-ratio bias,
  dwarf males, sperm-dispersing microarthropods, bryophyte spores are not pollen and water-film
  sperm transfer is not hydrophily.

### 6.2 Lycophytes [PPG I 2016]

* **Clubmoss** (homosporous Lycopodiaceae): sporophyte with strobili releases spores in summer.
  A spore germinates only on soil with mycorrhizal inoculum ≥ `mycorrhizaThreshold` 0.5 and soil
  moisture ≥ 0.3; otherwise the bank waits (counter `germinationBlockedNoFungus`). The gametophyte
  is subterranean, non-photosynthetic and **mycoheterotrophic**: its carbon gain per day =
  biomass × 0.03 × local inoculum × temperature response [A]. It matures after 300 active days [S:
  years in nature], is bisexual, and its sperm swim through wet soil (soil moisture fraction ≥
  `soilWaterFertilization` 0.6) rather than a surface film. The gametophyte persists after its
  sporophyte becomes independent.
* **Spikemoss** (heterosporous Selaginella-like): microspores (≈1.5 m) and megaspores (≈0.5 m) by
  meiosis in strobili → endosporic male and female gametophytes living on spore reserves → water-film
  fertilization → young sporophyte attached to the megagametophyte → independent sporophyte.
* Not modeled: Isoetes, ligules, Huperzia gemmae, fungal partner identity.

### 6.3 Ferns

* **Fern** (homosporous leptosporangiate): sporangia in sori release spores (15 m mean) → free-living
  green prothallus → antheridiogen rule (a prothallus maturing beside a mature bisexual prothallus
  becomes male; Atallah and Banks 2015) → water-film fertilization including intragametophytic
  selfing → young sporophyte attached to the prothallus, which dies when it becomes independent.
* **Water fern** (heterosporous Marsileaceae-like): spores are held in hard sporocarps that sit in
  the bank (10% viability loss per year) and open only in flooded cells (soil moisture ≥ 0.95 or
  film ≥ 0.6; parameters `floodMoisture`, `floodFilm`). Endosporic male and female gametophytes,
  water-film fertilization. The sporophyte wilts below 60% soil moisture, restricting it to wet
  ground. Salvinia and Azolla (floating) are not modeled.

### 6.4 Gymnosperms [E: OpenStax Biology 2e 26.2; Norstog and Nicholls 1997]

Shared (all four): heterosporous; microspores become pollen (reduced male gametophytes, P/2);
in each ovule one megaspore forms a retained female gametophyte (P/2); the seed is naked and its
food is the haploid female gametophyte. A tree initiates ovules once a year (number ∝ biomass);
unpollinated ovules abort after the receptive window. They differ as follows:

* **Conifer**: monoecious; wind pollen cohorts (20 m mean); pollen tube carries non-motile sperm
  (siphonogamy); fertilization 30 d after pollination [S: Cupressaceae-like; about a year in Pinus].
* **Cycad**: dioecious (XY [A]); **insect pollination** through the pollinator field (beetles and
  thrips in nature; Terry et al. 2007); the haustorial pollen tube grows for months and then
  releases motile multiflagellate sperm into fluid the ovule supplies, so fertilization needs no
  external water (counter `motileSpermInOvule`); 120 d to fertilization; fleshy seed, animal
  dispersal; frost-sensitive (adults killed below −14 °C [S]).
* **Ginkgo**: dioecious, wind-pollinated, motile sperm inside the ovule (Hirase 1896), ≈120 d
  between pollination and fertilization; fleshy seed coat; seeds drop near the tree.
* **Ephedra** (gnetophyte): dioecious, wind-pollinated (insect visits also recorded; Bolinder et al.
  2016), siphonogamy. The second sperm fuses with the ventral canal nucleus with probability 0.9,
  giving a supernumerary diploid zygote that aborts (Friedman 1990): recorded as
  `extraEmbryos` on the ovule and seed; no endosperm forms.
* Not modeled: pollination drops, the year-long Pinus cycle, Gnetum and Welwitschia, cone anatomy,
  polyembryony beyond the Ephedra count.

### 6.5 Angiosperms

Shared [E]: flowers with stamens (microsporangia) and carpels enclosing ovules; reduced male
gametophyte (pollen) and embryo sac; pollen tube; **double fertilization**: zygote (P) and endosperm
(3P/2: 3x in a diploid, 6x in a tetraploid); fruit; seed dormancy broken by winter chilling (except
the wind shrub); germination.

* **Annual herb**: self-compatible, insect-pollinated, autonomous selfing of leftover ovules (0.35),
  long-day flowering, semelparous.
* **Perennial herb**: hermaphrodite, insect-pollinated, iteroparous (flowers each summer from age 2),
  bird-dispersed berries (15 m). **Gametophytic self-incompatibility**: a pollen grain is rejected
  when its haploid S allele matches either S allele of the pistil, so selfing and crosses between
  plants sharing an S allele fail (Takayama and Isogai 2005). Heteroallelic diploid pollen of a
  polyploid is accepted (competitive interaction; Mable 2004). A rejected grain leaves the ovule open.
* **Wind shrub**: dioecious (XY; dioecy occurs in about 6% of angiosperm species, Renner 2014),
  catkin flowers, wind pollen cohorts; plumed seeds released about day 75, short-lived (60 d) and
  germinating at once on wet ground (no seed bank) [E for Salix/Populus seeds].
* Not modeled: sporophytic SI, heterostyly, pollinator guilds, nectar, fruit types other than as a
  dispersal kernel, apomixis.

## 7. Reproduction rules that keep groups distinct

* Pollination exists only in seed plants. The water-film fertilization routine throws if called for
  a seed plant, and the seed-plant routines throw for free-sporing plants (tested).
* Spore dispersal is not pollination: spores establish gametophytes; pollen only fertilizes ovules.
* A water film carrying flagellated sperm is not hydrophily. Motile sperm in cycads and Ginkgo swim
  only inside the ovule; they do not use the water film.
* Selfing (bryophyte, clubmoss and fern intragametophytic selfing; conifer and herb self-pollination)
  is sexual, recorded as `originEvent: 'selfing'`, and distinct from clonal ramets and gemmae
  (`originEvent: 'clonal'`).
* Dioecious seed plants: XX plants are female, XY male; pollen carries X or Y, so offspring are
  about 1:1. A population of one sex sets no seed (tested).

## 8. Propagule dispersal and banks [A]

Released cohorts split into up to 24 packets; each travels an exponential distance with the
lineage's kernel mean (5% of packets use 20× the mean, a fat tail), in a random direction or centred
on the wind direction for wind-dispersed propagules; packets leaving the world are lost. Spore banks
lose `bankDecay_yr` of viability per year (default 0.5; water-fern sporocarps 0.1); pollen is viable
for 10 days; seeds have a background hazard while dormant. At most 2 cohorts are kept per cell for
each lineage and propagule kind (the largest), so abundant moss spores cannot crowd out scarce
megaspores. Wind pollination by dioecious lineages averages the pollen cloud over a 9 × 9-cell
neighbourhood (`pollenCloudRadius_cells` 4); the conifer uses its own cell only.

## 9. Population genetics (stage 3)

Code: `src/engine/speciation/popgen.ts`; computed at every census (every `censusInterval` = 30 d)
for each lineage from living non-seed individuals, using the 8 neutral markers.

| Statistic | Definition | Notes |
| --- | --- | --- |
| Allele frequencies, allelic richness | Per marker, over gene copies (each chromosome set is one copy) | Marker `M1a` table stored for display |
| He | Unbiased expected heterozygosity n/(n − 1)(1 − Σp²), averaged over markers (Nei 1973) | Gametophytes and sporophytes both contribute gene copies |
| Ho | Share of heterozygous markers among individuals with ≥ 2 sets | Haploid gametophytes are never scored as heterozygous |
| F_IS | 1 − Ho / He(sporophyte copies) (Wright 1951) | Selfing raises it; in bryophytes intragametophytic selfing makes F = 1 |
| F_ST, Nm | (H_T − H_S)/H_T among the 4 map quadrants with ≥ 5 individuals; Nm = (1/F_ST − 1)/4 | Nm assumes Wright's island model at equilibrium [A] |
| Ne (harmonic) | Harmonic mean of the number of breeders over recent censuses | Captures bottlenecks |
| Ne (variance) | Crow and Denniston (1988): (N k̄ − 1)/(k̄ − 1 + V_k/k̄) from offspring counts of breeders since the last census | n/a when too few offspring |
| Selfing share | Share of sexually produced individuals born since the last census whose origin event is selfing: intragametophytic selfing (egg and sperm from one gametophyte) or self-pollination in seed plants. Sporophytic selfing between sibling gametophytes is not counted [A] | |

Drift, bottlenecks, founder effects and gene flow are not imposed: they **emerge** from individual
reproduction, dispersal and death. Tests demonstrate Wright–Fisher drift in small populations,
founder effects (2 founders carry fewer alleles than 40), F_IS ≈ 1 for fully homozygous sporophytes,
and high F_ST for demes fixed for different alleles.

## 10. Life histories, populations, communities and ecosystem cycles (stage 5)

Code: `src/engine/ecology/` (`lifeHistory.ts`, `demography.ts`, `interactions.ts`, `animals.ts`,
`ledger.ts`, `sandbox.ts`), `lifecycles/angiosperms.ts`, `lifecycles/seedPlant.ts`,
`environment/geology.ts`, `environment/hydrology.ts`.

### 10.1 Life histories are measured, and some are heritable

| Process | Modelled | Simplified / assumed | Parameters |
| --- | --- | --- | --- |
| Strategy measurement | Every individual records the calendar years in which it reproduced sexually, its first reproduction, its establishment (germination) day and its clonal offspring. When a free-living individual of the template's dominant phase dies, the lineage's `lifeHistory` record is updated: semelparous (one breeding year) or iteroparous; annual (established and bred in one calendar year, lived ≤ 365 d); biennial (bred once, in the year after establishment); clonal share of births. Labels such as "mostly annual, semelparous" are read from these shares, so they can change over time [A]. | Strategies are categories over a continuum; a lineage gets a label only after 5 reproducers have died. | — |
| Biennial switch (annual herb) | [E] Winter-annual and biennial habits in Brassicaceae depend on a vernalization requirement set by FRIGIDA/FLC (Michaels & Amasino 1999). [A] At germination a seedling defers flowering with probability logistic(2 × (vernalization − 1.5)) (≈ 5% for founders). Deferred plants harden into a frost-tolerant rosette (frost kill −20 °C, respiration 0.002 d⁻¹) from day 240, count cold days (< 5 °C), regrow in spring and flower only after 40 cold days. | One QTL (`VRN1`, chromosome 4) carries the trait; no FLC epigenetics or autonomous pathway. | `vernalizationDays` 40 (range 0–90), `rosetteDay` 240, `rosetteBreakDay` 60 |
| Perennation switch (annual herb) | [E] PEP1, an FLC orthologue, keeps some meristems vegetative so *Arabis alpina* is perennial (Wang et al. 2009). [A] After seed release before day 270 a plant returns to vegetative growth with probability logistic(2 × (perennation − 1.5)) and must pass another winter before flowering again; otherwise it dies. | `PEP1` QTL also lowers reproductive effort (−0.3), a cost of perenniality. | — |
| Runners (perennial herb) | [E] Many perennial herbs spread by stolons that root at nodes (Harper 1977). [A] From day 150 to 270, an adult above 6 gC roots a juvenile ramet (same genet, mitotic copy) in a free neighbouring soil cell with daily chance 0.01 × 2 × clonal module, costing 1.5 gC. Other templates already had rhizomes (lycophytes, ferns), gemmae and fragmentation (bryophytes). | No clonal integration (ramets are independent at once). | `runnerRate_d` 0.01 (0–0.05), `runnerMinBiomass_gC` 6, `runnerCost_gC` 1.5 |

### 10.2 Propagule banks, demography and metapopulations

* Banks [A] (unchanged mechanisms, now measured): seeds are individuals with a dormancy-breaking
  chill requirement and a dormant background hazard; spore and gemma banks are cohorts that lose
  `bankDecay_yr` per year; pollen expires after 10 days.
* Census demography per lineage (every 30 d): free-living N, births, recruits (germinations and
  free-living clonal or spore births), deaths, plants breeding for the first time that year, seed
  bank size and mean age, spore bank units, occupied habitat patches (free-living plants or seeds;
  patches held only by seeds shown separately), genets vs ramets, and λ = N / N at the previous
  census. Recruitment limitation, density dependence (slot caps per cell, light and nutrient
  competition, pathogens, seed predation) and demographic stochasticity (every birth, death and
  establishment is a random draw) are therefore visible, not imposed.
* Metapopulation [E concept: Levins 1969; Hanski 1998]: patch occupancy is compared between censuses;
  new patches are logged as colonizations, lost patches as local extinctions. Recolonization
  happens only by dispersal or banks.
* Event detection [A, display heuristics]: recruitment pulse ≥ 20 recruits and ≥ 2 × the largest
  value of the previous 12 censuses; bloom (mass flowering, coning or sporulation) ≥ 25 plants and
  ≥ 1.5 × that maximum; crash: free-living N halves from ≥ 40 in one census interval.
* Population size is not evolutionary success: the Ecology tab shows N beside persistence, patch
  spread, genets, He and Ne.

### 10.3 Interaction modules (`params.interactions`, strength 0 = off; defaults 0.5)

| Module | Mechanism | Form [A] | Sources |
| --- | --- | --- | --- |
| Facilitation | Nurse plants reduce drought stress below them, more so under stress (stress-gradient hypothesis) | Plants < 0.5 m: waterF += s × 0.6 × (1 − e^−(LAI above + side shade)) × (1 − waterF). Shading is the cost, already in the light model. | Bertness & Callaway 1994; Brooker et al. 2008 |
| Soil pathogens | Conspecific negative density dependence (Janzen–Connell) | Extra daily hazard of free-living sporophytes < 0.5 m: s × 0.003 × A/(A + 20) × e^−0.25·defense × (0.5 + soil moisture), A = gC of same-template plants ≥ 0.5 m in the 3 × 3 neighbourhood | Janzen 1970; Connell 1971; Comita et al. 2014; Bagchi et al. 2014 |
| Seed and spore predation | Granivores and microbes concentrate on seed patches | Seeds in the bank die at daily p = s × 0.0015 × D/(D + 10), D = seeds in 3 × 3; spore and gemma banks lose an extra s × 0.0005 d⁻¹ | Crawley 2000; Hulme 1998 |
| Mycorrhizal feedback | Most vascular plants are mycorrhizal; the fungus improves N and P uptake for 4–20% of fixed carbon; inoculum depends on hosts (plant–soil feedback) | Rooted free-living sporophytes: nutrient factor × (1 + s × 0.8 × inoculum × (1 − soil nutrients)); carbon cost s × 0.15 × inoculum of GPP. Inoculum grows under hosts (roots or overstory) by s × 0.004 × cover × (1 − m) per day and decays without them by s × 0.0004 × (1 − cover) × (m − floor). | Smith & Read 2008; Brundrett & Tedersoo 2018; Bever et al. 1997 |
| Decomposers | Decomposition and mineralization are microbial services | Multiplier on litter decomposition and SOM mineralization (default 1, range 0–5) | Chapin et al. 2011 |

Bryophytes are not treated as mycorrhizal, although many liverworts and hornworts host fungal
symbionts (Field & Pressel 2018) [A].

### 10.4 Animal agents (off by default; `params.animals` = starting numbers)

Each agent has energy (kJ), a daily cost, movement, feeding, breeding in a season when above an
energy threshold, and death from starvation, age (active days) or a background hazard.
Populations are open: below a tenth of the starting number, an immigrant arrives at the map edge
with daily chance 1/30. Animals do not evolve [A].

| Species | Feeding and effect | Energy (kJ) | Notes |
| --- | --- | --- | --- |
| Solitary bee | Active on warm (≥ 10 °C), dry growing-season days while flowers are open anywhere; moves to the best of 10 sampled cells within 8 for open animal-pollinated flowers; up to 20 visits a day at 0.06 kJ each. Its visits set the pollinator field (visits per flower / 3), so seed set depends on flowers attracting and feeding bees | max 12, cost 0.3 d⁻¹, 60 active days | Diapause costs nothing [A] |
| Vole-sized grazer | Eats up to 6 gC d⁻¹ of free-living sporophytes < 2 m nearby, preferring palatable plants (e^−0.5·defense), ≤ 40% of a plant per day; plants below 0.02 gC die; half the eaten N returns as dung | 44 kJ gC⁻¹ × 0.5 assimilation; cost 80 d⁻¹ (field metabolic rate of a 30–40 g rodent, Nagy 1987) | Bryophytes not eaten |
| Migratory frugivorous bird | Present days 90–300; background diet covers 95% of 60 kJ d⁻¹; eats up to 15 settled seeds < 90 d old of fleshy-fruited templates (perennial herb, ginkgo, cycad) at 3 kJ each; 25% destroyed, the rest dropped the next day up to 8 cells away, preferring perches (overstory, tall plants) | max 400 | Directed dispersal (Wenny 2001); gut passage does not lower viability (Traveset 1998) [A] |

### 10.5 Ecosystem budgets (carbon, water, nitrogen, phosphorus)

[E] principles: plants acquire energy only from light; fixed carbon returns to the air through
plant, decomposer and animal respiration and fire, and its energy is dissipated, never recycled.
Water and mineral nutrients cycle. [A] implementation:

* Carbon: GPP, maintenance respiration (including mycorrhizal carbon and overflow respiration when
  labile pools exceed their ceilings), construction cost (25% of invested carbon), tissue turnover
  and death to litter (all labile and stored carbon goes with the tissue), litter decomposition
  (k = 0.4 yr⁻¹ at 10 °C, moist; Olson 1963 range 0.2–1) of which 30% becomes soil organic matter,
  SOM loss 2% yr⁻¹ at 10 °C, overstory litterfall (1 − canopy openness) × 300 gC m⁻² yr⁻¹
  (temperate forests 200–400), fire, herbivory, spore and ovule costs.
* Nitrogen and phosphorus: soil N and P indices are pools (index 1 = 10 g available N m⁻² and 2 g
  labile P m⁻²). Growth takes N at tissue C:N 40 and P at C:P 400 from the cell; demand beyond the
  pool is recorded as unmet. Litter N and P are immobilized when litter becomes SOM (C:N 12, C:P
  100; Cleveland & Liptzin 2007) and released when SOM decays. Inputs: N deposition (default 1 g N
  m⁻² yr⁻¹; 0.1–2 typical of temperate regions), P weathering, dung, ash P. Losses: nitrate leaching
  (share of available N rising with percolation, up to 50% per step), losses above the pool ceiling
  (leaching, denitrification, P fixation), fire volatilization of 10% of available N, erosion.
* Water: rain, interception, evapotranspiration, runoff off the map, deep drainage, groundwater
  seepage and storage change, from the routed daily hydrology.
* Time: decomposition, mineralization and nitrate leaching run at real rates; `soilTimeAcceleration`
  (default 10) now speeds only pedogenic processes (weathering, soil formation, base-cation
  leaching, pH, salts, erosion).
* Closure: each year's residual (change in pools − net inputs) is shown. In tests it stays within
  5% of throughput (C, N, P) and 2% of rain (water). Residual sources: founders and spores
  establishing with carbon that has no source flux, and rounding.

### 10.6 Sandbox and experiments

* Introductions: count, optional new named lineage, optional genome edits. A trait shift d moves
  allele values at every QTL expressed in the founder's phase by d × e / Σe² (e = effect on the
  trait), so pleiotropic traits move too [A].
* Protected baseline: seed, scenario, parameters and lineage parameters at creation are stored in
  `state.baseline`, never changed by commands. "Compare with the baseline" rebuilds that world in a
  second worker, runs it to the current day and compares organisms, patches, He, plant and soil
  carbon and event counts; "Restart from baseline" rebuilds it in place.
* Founders: the number of founders per organism for a rebuilt world.

## Sources

Carried from the design spec bibliography; † were opened when the spec was written. Numbers in this
stage are not calibrated against these sources; they inform structure and direction only.

* † PPG I (2016). A community-derived classification for extant lycophytes and ferns. *Journal of Systematics and Evolution* 54: 563–603.
* † Božović, Li, Sabovljević, Sabovljević and Varotto (2024). Sex determination in bryophytes: current state of the art. *Journal of Experimental Botany* 75(22): 6939–6956.
* † Breygina, Klimenko and Schekaleva (2021). Pollen germination and pollen tube growth in gymnosperms. *Plants* 10(7): 1301.
* † Pinson et al. (2017). The separation of generations: biology and biogeography of long-lived sporophyteless fern gametophytes. *International Journal of Plant Sciences* 178(1).
* † Grimm et al. (2020). The ODD protocol for describing agent-based and other simulation models: a second update. *JASSS* 23(2): 7.
* Atallah and Banks (2015). Reproduction and the pheromonal regulation of sex type in fern gametophytes. *Frontiers in Plant Science* 6: 100.
* Shaw, Szövényi and Shaw (2011). Bryophyte diversity and evolution. *American Journal of Botany* 98(3).
* Friedman (1990). Double fertilization in *Ephedra*, a nonflowering seed plant: its bearing on the origin of angiosperms. *Science* 247: 951–954.
* Terry, Walter, Moore, Roemer and Hull (2007). Odor-mediated push-pull pollination in cycads. *Science* 318: 70.
* Norstog and Nicholls (1997). *The Biology of the Cycads*. Cornell University Press.
* Hirase (1896). On the spermatozoid of *Ginkgo biloba* (in Japanese). *Botanical Magazine Tokyo* 10. Ikeno (1896) reported cycad spermatozoids the same year.
* Villarreal and Renner (2013). Correlates of monoicy and dioicy in hornworts, the apparent sister group to vascular plants. *BMC Evolutionary Biology* 13: 239.
* Bolinder, Humphreys, Ehrlén, Alexandersson, Ickert-Bond and Rydin (2016). From near extinction to diversification by means of a shift in pollination mechanism in the gymnosperm relict *Ephedra*. *Botanical Journal of the Linnean Society*.
* Takayama and Isogai (2005). Self-incompatibility in plants. *Annual Review of Plant Biology* 56: 467–489.
* Mable (2004). Polyploidy and self-compatibility: is there an association? *New Phytologist* 162: 803–811.
* Renner (2014). The relative and absolute frequencies of angiosperm sexual systems: dioecy, monoecy, gynodioecy, and an updated online database. *American Journal of Botany* 101(10): 1588–1596.
* Richardson (1981). Stochastic simulation of daily precipitation, temperature, and solar radiation. *Water Resources Research* 17(1).
* Cooper (1969). The absorption of radiation in solar stills. *Solar Energy* 12: 333–346 (solar declination formula).
* OpenStax, *Biology 2e*, 26.2 Gymnosperms.
* Haldane (1919). The combination of linkage values and the calculation of distances between the loci of linked factors. *Journal of Genetics* 8: 299–309.
* Falconer and Mackay (1996). *Introduction to Quantitative Genetics*, 4th ed. Longman.
* Lynch and Walsh (1998). *Genetics and Analysis of Quantitative Traits*. Sinauer.
* Hartl and Clark (2007). *Principles of Population Genetics*, 4th ed. Sinauer.
* Nei (1973). Analysis of gene diversity in subdivided populations. *PNAS* 70: 3321–3323.
* Wright (1951). The genetical structure of populations. *Annals of Eugenics* 15: 323–354.
* Crow and Denniston (1988). Inbreeding and variance effective population numbers. *Evolution* 42: 482–495.
* Klekowski (1969). Reproductive biology of the Pteridophyta. III. A study of the Blechnaceae. *Botanical Journal of the Linnean Society* 62: 361–377 (intragametophytic selfing).
* Haufler, Pryer, Schuettpelz, Sessa, Farrar, Moran, Schneller, Watkins and Windham (2016). Sex and the single gametophyte: revising the homosporous vascular plant life cycle in light of contemporary research. *BioScience* 66: 928–937.
* Proctor, Oliver, Wood, Alpert, Stark, Cleavitt and Mishler (2007). Desiccation-tolerance in bryophytes: a review. *The Bryologist* 110: 595–621.
* Taiz, Zeiger, Møller and Murphy (2015). *Plant Physiology and Development*, 6th ed. Sinauer (resource allocation, ABA and photoperiod signalling, phytochrome shade responses).
* Wang (2014). Regulation of flowering time by the miR156-mediated age pathway. *Journal of Experimental Botany* 65: 4723–4730.
* Bloom, Chapin and Mooney (1985). Resource limitation in plants: an economic analogy. *Annual Review of Ecology and Systematics* 16: 363–392.

Added in stage 4 (environment and niches). These were not opened in this stage; they are standard
references for the methods and directions used, and numbers are not calibrated against them.

* Beven and Kirkby (1979). A physically based, variable contributing area model of basin hydrology. *Hydrological Sciences Bulletin* 24(1): 43–69 (topographic wetness index).
* O'Callaghan and Mark (1984). The extraction of drainage networks from digital elevation data. *Computer Vision, Graphics, and Image Processing* 28: 323–344 (D8 flow routing).
* Barry (2008). *Mountain Weather and Climate*, 3rd ed. Cambridge University Press (lapse rates, slope and aspect effects on radiation).
* Jenny (1941). *Factors of Soil Formation*. McGraw-Hill.
* Brady and Weil (2017). *The Nature and Properties of Soils*, 15th ed. Pearson (texture, water holding, pH and nutrient availability, weathering and leaching).
* Saxton and Rawls (2006). Soil water characteristic estimates by texture and organic matter for hydrologic solutions. *Soil Science Society of America Journal* 70: 1569–1578.
* Chapin, Matson and Vitousek (2011). *Principles of Terrestrial Ecosystem Ecology*, 2nd ed. Springer (decomposition, mineralization).
* Brady, Kruckeberg and Bradshaw (2005). Evolutionary ecology of plant adaptation to serpentine soils. *Annual Review of Ecology, Evolution, and Systematics* 36: 243–266.
* Kochian, Piñeros, Liu and Magalhaes (2015). Plant adaptation to acid soils: the molecular basis for crop aluminum resistance. *Annual Review of Plant Biology* 66: 571–598.
* Munns and Tester (2008). Mechanisms of salinity tolerance. *Annual Review of Plant Biology* 59: 651–681.
* Voesenek and Bailey-Serres (2015). Flood adaptive traits and processes: an overview. *New Phytologist* 206: 57–73.
* Monsi and Saeki (1953). Über den Lichtfaktor in den Pflanzengesellschaften und seine Bedeutung für die Stoffproduktion. *Japanese Journal of Botany* 14: 22–52 (canopy light extinction).
* Valladares and Niinemets (2008). Shade tolerance, a key plant feature of complex nature and consequences. *Annual Review of Ecology, Evolution, and Systematics* 39: 237–257.
* Pickett and White (eds) (1985). *The Ecology of Natural Disturbance and Patch Dynamics*. Academic Press.
* Bond and Keeley (2005). Fire as a global 'herbivore': the ecology and evolution of flammable ecosystems. *Trends in Ecology and Evolution* 20: 387–394.
* Coley, Bryant and Chapin (1985). Resource availability and plant antiherbivore defense. *Science* 230: 895–899.
* Grime (1977). Evidence for the existence of three primary strategies in plants and its relevance to ecological and evolutionary theory. *American Naturalist* 111: 1169–1194.

Added in stage 5 (life histories, ecology, ecosystem cycles). Not opened in this stage; standard
references for the mechanisms and directions used. Numbers are model choices within the ranges
these works describe, not calibrations.

* Michaels and Amasino (1999). *FLOWERING LOCUS C* encodes a novel MADS domain protein that acts as a repressor of flowering. *Plant Cell* 11: 949–956.
* Wang, Farrona, Vincent, Joecker, Schoof, Turck, Alonso-Blanco, Coupland and Albani (2009). PEP1 regulates perennial flowering in *Arabis alpina*. *Nature* 459: 423–427.
* Harper (1977). *Population Biology of Plants*. Academic Press.
* Levins (1969). Some demographic and genetic consequences of environmental heterogeneity for biological control. *Bulletin of the ESA* 15: 237–240.
* Hanski (1998). Metapopulation dynamics. *Nature* 396: 41–49.
* Bertness and Callaway (1994). Positive interactions in communities. *Trends in Ecology and Evolution* 9: 191–193.
* Brooker et al. (2008). Facilitation in plant communities: the past, the present, and the future. *Journal of Ecology* 96: 18–34.
* Janzen (1970). Herbivores and the number of tree species in tropical forests. *American Naturalist* 104: 501–528.
* Connell (1971). On the role of natural enemies in preventing competitive exclusion in some marine animals and in rain forest trees. In *Dynamics of Populations*, PUDOC.
* Comita, Queenborough, Murphy, Eck, Xu, Krishnadas, Beckman and Zhu (2014). Testing predictions of the Janzen–Connell hypothesis: a meta-analysis. *Journal of Ecology* 102: 845–856.
* Bagchi et al. (2014). Pathogens and insect herbivores drive rainforest plant diversity and composition. *Nature* 506: 85–88.
* Crawley (2000). Seed predators and plant population dynamics. In Fenner (ed.) *Seeds: The Ecology of Regeneration in Plant Communities*, 2nd ed. CABI.
* Hulme (1998). Post-dispersal seed predation: consequences for plant demography and evolution. *Perspectives in Plant Ecology, Evolution and Systematics* 1: 32–46.
* Smith and Read (2008). *Mycorrhizal Symbiosis*, 3rd ed. Academic Press.
* Brundrett and Tedersoo (2018). Evolutionary history of mycorrhizal symbioses and global host plant diversity. *New Phytologist* 220: 1108–1115.
* Bever, Westover and Antonovics (1997). Incorporating the soil community into plant population dynamics: the utility of the feedback approach. *Journal of Ecology* 85: 561–573.
* Field and Pressel (2018). Unity in diversity: structural and functional insights into the ancient partnerships between plants and fungi. *New Phytologist* 220: 996–1011.
* Nagy (1987). Field metabolic rate and food requirement scaling in mammals and birds. *Ecological Monographs* 57: 111–128.
* Wenny (2001). Advantages of seed dispersal: a re-evaluation of directed dispersal. *Evolutionary Ecology Research* 3: 51–74.
* Traveset (1998). Effect of seed passage through vertebrate frugivores' guts on germination: a review. *Perspectives in Plant Ecology, Evolution and Systematics* 1: 151–190.
* Olson (1963). Energy storage and the balance of producers and decomposers in ecological systems. *Ecology* 44: 322–331.
* Cleveland and Liptzin (2007). C:N:P stoichiometry in soil: is there a "Redfield ratio" for the microbial biomass? *Biogeochemistry* 85: 235–252.
