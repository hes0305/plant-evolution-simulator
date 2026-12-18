# Biological model guide (stage 2: lineage-specific life cycles, simulator 0.2.0)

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

## 3. Genetics (minimal in this stage)

* **Modeled:** 11 loci per chromosome set: 5 quantitative trait loci (`vigour`,
  `gametophyteVigour`, `droughtTolerance`, `reproEffort`, `phenologyShift`), 1 sex-determining
  region (`sexUV`: U/V in dioicous bryophytes; X/Y in dioecious seed plants, XY male), 1 S-locus
  (`sLocus`, 24 alleles, used by gametophytic self-incompatibility) and 4 neutral markers.
* **Phase-specific expression [E in principle, A in detail]:** each locus declares the phases that
  express it (`expressedIn`). `vigour` and `droughtTolerance` act only in sporophytes,
  `gametophyteVigour` only in gametophytes, `reproEffort` and `phenologyShift` in both. A locus not
  expressed in a phase reads as 0 there, so selection on gametophytes and sporophytes can differ. Meiosis
  draws, for each locus independently, P/2 of the P parental alleles (segregation and independent
  assortment [E]). Mutation: per locus per meiosis, `mutationRatePerLocus` = 1e-3 (range 0 to 1e-2),
  Gaussian effect SD 0.05 trait units [S: accelerated for playability]. Mitotic mutation in clonal
  ramets is 1/100 of that, and 1e-5 in gametes.
* **Expression [A]:** additive mean of allele values across sets. Trait effects: carbon gain ×
  (1 + 0.2 × the phase's vigour gene); wilting point − 0.05 × droughtTolerance; propagule output × (1 + 0.25 ×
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
