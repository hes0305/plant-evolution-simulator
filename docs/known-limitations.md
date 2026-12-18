# Known limitations (stage 3, simulator 0.3.0)

## Biology

### Genetics and development (stage 3)

* One genetic map (6 chromosomes, 85 loci) is shared by all lineages; real karyotypes differ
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

## Engineering

* The engine runs on the main thread inside a 28 ms frame budget. With 14 lineages a tick costs
  about 8 to 15 ms early in a run and about 53 ms (in Node; 40 ms in stage 2, the genetics and GRN
  add about a third) once about 12,000 individuals and 20,000
  propagule cohorts exist, so later years run at roughly 15 to 20 days per second on a desktop and
  slower on a phone. Next increment: move the engine into a Web Worker
  and store individuals and world layers in typed arrays.
* Dead individuals are not kept, so pedigrees exist only through living individuals' parent ids and
  lineage statistics. A full pedigree store is needed for Prompt 8.
* The world editor, parameter editing in the UI, charts and the lineage network view are not built
  yet (Prompts 5, 6, 9). Parameters can be changed by editing an exported experiment JSON: the
  state hash check will then refuse it, which is intended for now; an "edit parameters" path comes
  with the laboratory interface.
* Save files from a different simulator version load with a warning; there are no schema migrations
  yet (schema 1 only).
