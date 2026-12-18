# Known limitations (stage 1)

## Biology

* Genetics is minimal: unlinked loci, additive effects only, no dominance, epistasis or pleiotropy,
  no regulatory network, no polyploidy or unreduced gametes. (Prompt 4, Prompt 8.)
* One template per group. Not yet present: liverworts and hornworts, homosporous Lycopodiaceae with
  mycorrhizal subterranean gametophytes, heterosporous water ferns, cycads, Ginkgo, gnetophytes,
  dioecious seed plants, wind- and water-pollinated angiosperms, self-incompatibility, apomixis,
  gemmae. (Prompts 3 and 7.)
* Life-history categories (annual, perennial, semelparous) are template settings, not evolved outcomes.
* Antheridiogen is a same-cell rule, not a diffusing signal. Sperm move only within one 1 m cell.
* Conifer self-pollen is captured like outcross pollen, so selfing is frequent (about 60% in the
  demo); there is no pollination drop, no inbreeding depression and no embryo competition.
* Plants shade only their own cell; a coning tree fits in a 1 m cell. No root competition for water
  or nutrients; no nitrogen or phosphorus budgets.
* No disturbance (fire, flood, grazing), no soil chemistry, no lateral water routing, no elevation
  lapse rate in weather. (Prompt 5.)
* Juvenile periods and mutation rates are shortened or accelerated for playability [S]. Simulated
  years are calendar units of the model, not calibrated evolutionary time.
* Population outcomes are sensitive to crowding caps (slots per cell). In the default demo the
  conifer spreads steadily and the moss saturates wet cells; neither is a prediction.

## Engineering

* The engine runs on the main thread inside a 28 ms frame budget. At the default world size a tick
  costs about 3 ms early in a run and up to about 15 ms once roughly 9,000 individuals exist, so
  "max" speed is roughly 60 to 300 days per second. Next increment: move the engine into a Web Worker
  and store individuals and world layers in typed arrays.
* Dead individuals are not kept, so pedigrees exist only through living individuals' parent ids and
  lineage statistics. A full pedigree store is needed for Prompt 8.
* The world editor, parameter editing in the UI, charts and the lineage network view are not built
  yet (Prompts 5, 6, 9). Parameters can be changed by editing an exported experiment JSON: the
  state hash check will then refuse it, which is intended for now; an "edit parameters" path comes
  with the laboratory interface.
* Save files from a different simulator version load with a warning; there are no schema migrations
  yet (schema 1 only).
