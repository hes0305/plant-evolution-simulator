# Biological model guide (stage 3: genetics, development and resource economy, simulator 0.3.0)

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

## 4. World and environment

| Process | Modeled | Simplified / assumed | Parameters (default, range) | Tag |
| --- | --- | --- | --- | --- |
| Grid | Square cells (`cellSize_m` 1 m; 0.1 to 100) with index `y × width + x` and label `Cxx-yy`; default 48 × 32 cells | One weather draw per day for the whole world | `width`, `height` | [A] |
| Patches | Voronoi mosaic of meadow, woodland, rock outcrop, wet hollow (14 patches by default; at least one of each); 4% boulders on other patches | Patch edges are sharp | `patchCount` 14 | [A] |
| Gradients | Moisture (wetness index) rises from dry upland (north) to valley (south); canopy openness rises from shaded west to open east; elevation falls 40 m north to south | Static | — | [A] |
| Substrate | Soil or rock. Rock holds 6 mm of water; vascular founders and seeds need soil; bryophytes grow on both | Soil fertility, available nutrients and mineral stress layers (section 5); no pH or separate N and P | — | [A] |
| Weather | Two-state wet/dry Markov chain, gamma rainfall amounts (Richardson 1981); temperature = seasonal sinusoid + AR(1) anomaly, 1.5 °C cooler on wet days; humidity; dew on clear humid days | No lapse rate yet; no frost hardening | `wetAfterWet` 0.62, `wetAfterDry` 0.32, `rainShape` 0.8, `rainScale_mm` 6, `meanTemp_C` 10, `tempAmplitude_C` 10, `tempLag_d` 28 | [E] method, [A] values |
| Day length | Astronomical day length from latitude and declination (Cooper 1969); default latitude 45° N | — | `latitude_deg` | [E] |
| Light | PAR above canopy scales with day length and season, × 0.45 on wet days; cell canopy openness; Beer–Lambert attenuation by leaf area of taller plants in the same cell | Plants shade only their own cell | `canopyExtinctionK` 0.5 (0.3 to 0.9) | [E] physics, [A] strata |
| Soil water | One bucket per cell: infiltration × (0.7 + 0.6 × wetness), evapotranspiration ∝ fill, groundwater seepage into wet cells | No lateral routing, no plant uptake from the bucket | `seepage_mm_d` 4 | [A] |
| Surface water film | Index 0 to 1 and duration in hours, from rain (rain/3 mm), dew (0.55), and saturated soil (≥ 0.6); scaled by wetness. **Separate from soil moisture.** | No film thickness | `filmThreshold` 0.5, `filmMinHours` 2 h | [A] |
| Pollinator field | Activity 0 to 1: warm (above 8 °C), dry, open cells are visited more | Insects are a field, not agents | — | [A] |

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
