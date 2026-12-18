# Known limitations (stage 2, simulator 0.2.0)

## Biology

* Genetics is minimal: unlinked loci, additive effects only, no dominance, epistasis or pleiotropy,
  no regulatory network. Polyploid lineages can be founded (`FounderSpec.ploidy`) but polyploids do
  not arise during a run (no unreduced gametes), cross-ploidy matings are not handled, and polyploid
  meiosis is polysomic for every lineage. (Prompts 4 and 8.)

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
* **Life-history categories** (annual, perennial, iteroparous) are template settings, not evolved
  outcomes yet (Prompt 4).
* Life-history categories (annual, perennial, semelparous) are template settings, not evolved outcomes.
* Antheridiogen is a same-cell rule, not a diffusing signal. Sperm move only within one 1 m cell.
* Conifer self-pollen is captured like outcross pollen, so selfing is frequent; there is no
  pollination drop, no inbreeding depression and no embryo competition.
* Plants shade only their own cell; a coning tree fits in a 1 m cell. No root competition for water
  or nutrients; no nitrogen or phosphorus budgets.
* No disturbance (fire, flood, grazing), no soil chemistry, no lateral water routing, no elevation
  lapse rate in weather. (Prompt 5.)
* Juvenile periods and mutation rates are shortened or accelerated for playability [S]. Simulated
  years are calendar units of the model, not calibrated evolutionary time.
* Population outcomes are sensitive to crowding caps (slots per cell) and to the 12,000-individual
  cap, which the default 14-lineage world reaches after about 8 years. In the 10-year demo the
  hornwort declines (no disturbance to open new ground) and the clubmoss is more prolific than its
  slow biology suggests; neither is a prediction.

## Engineering

* The engine runs on the main thread inside a 28 ms frame budget. With 14 lineages a tick costs
  about 10 ms early in a run and 30 to 40 ms (in Node) once about 12,000 individuals and 20,000
  propagule cohorts exist, so later years run at roughly 20 to 30 days per second on a desktop and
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
