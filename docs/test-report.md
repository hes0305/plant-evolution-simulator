# Test report — stage 3: genetics, development and resource economy (simulator 0.3.0)

Date: 2026-12-18. Environment: Linux, Node.js 22.23, npm 10.9, Chrome (headless) for the browser
check. Package versions: Vite 8.4.4, Vitest 5.1.2, TypeScript 7.1.2, React 19.3.1.

## Commands run and results

| Command | Result |
| --- | --- |
| `npm run typecheck` (`tsc -b`) | No errors. |
| `npm test` | **94 passed, 0 failed**, 9 files, about 83 s. |
| `npm run build` | Built `dist/` (JS 374 kB, 115 kB gzipped). |
| `npm run preview` + headless Chrome script | App loads with no console errors; all controls work (below). |
| `YEARS=10 npm run demo` | See the demonstration run below. |

## Stage 3 tests (`tests/genome.test.ts`, 22 tests)

| Area | Tests |
| --- | --- |
| Inheritance | Haploid tissue expresses its single allele (no dominance); a heterozygote at PHS2 (h 0.7) and THM1 (h 0.3) is shifted toward the larger or smaller allele as h predicts; one pleiotropic locus moves several traits and the PHS1 × PHS2 epistasis term is applied; Mendelian segregation 1:1 for a heterozygous QTL and a marker (4,000 gametes) |
| Recombination and linkage | PHS1–PHS2 (6 cM) recombine at about the Haldane value 0.057; M1a–M1b (55 cM apart) at about 0.33; loci on different chromosomes at 0.5 |
| Mutation | Observed mutation counts match the set rate; markers step ±1; regulatory loci show loss-of-function zeros; rate 0 copies faithfully; mitotic copies are identical |
| Ploidy transitions | Meiosis halves 4x → 2x and 2x → 1x, syngamy sums, haploid meiosis throws; tetraploid gametes transmit all four marker alleles across many meioses |
| Drift | Wright–Fisher populations built with the real meiosis and syngamy: heterozygosity decays as (1 − 1/2N)^t, much faster at N = 10 than N = 100 |
| Regulatory network | Neutral genotype gives module values 0.5; drought raises the root-allocation module (plasticity), and a loss-of-function allele at the STRESS water input removes that response; inherited (`dev.ref`) and realized (`dev.out`) values are stored separately and differ in a running world |
| Resource economy | Moss gametophytes keep rhizoid fractions ≤ 0.15 and fern sporophytes develop roots; perennial herbs deplete soil nutrients below fertility (with slow resupply) and show nutrient limitation; a plant with a strong defense allele grows less than the same plant without it |
| Population genetics | Founder effect (2 vs 40 founders: fewer alleles); F_IS > 0.9 when all sporophytes are homozygous and ≈ 0 under random union; F_ST > 0.6 for demes fixed for different alleles and < 0.1 otherwise; a selfing hornwort population accumulates positive F_IS |

Earlier tests updated for stage 3: the marker `m1` is now `M1a`; the phase-expression test uses the
sporophyte-only PHS1 and gametophyte-only GPH1 loci; the save/load round-trip test now also covers
the expression cache (non-enumerable, never saved) and −0 values. Test timeouts were raised to 240 s
because the 10-year determinism and 5-year lineage tests are slower with the regulatory network.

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
cycles, click a map cell and an individual in the Inspector, open the Genetics tab, switch the map to
the nutrient layer, Save in browser, Reset, Load.

| Check | Observed |
| --- | --- |
| Initial clock | Year 1 · Spring · day 1 |
| Step 1 day | Tick 1, paused |
| Advance season | Stopped at Year 1 · Summer · day 1 |
| Advance year | Stopped at Year 2 · Spring · day 1 |
| Resume 2 s at 15 d/s, then Pause | Tick 395; clock unchanged after pause |
| Speed | 14.6 ms per tick at tick 395 (14 lineages) |
| Genetics tab | Table of 14 lineages with He, Ho, F_IS, F_ST, Nm, alleles per locus, Ne; three time-series charts; trait table by domain; correlation matrix |
| Nutrient map layer | Renders |
| Life cycles tab | 14 templates grouped under five clade headings, stage counts and banks shown |
| Save in browser → Reset → Load | Restored tick 395, seed demo-1 |
| Console errors | None |

Cross-platform determinism was compared between Node and Chrome in stage 1; in stages 2 and 3 it is
covered by the same-seed and save/load reproducibility tests in Node only.

## Demonstration run (`YEARS=10 npm run demo`, seed demo-1, default 14-lineage world)

| Lineage | Zygotes in 10 years | Max lineage generation | Mean generation time | He | F_IS | Alleles/locus |
| --- | --- | --- | --- | --- | --- | --- |
| Moss | 3,736 | 4 | 1,885 d | 0.92 | 0.14 | 16.1 |
| Liverwort | 1,223 | 4 | 1,641 d | 0.91 | n/a (no sporophytes at census) | 15.5 |
| Hornwort | 1,776 | 6 | 878 d | 0.86 | 1.00 (selfed sporophytes) | 12.3 |
| Clubmoss | 9,397 | 2 | 2,172 d | 0.86 | 0.69 | 14.3 |
| Spikemoss | 2,896 | 4 | 1,000 d | 0.90 | 0.29 | 15.5 |
| Fern | 1,651 | 3 | 1,611 d | 0.87 | 0.79 | 12.5 |
| Water fern | 2,434 | 3 | 1,499 d | 0.88 | 0.23 | 12.8 |
| Conifer | 936 | 2 | 3,165 d | 0.86 | 0.44 | 10.9 |
| Cycad | 532 | 1 | not yet measured | 0.88 | −0.03 | 10.6 |
| Ginkgo | 711 | 2 | 2,513 d | 0.89 | −0.03 | 11.5 |
| Ephedra | 831 | 1 | not yet measured | 0.84 | −0.11 | 12.6 |
| Annual herb | 5,462 | 8 | 456 d | not sampled (all seeds at the year-10 census) | | |
| Perennial herb | 9,070 | 5 | 1,360 d | 0.81 | 0.01 | 11.4 |
| Wind shrub | 2,602 | 3 | 2,414 d | 0.89 | −0.04 | 11.5 |

No lineage went extinct; the 12,000-individual cap was reached in year 6. The genetic statistics
follow the mating systems as expected without being imposed: lineages that can self (homosporous
fern and clubmoss gametophytes, monoicous hornwort, self-compatible conifer) have high F_IS; the
self-incompatible perennial herb, the dioecious cycad, Ginkgo, Ephedra and shrub, and the
dioicous liverwort and heterosporous spikemoss and water fern sit near zero or moderate. Founders
start with about 16 alleles per marker; the seed plants, founded with fewer individuals, have lost
more (founder effect and drift). F_ST is low (≤ 0.08) because 10 years is short relative to gene
flow across a 48 × 32 m world. Run time 201 s for 3,650 ticks under Vitest (about 55 ms per tick on
average). Final state hash `3724a29f59697b92`.

## Not tested yet

Rendering output is checked by screenshots only. UI components have no automated component tests.
Runs beyond 10 years and other seeds were not checked for population stability in stage 3. Response to selection (e.g. drought selecting for water-use alleles) is not yet demonstrated by a controlled experiment; that belongs with the laboratory tools. Node versus browser determinism was not re-checked in stage 2.
