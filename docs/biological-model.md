# Biological model guide (stage 1)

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
* Gametophytes carry P/2 chromosome sets and sporophytes P (P = 2 in all starter lineages).
  Exactly four actions change ploidy or genetic identity: **meiosis** (P → P/2: spores, micro- and
  megaspores, pollen, the megaspore that forms an ovule's female gametophyte), **mitotic
  gametogenesis** (P/2 → P/2 gametes), **syngamy** (P/2 + P/2 → P) and **clonal propagation** (no
  change). The engine refuses any individual whose genome ploidy does not match its stage.
* **Simplified [A]:** spores and pollen are cohorts (packets) with genotypes drawn only when a unit
  establishes or fertilizes. Seed-plant female gametophytes live in ovule records on the parent
  sporophyte, never as free agents (they are never free-living [E]).
* **Not yet modeled:** polyploidy, unreduced gametes, apomixis and apogamy (Prompts 3, 4, 8).

## 3. Genetics (minimal in this stage)

* **Modeled:** 9 loci per chromosome set: 4 quantitative trait loci (`vigour`, `droughtTolerance`,
  `reproEffort`, `phenologyShift`), 1 U/V sex-determining region, 4 neutral markers. Meiosis
  draws, for each locus independently, P/2 of the P parental alleles (segregation and independent
  assortment [E]). Mutation: per locus per meiosis, `mutationRatePerLocus` = 1e-3 (range 0 to 1e-2),
  Gaussian effect SD 0.05 trait units [S: accelerated for playability]. Mitotic mutation in clonal
  ramets is 1/100 of that, and 1e-5 in gametes.
* **Expression [A]:** additive mean of allele values across sets. Trait effects: carbon gain ×
  (1 + 0.2 × vigour); wilting point − 0.05 × droughtTolerance; propagule output × (1 + 0.25 ×
  reproEffort); reproductive timing shifted by 5 × phenologyShift days.
* **Simplified:** all loci unlinked, no dominance, no epistasis, no pleiotropy, no regulatory network.
  These are Prompt 4. Haploid gametophytes therefore already express every allele they carry, which
  matches the haploid exposure described in the spec [E].

## 4. World and environment

| Process | Modeled | Simplified / assumed | Parameters (default, range) | Tag |
| --- | --- | --- | --- | --- |
| Grid | Square cells (`cellSize_m` 1 m; 0.1 to 100) with index `y × width + x` and label `Cxx-yy`; default 48 × 32 cells | One weather draw per day for the whole world | `width`, `height` | [A] |
| Patches | Voronoi mosaic of meadow, woodland, rock outcrop, wet hollow (14 patches by default; at least one of each); 4% boulders on other patches | Patch edges are sharp | `patchCount` 14 | [A] |
| Gradients | Moisture (wetness index) rises from dry upland (north) to valley (south); canopy openness rises from shaded west to open east; elevation falls 40 m north to south | Static | — | [A] |
| Substrate | Soil or rock. Rock holds 6 mm of water; vascular founders and seeds need soil; bryophytes grow on both | No soil chemistry yet (Prompt 5) | — | [A] |
| Weather | Two-state wet/dry Markov chain, gamma rainfall amounts (Richardson 1981); temperature = seasonal sinusoid + AR(1) anomaly, 1.5 °C cooler on wet days; humidity; dew on clear humid days | No lapse rate yet; no frost hardening | `wetAfterWet` 0.62, `wetAfterDry` 0.32, `rainShape` 0.8, `rainScale_mm` 6, `meanTemp_C` 10, `tempAmplitude_C` 10, `tempLag_d` 28 | [E] method, [A] values |
| Day length | Astronomical day length from latitude and declination (Cooper 1969); default latitude 45° N | — | `latitude_deg` | [E] |
| Light | PAR above canopy scales with day length and season, × 0.45 on wet days; cell canopy openness; Beer–Lambert attenuation by leaf area of taller plants in the same cell | Plants shade only their own cell | `canopyExtinctionK` 0.5 (0.3 to 0.9) | [E] physics, [A] strata |
| Soil water | One bucket per cell: infiltration × (0.7 + 0.6 × wetness), evapotranspiration ∝ fill, groundwater seepage into wet cells | No lateral routing, no plant uptake from the bucket | `seepage_mm_d` 4 | [A] |
| Surface water film | Index 0 to 1 and duration in hours, from rain (rain/3 mm), dew (0.55), and saturated soil (≥ 0.6); scaled by wetness. **Separate from soil moisture.** | No film thickness | `filmThreshold` 0.5, `filmMinHours` 2 h | [A] |
| Pollinator field | Activity 0 to 1: warm (above 8 °C), dry, open cells are visited more | Insects are a field, not agents | — | [A] |

## 5. Physiology, growth and mortality

* **Carbon gain [A]:** photosynthetic area × `maxGain_gC_m2_d` × light response I/(I + 10) ×
  temperature response (triangular between `tBase_C`, `tOpt_C` and 35 °C) × water response × vigour.
  Factors multiply (limitation, not addition).
* **Respiration [A]:** biomass × `resp_d` × Q10^((T − 15)/10), Q10 = 2; 10% while dormant.
* **Water [A]:** vascular stages respond to soil moisture between a wilting fraction (`wilt`) and 0.5.
  Poikilohydric stages (moss protonema and gametophores, fern prothalli) are active only when the
  cell has a film above 0.15 or wet soil; otherwise dormant, counting dry days against
  `desiccationTolerance_d` [E: desiccation tolerance of bryophytes].
* **Attached sporophytes [E]:** draw carbon each day from their gametophyte host (moss sporophyte,
  young lycophyte and fern sporophytes). Endosporic gametophytes live on spore reserves [E].
* **Growth [A]:** 80% of positive labile carbon is invested per day, 75% conversion, scaled by room
  below the stage's biomass ceiling. Height and photosynthetic area follow from biomass.
* **Mortality [A]:** daily hazard = stage background + stress² × 0.05 + senescence (beyond
  `maxAge_d` in the stage) + frost kill of active tissue below `frostKill_C`. Stress accumulates
  from drought, long desiccation and severe carbon starvation. Dependants die with their host.
* **Crowding [A]:** per-cell slots: 6 gametophyte-sized, 4 sporophyte plants, 6 seeds, at most 2
  moss gametophytes; 12,000 individuals in total.

## 6. Starter organisms

These are test organisms, each loosely modeled on one modern lineage. They are not a species catalog
and not an ancestral ladder.

### Moss (bryophyte; dioicous acrocarpous moss)

spore (P/2) → protonema → gametophore (dominant, long-lived, free-living) → antheridia or archegonia
(late summer to autumn window) → sperm swims in the water film → sporophyte (P), attached to and fed
by the female gametophore → capsule ripens the next spring → meiosis → spores (wind, 10 m mean) →
sporophyte dies; gametophore persists. Fragmentation makes clonal ramets.
[E] dominant haploid gametophyte, dependent attached sporophyte, water-dependent fertilization, U/V
sex chromosomes segregating 1:1 at meiosis (Božović et al. 2024). [A] one sporophyte per female at a
time; founders are small four-shoot turfs of both sexes.

### Spikemoss (lycophyte; heterosporous, Selaginella-like)

sporophyte (P; juvenile, then fertile with strobili) → once a year in summer, microspores (≈1.5 m)
and megaspores (≈0.5 m) by meiosis → endosporic male and female gametophytes (P/2) on spore reserves
→ sperm swims in the water film → young sporophyte attached to the megagametophyte → independent
sporophyte (the megagametophyte is spent). Rhizome ramets.
[E] heterospory and endosporic gametophytes in Selaginellaceae (PPG I 2016). Not yet: homosporous
Lycopodiaceae with subterranean mycorrhizal gametophytes (Prompt 3).

### Fern (homosporous leptosporangiate fern)

sporophyte (P) → spores by meiosis in summer (wind, 15 m mean) → free-living green prothallus (P/2) →
sex by antheridiogen: a prothallus maturing beside an established bisexual prothallus becomes male,
otherwise bisexual (Atallah and Banks 2015) → water-film fertilization, including intragametophytic
selfing that gives a sporophyte homozygous at every locus [E] → young sporophyte attached to the
prothallus, which dies when the sporophyte becomes independent. Rhizome ramets.
[A] antheridiogen is a same-cell rule, not a diffusing field yet.

### Conifer (gymnosperm; monoecious, wind-pollinated, Cupressaceae-like timing)

seed → seedling → sapling → coning tree (after a 4-year juvenile period [S]) → in spring, pollen
cones release pollen (P/2, after meiosis) and ovules form, each with a retained female gametophyte
(P/2) → wind carries pollen (20 m mean); daily capture by open ovules for 30 days → pollen tube with
non-motile sperm, single fertilization 30 days after pollination (weeks in many Cupressaceae;
about a year in Pinus; Breygina et al. 2021) → naked seed 100 days later, nutritive tissue the haploid
female gametophyte [E] → wind dispersal (12 m) → seed needs 30 chilling days, germinates in spring.
[A] self-pollen is not distinguished from outcross pollen at capture, so selfing is frequent; no
pollination drop or inbreeding depression yet.

### Annual herb (angiosperm; self-compatible, insect-pollinated, mixed mating)

seed (dormant until 20 chilling days) → seedling → vegetative → flowering on long days (≥ 14.5 h) once
large enough → ovules with embryo sacs → insect visits from the pollinator field (outcross pollen from
flowering plants within 3 cells, or self pollen) → at the end of flowering, open ovules self
autonomously with probability 0.35 → double fertilization: zygote (P) and endosperm (3P/2 = 3x) [E]
→ fruit, seeds after 30 days (1.5 m dispersal) → the plant dies (annual, semelparous).
[A] the annual habit is a template setting here; in Prompt 4 it becomes an outcome of heritable
allocation and phenology.

## 7. Reproduction rules that keep groups distinct

* Pollination exists only in seed plants. The water-film fertilization routine throws if called for
  a seed plant, and the seed-plant routines throw for free-sporing plants (tested).
* Spore dispersal is not pollination: spores establish gametophytes; pollen only fertilizes ovules.
* A water film carrying flagellated sperm is not hydrophily.
* Selfing (fern intragametophytic selfing, conifer and herb self-pollination) is sexual, recorded as
  `originEvent: 'selfing'`, and distinct from clonal ramets (`originEvent: 'clonal'`).

## 8. Propagule dispersal and banks [A]

Released cohorts split into up to 24 packets; each travels an exponential distance with the
lineage's kernel mean (5% of packets use 20× the mean, a fat tail), in a random direction or centred
on the wind direction for wind-dispersed propagules; packets leaving the world are lost. Spore banks
lose 50% viability per year; pollen is viable for 10 days; seeds have a background hazard while
dormant. At most 6 cohorts are kept per cell (the largest).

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
* Friedman (1990). Double fertilization in Ephedra. *Science* 247.
* Renner (2014). The relative and absolute frequencies of angiosperm sexual systems. *American Journal of Botany* 101(10).
* Richardson (1981). Stochastic simulation of daily precipitation, temperature, and solar radiation. *Water Resources Research* 17(1).
* Cooper (1969). The absorption of radiation in solar stills. *Solar Energy* 12: 333–346 (solar declination formula).
* OpenStax, *Biology 2e*, 26.2 Gymnosperms.
