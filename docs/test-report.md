# Test report — stage 1 foundation

Date: 2026-12-18. Environment: Linux, Node.js 22.23, npm 10.9, Chrome (headless) for the browser
check. Package versions: Vite 8.4.4, Vitest 5.1.2, TypeScript 7.1.2, React 19.3.1.

## Commands run and results

| Command | Result |
| --- | --- |
| `npm run typecheck` (`tsc -b`) | No errors. |
| `npm test` | **45 passed, 0 failed**, 7 files, about 29 s. |
| `npm run build` | Built `dist/` (JS 312 kB, 96 kB gzipped). |
| `npm run preview` + headless Chrome script | App loads with no console errors; all controls work (below). |
| `YEARS=12 npm run demo` | All five lineages persist and reproduce for 12 years (below). |

## Unit tests by area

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
| Speed | 3.4 ms per tick at about 1,900 individuals |
| Save in browser → Reset → Load | Restored tick 395, seed demo-1 |
| Console errors | None |

Cross-platform determinism: on the same build, Node and Chrome both reached 1,915 individuals at
tick 395 with seed `demo-1`, with identical per-lineage zygote counts. (This comparison was made on
the build just before the conifer ovule-abort fix; the reproducibility tests above cover the final build.)

## Demonstration run (`YEARS=12 npm run demo`, seed demo-1, default world)

| Lineage | Zygotes in 12 years | Max lineage generation | Mean generation time |
| --- | --- | --- | --- |
| Moss | 7,889 | 5 | 2,001 d |
| Spikemoss | 1,425 | 3 | 523 d |
| Fern | 24,967 | 4 | 1,826 d |
| Conifer | 2,128 | 2 | 3,334 d |
| Annual herb | 14,767 | 12 | 398 d |

No lineage went extinct. Run time 62 s for 4,380 ticks in Node (about 14 ms per tick at about
9,000 individuals by year 12). Final state hash `060623c311c5c047`.

## Not tested yet

Rendering output is checked by screenshots only. UI components have no automated component tests.
Long runs beyond 12 years and other seeds were not checked for population stability.
