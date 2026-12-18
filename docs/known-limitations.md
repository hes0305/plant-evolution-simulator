# Known limitations (stage 4.1, app 0.4.1, simulation 0.4.0)

## Biology

### Environment (stage 4)

* **One weather station.** The whole map shares one daily weather draw; cells differ only through
  static microclimate offsets (lapse rate, slope and aspect) and their own water balance. No
  cold-air pooling, no canopy buffering of temperature, no snow or frozen soil.
* **Cell size is an abstraction.** Processes run at cell resolution whatever `cellSize_m` is. In the
  montane preset (20 m cells) one cell holds the same maximum number of plants as a 1 m cell, so
  densities per square metre are not realistic there; elevation and lapse rate are.
* **Hydrology** has one soil layer, a fixed water table derived from wetness (it does not rise and
  fall with rainfall), D8 single-direction flow (no flow splitting) and no stream channel geometry.
  Plant water uptake does not draw down the bucket separately from evapotranspiration.
* **Soils.** Nutrients are relative availabilities (0 to 1), not kg ha⁻¹; cation exchange,
  nitrogen fixation, phosphorus occlusion and micronutrients are not modeled. "Metals" lumps Ni, Cr,
  Co and similar ions. Soil processes run 10 times faster than real time by default
  (`soilTimeAcceleration`) [S], so over long runs soils change too quickly relative to plant
  generation intervals. Set it to 1 for real-time soils.
* **Fire** is a cellular spread with no fire intensity, season-specific fuel moisture or
  serotiny; post-fire germination cues (smoke, heat) are not modeled yet, so recovery after fire
  comes only from survivors, seed banks and dispersal.
* **Grazing and trampling** are per-cell pressures, not herbivore agents; no herbivore
  preference beyond palatability, and no grazing-induced compensatory growth.
* **Niche curves** are simple shapes (Gaussian pH, hyperbolic salinity, linear heat and flood
  penalties) chosen for clarity, not fitted to data. Trade-off costs are fixed per QTL.
* **Preset outcomes.** Lineage phenology was designed for a temperate climate. In the
  Mediterranean preset seed plants do poorly in the first years (spring-timed germination meets
  the summer drought; there is no autumn germination or summer dormancy yet), and in the boreal
  preset the hornwort and annual herb die out within two years. These are honest results of the
  current model, and selection on the phenology QTLs may change them in long runs, but they are not
  validated.

### Genetics and development (stage 3)

* One genetic map (6 chromosomes, 91 loci) is shared by all lineages; real karyotypes differ
  enormously (e.g. *Ophioglossum* has hundreds of chromosomes). No chromosomal rearrangements.
* Crossovers have no interference (Haldane map) and are equal in both sexes; no gene conversion.
* Polyploids: dominance uses the largest and smallest alleles only (no dosage effects beyond two
  copies); tetraploid meiosis forms random bivalents (no quadrivalents, no double reduction).
  Polyploids are still only founded, never formed during a run; cross-ploidy matings are not handled.
* Mutation rates are accelerated (1e-3 per locus per meiosis) [S]; no mutation bias, no
  transposons, no deleterious-mutation load, so inbreeding depression does not yet emerge.
* The regulatory network is a small, fixed-topology abstraction (5 regulators, 9 modules). Mutations
  change link strengths and can delete links, but cannot add new regulators or links (network
  growth is a later increment). Node names (PHOTO, STRESS, SUGAR, AGE, SHADE) are analogies, not
  models of specific genes.
* Plasticity is computed from the GRN; the "inherited" module value uses a single fixed reference
  environment, so genotype-by-environment interactions in other environments are not reported.
* Trait values and module effects are in standardized model units, not calibrated against
  measured plants. Clade-irrelevant traits are carried but do nothing in that clade.
* Population genetics uses living non-seed individuals only, so a lineage that is all seeds at a
  census (e.g. the annual herb in winter) is not sampled that month. F_IS and Ho are undefined in
  bryophytes when no sporophytes are present. Ne (harmonic) counts breeders and is often unavailable
  for bryophytes between gametangium seasons. F_ST uses four fixed map quadrants as demes.

### Resource economy (stage 3)

* Nutrients are one relative pool per cell (no separate N, P, K; no pH, no nitrogen fixation, no
  mycorrhizal nutrient exchange). Plants in the same cell compete only through depletion of that
  pool; there is no root foraging across cells.
* Water uptake by plants does not deplete the soil-water bucket.
* Storage and allocation are simple fractions; no explicit organs (leaves, roots, wood) with their
  own turnover rates.

### Lineages where the model is simplified

* **Moss, liverwort, hornwort:** one representative of each; no rhizoid water transport, no dwarf
  males, no sex-ratio bias, no microarthropod sperm transfer. Hornwort sporophyte self-supply is a
  small photosynthetic gain on top of host transfer; the horn's real lifespan can be longer.
* **Clubmoss:** the fungus is a static inoculum field, not an organism; gametophyte maturation is
  300 active days [S] where nature takes years; Huperzia-type surface gametophytes and gemmae are
  not modeled.
* **Spikemoss and water fern:** megaspore retention on the strobilus is not modeled; the water fern
  is Marsilea-like only (no floating Salvinia or Azolla, no Azolla–cyanobacteria symbiosis);
  sporocarp opening is a flooding threshold, not scarification plus imbibition.
* **Conifer:** one generic monoecious conifer; no Pinus-type year-long pollen-tube interval, no
  pollination drop, frequent selfing (no inbreeding depression yet).
* **Cycad:** sex is an XY locus (real cycad sex determination is unresolved); specialist beetle and
  thrips pollinators are the generic pollinator field; juvenile period 5 years [S].
* **Ginkgo:** one tree per 1 m cell; seeds can be shed before fertilization in nature, here
  fertilization happens on the tree.
* **Ephedra:** stands for all gnetophytes; Gnetum and Welwitschia (tetrasporic female gametophytes,
  free nuclear fertilization) are not modeled. The extra zygote never develops.
* **Angiosperms:** three templates only; no sporophytic SI, heterostyly, monoecy, hydrophily or
  apomixis; fruit is only a dispersal kernel; the perennial herb's rootstock is an always-present
  adult with high frost tolerance rather than a dormant organ.
* Life-history categories (annual, perennial, semelparous, iteroparous) are still template settings.
  Heritable maturation, senescence, reproductive effort and longevity can shift timing within a
  category, but an annual cannot yet evolve into a perennial.
* Antheridiogen is a same-cell rule, not a diffusing signal. Sperm move only within one 1 m cell.
* Conifer self-pollen is captured like outcross pollen, so selfing is frequent; there is no
  pollination drop, no inbreeding depression and no embryo competition.
* Plants shade only their own cell; a coning tree fits in a 1 m cell. No root competition for water; nutrients compete only by depletion of a cell pool.
* No disturbance (fire, flood, grazing), no soil chemistry beyond fertility and mineral stress, no lateral water routing, no elevation
  lapse rate in weather. (Prompt 5.)
* Juvenile periods and mutation rates are shortened or accelerated for playability [S]. Simulated
  years are calendar units of the model, not calibrated evolutionary time.
* Population outcomes are sensitive to crowding caps (slots per cell) and to the 12,000-individual
  cap, which the default 14-lineage world reaches after about 8 years. In the 10-year demo the
  hornwort declines (no disturbance to open new ground) and the clubmoss is more prolific than its
  slow biology suggests; neither is a prediction.

### Life histories, ecology and ecosystem cycles (stage 5)

* Only the annual herb has heritable biennial and perennial switches; other templates' life
  histories are fixed by their templates, though their realized strategies are still measured.
  No template can evolve clonality from scratch: runners exist only where a template has them.
* Ramets are independent at once (no clonal integration or resource sharing).
* Interaction strengths are model choices, not fitted to data. Facilitation acts only on water
  stress; pathogens are host-template specific, not species-pair specific, and do not evolve;
  seed predators are an implicit pressure, not agents (except birds).
* Animal agents do not evolve and have one species each; their parameters (energy, costs) are
  order-of-magnitude choices. Grazers can boom and crash; open immigration keeps re-seeding them.
  The bee and bird food from outside the model (background diet, diapause) is an abstraction.
* Budgets: litter N and P are not separate pools (implied by C:N 40, C:P 400); available N and P are
  single pools per cell; there is no nitrification, N fixation or denitrification as separate
  processes. Soil organic matter declines slowly in the default world (about 0.5% a year) because
  simulated vegetation is sparse. Carbon closure residuals of about 1 to 3 gC m⁻² per year remain,
  mainly from founders and germinating propagules that start with carbon not booked as a flux.
* The comparison with the baseline reruns the baseline from scratch, which takes as long as the
  original run took (minutes for long runs on a phone).
* Events are detected with display thresholds; an annual's winter die-back is not an extinction
  while seeds remain, but other strongly seasonal lineages can still produce colonization and
  local-extinction events every year.

## Engineering

* The engine runs in a Web Worker, so the page stays responsive, but the simulation itself is no
  faster: about 15 ms per tick early in a run and about 55 ms (Node) at about 9,000 individuals,
  so later years run at roughly 15 to 20 days per second on a desktop and slower on a phone.
  Splitting one run across several workers, or typed-array storage, would be the next speed step.
* While the engine runs in the worker, the page sees a view a few times a second, so the map can
  be up to about 0.2 s behind the engine. Saving while running saves the state at the moment of
  the click; the full copy takes about a second at 10,000 individuals.
* **Offline use needs the app's own address.** The claude.ai artifact page runs inside a sandboxed
  frame that refuses service workers, so the offline cache is unavailable there (the Status tab
  says so; the worker still runs). Served from its own https address (any static host) or from
  `npm run preview`, the app caches itself and can be installed to the home screen. Export JSON
  downloads are also refused in that frame; Save in browser works.
* The main-thread fallback cannot be tested on every host; it is tested by blocking workers in
  headless Chrome.
* Dead individuals are not kept, so pedigrees exist only through living individuals' parent ids and
  lineage statistics. A full pedigree store is needed for Prompt 8.
* World editing works through logged commands (replayable), and parameters can be edited in the
  Model and World tabs. Charts and the lineage network view are not built yet (Prompt 9).
* Save files from a different simulator version load with a warning; there are no schema migrations.
  Saves from 0.4.x (schema 2) and earlier lack the stage 5 state; loading one is refused with a message. Start a new world.
* Undo for map edits is not implemented; reset the world or reload a save instead.
