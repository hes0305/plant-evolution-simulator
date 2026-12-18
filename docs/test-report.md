# Test report — stage 2: lineage-specific life cycles (simulator 0.2.0)

Date: 2026-12-18. Environment: Linux, Node.js 22.23, npm 10.9, Chrome (headless) for the browser
check. Package versions: Vite 8.4.4, Vitest 5.1.2, TypeScript 7.1.2, React 19.3.1.

## Commands run and results

| Command | Result |
| --- | --- |
| `npm run typecheck` (`tsc -b`) | No errors. |
| `npm test` | **72 passed, 0 failed**, 8 files, about 52 s. |
| `npm run build` | Built `dist/` (JS 343 kB, 105 kB gzipped). |
| `npm run preview` + headless Chrome script | App loads with no console errors; all controls work (below). |
| `YEARS=10 npm run demo` | All 14 lineages persist and reproduce sexually for 10 years (below). |

## Stage 2 tests (`tests/lineages.test.ts`, 27 tests)

Representative life-cycle paths per clade, each with a success case and a failure case where the
cause is environmental or genetic:

| Clade | Success | Failure under unsuitable conditions |
| --- | --- | --- |
| All | Default 14-lineage world, 5 years: every lineage has syngamy and a second maternal-line generation; every individual's ploidy equals P or P/2 of its lineage | — |
| Bryophytes | Liverwort gemmae establish as haploid clonal thalli of the parent's genet; dioicous liverwort sexual cycle, spore-born sexes about 1:1; monoicous hornwort selfs (sporophyte homozygous at every locus); hornwort horn releases spores on > 3 separate days | (Stage 1 tests: no film → no syngamy; one-sex moss → no syngamy) |
| Lycophytes | Clubmoss with fungus: subterranean gametophytes grow without light, sperm swim in wet soil, syngamy; spikemoss micro/megagametophytes are male/female and haploid | Clubmoss with no fungus: spores released but no gametophyte (`germinationBlockedNoFungus`) |
| Ferns | Water fern in flooded ground: megagametophytes and syngamy | Water fern where the site never floods: megaspores released, no gametophyte, no syngamy |
| Gymnosperms | Cycad and Ginkgo set seed in a world with no usable water film (every syngamy counted as motile sperm in the ovule) while the fern in the same world is blocked; Ephedra second fertilization gives extra zygotes, no endosperm | Ginkgo with only female trees: ovules, no pollination, no seed; cycad with no pollinator activity: no seed |
| Angiosperms | SI unit test (matching S allele rejected, heteroallelic diploid pollen accepted); SI population outcrosses only; a lone self-compatible annual sets seed by selfing; dioecious shrub with both sexes sets seed | A lone SI perennial: self pollen rejected, no seed; shrub with only females: no seed |
| Ploidy | Tetraploid fern: 2x gametophytes, 4x sporophytes, syngamy; tetraploid annual herb: 4x embryos, 6x endosperm | Odd sporophyte ploidy refused |

Declarations are also tested: five clades, three bryophyte and four gymnosperm lineages,
gametophyte dominance only in bryophytes, heterospory in all seed plants, the spikemoss and the
water fern, motile sperm only in cycad and Ginkgo, double fertilization only in angiosperms, and
phase-specific gene expression.

## Stage 1 unit tests by area (all still pass)

* **Seeded randomness** (`tests/rng.test.ts`, 7 tests): same seed and stream give the same sequence;
  different seeds differ; named streams are independent; a copied stream state continues the same
  sequence; uniform, normal, Poisson and gamma draws have the expected means.
* **Time progression** (`tests/clock.test.ts`, 5 tests): tick, day of year, season and year
  arithmetic; season boundaries do not drift over 40 years; next-season and next-year targets; day
  length by latitude; `step`, `advanceSeason` and `advanceYear` land on exact ticks (1, 92, 365, 730).
* **Genetics and ploidy** (`tests/genetics.test.ts`, 5 tests): meiosis halves and syngamy sums
  ploidy; meiosis refuses haploids; meiotic alleles come from parental sets; U/V sex regions and a
  marker segregate 1:1 within 3%.
* **State transitions** (`tests/lifecycle.test.ts`, 17 tests): every declared stage has
  phase-consistent ploidy; pollination only in seed plants and water-film sperm only in free-sporing
  plants; dominant phase per group; undeclared stage changes throw. In a six-year five-lineage run:
  every individual's ploidy matches its stage; every lineage completed at least one zygote-to-new-
  sporophyte cycle; spores, microspores and megaspores were released and germinated into
  gametophytes; attached sporophytes point to living gametophyte hosts; conifer seeds carry a haploid
  female gametophyte and herb seeds a triploid endosperm, with double fertilization only in the
  angiosperm; fern intragametophytic selfing gives homozygous sporophytes; generation time is
  measured and differs among lineages. Failure tests: a film below the sperm threshold blocks all
  water-film fertilization while seed plants still reproduce; a rainless, dewless world has no film
  and no water-film fertilization; a dioicous moss with only females never forms a sporophyte; a
  conifer with no pollen sets no seed; an angiosperm with no pollinators and no autonomous selfing sets
  no seed; an attached moss sporophyte dies when its host dies.
* **Save/load foundations** (`tests/persistence.test.ts`, 6 tests): the file records seed, versions,
  scenario, parameters, RNG positions and hash; exact round trip; a loaded run continues to the same
  hash as the original 200 ticks later, including a user introduction command; non-experiment files,
  other schemas and altered files are rejected; a different simulator version loads with a warning;
  IndexedDB save, list, load and delete (with `fake-indexeddb`).
* **Determinism gate** (`tests/determinism.test.ts`, 3 tests): two runs with the same seed reach the
  same state hash after 3,650 ticks (10 years); different seeds differ; the engine never calls
  `Math.random`.
* **Pipeline order** (`tests/pipeline.test.ts`, 2 tests): the 15 phases run in the documented order.

## Browser check (built app, headless Chrome)

Script: load the page, Step 1 day, Advance season, Advance year, Resume for 2 s, Pause, open Life
cycles, click a map cell and an individual in the Inspector, Save in browser, Reset, Load.

| Check | Observed |
| --- | --- |
| Initial clock | Year 1 · Spring · day 1 |
| Step 1 day | Tick 1, paused |
| Advance season | Stopped at Year 1 · Summer · day 1 |
| Advance year | Stopped at Year 2 · Spring · day 1 |
| Resume 2 s at 15 d/s, then Pause | Tick 395; clock unchanged after pause |
| Speed | 10.7 ms per tick at tick 395 (14 lineages) |
| Life cycles tab | 14 templates grouped under five clade headings, stage counts and banks shown |
| Save in browser → Reset → Load | Restored tick 395, seed demo-1 |
| Console errors | None |

Cross-platform determinism was compared between Node and Chrome in stage 1; in stage 2 it is
covered by the same-seed and save/load reproducibility tests in Node only.

## Demonstration run (`YEARS=10 npm run demo`, seed demo-1, default 14-lineage world)

| Lineage | Zygotes in 10 years | Max lineage generation | Mean generation time |
| --- | --- | --- | --- |
| Moss | 4,559 | 5 | 1,754 d |
| Liverwort | 2,144 | 4 | 1,621 d |
| Hornwort | 4,374 | 9 | 773 d |
| Clubmoss | 5,955 | 2 | 2,348 d |
| Spikemoss | 1,906 | 4 | 918 d |
| Fern | 2,128 | 3 | 1,495 d |
| Water fern | 2,662 | 5 | 1,418 d |
| Conifer | 973 | 2 | 2,639 d |
| Cycad | 800 | 1 | not yet measured |
| Ginkgo | 1,739 | 2 | 2,790 d |
| Ephedra | 599 | 2 | 3,088 d |
| Annual herb | 1,642 | 8 | 485 d |
| Perennial herb | 7,757 | 5 | 1,261 d |
| Wind shrub | 8,767 | 3 | 2,258 d |

No lineage went extinct. The 12,000-individual cap was reached by year 8. The hornwort declined from
about 1,000 thalli in year 4 to about 110 in year 10. Run time 118 s for 3,650 ticks under Vitest
(about 32 ms per tick on average). Final state hash `86f5a85e51d71898`.

## Not tested yet

Rendering output is checked by screenshots only. UI components have no automated component tests.
Runs beyond 10 years and other seeds were not checked for population stability in stage 2. Node versus browser determinism was not re-checked in stage 2.
