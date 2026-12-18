# Test report — stage 5: life histories, ecology and ecosystem cycles (app and simulation 0.5.0)

Date: 2026-12-18. Environment: Linux, Node.js 22.23, Chrome (headless) for the browser check.
Package versions: Vite 8.4.4, Vitest 5.1.2, TypeScript 7.1.2, React 19.3.1.

## Commands run and results

| Command | Result |
| --- | --- |
| `npm run typecheck` (`tsc -b`) | No errors. |
| `npm test` | **149 passed, 0 failed**, 12 files. Two older tests were updated: the pipeline order now includes the `animals` phase, and the "no fungus" clubmoss test turns the new mycorrhizal feedback off (with it on, host plants rebuild the inoculum, which is the intended behaviour and is tested separately). |
| `npm run build` | Built `dist/` (JS 666 kB with the inlined worker, 208 kB gzipped). |
| `YEARS=10 npm run demo` | Default world 10 years in 242 s (Node), hash `93ed006dd459e4f8`; animal world 4 years, hash `784196392e3a3ef6`. Excerpts below. |
| Headless Chrome on the built app (desktop 1500 × 1000 and phone 412 × 915) | Ecology and Experiment tabs, animal release, edited introduction, baseline comparison and event filter work; no console errors. |

## Stage 5 tests (`tests/ecology.test.ts`, 19 tests)

| Area | Test |
| --- | --- |
| Life histories | Default annual herbs: > 80% semelparous, > 60% annual. Vernalization +4: seedlings defer flowering, rosettes form, biennials are recorded. Perennation +4: plants survive seed release and breed again. Perennial-herb runners: clonal births, ramets share their mother's genet, genets < ramets. |
| Banks and demography | Late in year 2 the annual herb holds a seed bank with mean age > 0 and keeps patches through seeds; the fern's spore bank is counted; births add up and never exceed seed counts. Colonization or local-extinction events appear in a two-lineage world. |
| Interactions | Pathogens kill conifer seedlings only when on; seed predation only when on; facilitation helps only small plants under cover; mycorrhizas raise uptake at a carbon cost, and the cost is 0 when the module is off; inoculum builds up under hosts. |
| Animals | Bees exist as set, pollination happens, bees die and keep energy within bounds; birds disperse and destroy fleshy-fruited seeds; grazers eat (carbon leaves through herbivores) and starve with no food. |
| Budgets | Each full year closes: carbon within 5% of throughput + 2 g, water within 2% of rain + 2 mm, N and P within 5% of inputs (+ 0.2 or 0.1 g), with fire and grazers on. With no plants, GPP is 0 while decomposers still respire litter (energy enters only by photosynthesis). Plant growth books N and P uptake. |
| Sandbox | Genome edits shift the requested trait by 0.8 to 1.2 per unit; an edited, named lineage is founded beside the resident one with a higher trait mean; nested parameters and animal release apply; the baseline is unchanged after edits and rebuilds the same hash as a fresh world; runs with animals and interactions are reproducible from the seed; animals are off by default. |

## Demo excerpts (`YEARS=10 npm run demo`, seed demo-1)

Default world, end of year 10 (life histories measured from deaths):

* Annual herb: N 2 in winter, seed bank 115 in 10 patches; "mostly annual, semelparous" (376 reproducers, 96% semelparous, mean lifespan 201 d).
* Perennial herb: N 1743, seed bank 4526, 14 patches, 1642 genets / 1743 ramets; "perennial, mixed semel- and iteroparity".
* Events in the rolling log: 97 colonizations, 111 local extinctions, 13 recruitment pulses, 21 blooms, 1 crash (cumulative 196 colonizations, 121 local extinctions).
* Budgets: GPP rises from 16 to 100 gC m⁻² yr⁻¹ as vegetation fills in; decomposers 73 to 123; N mineralized about 4 g m⁻² yr⁻¹, leached about 4 to 5; yearly closure residuals C 0.7 to 2.9 gC m⁻², water −0.04 to −0.7 mm, N and P 0.

Animal world (80 bees, 6 grazers, 12 birds at the start), 4 years: bees persist (47, 8, 8, 22 at year
ends); grazers boom and crash (137 born, 132 starved, 28 immigrants); birds dispersed 777 seeds; the
perennial herb was held to 78 ramets (25 genets) by grazing, against 1743 without animals at year
10, so herbivory changes the community rather than following a script.

## Browser check (built app, headless Chrome)

| Check | Observed |
| --- | --- |
| Ecology tab after a year | 27 table rows (lineages and budgets); budget closure C 2.19, W −0.68, N 0, P 0 |
| Release bees | Typing a number in the bee row released them at once ("Now" column) |
| Edited introduction | "Queued 3 Fern founder(s) for the next tick as lineage "Tough fern" with edited genomes"; the lineage appears in the Ecology table as "Tough fern (waterUse +2)" |
| Baseline comparison | Baseline rebuilt in a second worker and run to the same day; ferns 112 in the baseline against 115 in the run (the 3 introduced), other organisms identical |
| Event filter | "Populations and communities" shows 38 events |
| Console errors | none (desktop and phone) |


---

# Earlier test report — stage 4.1: engine in a Web Worker, offline cache (app 0.4.1, simulation 0.4.0)

Date: 2026-12-18. Environment: Linux, Node.js 22.23, npm 10.9, Chrome (headless) for the browser
check. Package versions: Vite 8.4.4, Vitest 5.1.2, TypeScript 7.1.2, React 19.3.1.

## Commands run and results

| Command | Result |
| --- | --- |
| `npm run typecheck` (`tsc -b`) | No errors. |
| `npm test` | **130 passed, 0 failed**, 11 files, about 87 s. |
| `npm run build` | Built `dist/` (JS 590 kB with the inlined worker, 183 kB gzipped; `sw.js`, manifest, icons). |
| `npm run preview` + three headless Chrome scripts (desktop; phone viewport 412 × 900 with touch; Inspector performance check) | No console errors; details below. |
| `YEARS=10 npm run demo` | Stage 4 run below; the engine code did not change in 4.1 (same hashes confirmed in tests). |

## Stage 4.1 tests (`tests/worker.test.ts`, 8 tests)

| Test | Checks |
| --- | --- |
| Host runs to the next year | worker logic with a fake clock reaches tick 365 with the same state hash as running directly; last view says "target" |
| Speed, pause, step, edits | run at 60 d/s, pause, edits applied at once (pH, fire), an introduction queued, one step: same hash as the main-thread engine |
| Queries | full state has the same hash; a cell's details list its individuals with performance factors; trait statistics have n > 0 and r = 1 on the diagonal |
| Errors | an engine exception becomes an error message instead of a silent stop |
| Views | every living individual and cohort is present in light form (exact field list), and views, cell details and trait data can be posted (structured clone) |
| Census | records sent incrementally rebuild the full rolling census exactly |
| Size | the view of the default world at day 120 is under a third of the full state |
| Service worker | the generated `sw.js` lists the files, caches them at install, falls back to the cached page and deletes old caches; it parses |

## Browser check of 4.1 (built app, headless Chrome, `npm run preview`)

| Check | Observed |
| --- | --- |
| Default engine | "background worker" in the Status tab |
| Advance year, state hash | worker `4f5d1f4f6a185c5e` at tick 365; main thread (`?engine=main`) the same hash |
| Responsiveness at maximum speed for 4 s, year 2 | worker: 61 frames per second, no long tasks, worst frame gap 17 ms. Main thread: 24 frames per second, 4 long tasks (208 ms), worst gap 67 ms |
| Inspector | individual details and performance factors load from the worker |
| Genetics | trait statistics load from the worker (386 gametophytes sampled) |
| Editing | painting pH 4 applies ("Soil pH set to 4 in 9 cell(s)") |
| Save in browser, Reset, Load | saved and restored at tick 432 |
| Offline | Status shows "Offline use: ready"; with the network switched off, a reload opens the app and Step 1 day works in the worker |
| Fallback | with `Worker` made to throw, the app runs on the main thread and the Status tab explains why; stepping works |
| Earlier scripts (desktop, phone editor, Inspector) | all pass; no console errors |

## Stage 4 tests (`tests/environment.test.ts`, 28 tests)

| Area | Test | Checks |
| --- | --- | --- |
| Terrain | South-falling plane | slope = atan(0.5) to 0.1°, aspect 180°, D8 receiver is the cell to the south, bottom-row accumulation = column height; equator-facing radiation > 1.3 |
| Terrain | North-facing plane, east–west ramp | radiation < 0.7 on the north-facing slope; higher cells cooler (lapse rate) |
| Terrain | Closed bowl | centre has no receiver, is classed a depression, and collects the whole map |
| Terrain | Default world heterogeneity | ≥ 2 parent materials, ≥ 4 landforms, ≥ 3 pH classes, a pond |
| Hydrology | Runoff routing | after 60 mm on a slope with low infiltration, the foot is wetter than the crest and the crest produced runoff |
| Hydrology | Ponding | 80 mm on a saturated bowl ponds > 10 mm in the centre, flood day 1, film = 1 |
| Hydrology | Soil moisture vs film | moist soil on a dry, dewless day has no film |
| Hydrology | Interception | a closed canopy lets less of 3 mm rain reach the soil than an open one |
| Soils | Leaching | 60 steps of heavy percolation: granite pH < 5.6, limestone pH > 7, granite Ca lower |
| Soils | Erosion | soil leaves a bare steep cell and arrives at its receiver |
| Soils | Litter | decomposition lowers litter, raises organic matter and N |
| Soils | Texture, Ca:Mg | clay loam holds more water than sand; low Ca:Mg lowers fertility |
| Climate | Normals | 5 years of weather: mean temperature within 0.5 °C of the normals, wet days within 15% |
| Climate | Trend | +2 °C per decade gives +10 °C after 50 years; daily weather still varies |
| Climate | Seasonality −0.7 | summer wet days < 60% of winter wet days |
| Climate | Extremes | 2 droughts per year give > 10 drought days a year; heat waves occur |
| Climate | Record | 400 days give 2 yearly records, the first with 365 days and rain |
| Niches | pH curve | factor 1 at the optimum, < 0.5 two units away; the generalist allele costs at the optimum and gains far from it |
| Niches | Flood | water fern factor > 0.95 when waterlogged, conifer < 0.4; the flood-tolerance allele helps |
| Niches | Grazing | five days of grazing remove less biomass from well-defended herbs (the real disturbance phase) |
| Disturbance | Fire | > 20 cells burn, canopy opens (> 0.85), P rises, fewer living non-seed plants, and burned cells are recolonized within a year |
| Disturbance | Erosion | only the edited cell loses soil |
| Editing | Pause-time edits | applying edits at once and queueing them for the next tick give the same state hash 40 days later |
| Editing | Replay | replaying a run from its seed and command log reproduces its state hash |
| Editing | Clamping | a mistyped mean temperature of 1410 °C is clamped to 40 °C |
| Editing | Barrier | a two-cell-wide wall across the map: no plants on it, none east of it after 2 years, plants remain west |
| Presets | All 8 build and run | founders placed and alive after 30 days |
| Presets | Contrast | serpentine has more metals and the coast more salinity than the temperate default |

A test also found a real error, now fixed: the expected monthly temperature normals ignored the
1.5 °C cooling on wet days and the drought and heat-wave effects, so they were about 0.85 °C warmer
than the weather the model produced.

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

Desktop script (stage 1 to 3 checks, still passing): Step 1 day, Advance season, Advance year,
Resume and Pause, Genetics tab, Save in browser, Reset, Load. Clock and save/load results as before;
14.9 ms per tick at tick 395; no console errors.

Phone script (412 × 900 viewport, touch, stage 4):

| Check | Observed |
| --- | --- |
| Map layer menu | 31 layers |
| Soil and terrain tool, pH 4, drag across the map | "Soil pH set to 4" events; the pH layer shows the painted strip |
| Barrier tool | "Barrier built on 9 cell(s)" |
| Disturb, fire | "Fire burned 31 cell(s)" (one fire from the whole brush) |
| Climate edit | value applied and logged |
| Preset "Montane slope", Build world | rebuilt from seed demo-1; elevation layer hillshaded |
| Header | not sticky on narrow screens, so it no longer covers the map |
| Console errors | None |

Inspector script (desktop): after one season, clicking cells until an individual is selected shows
the performance table (light 0.55, temperature 0.79, water 1.00, nutrients 0.66, pH 0.83,
salinity 0.94, metals 0.98, flood 0.67, heat 1.00, overall 0.15 for a sporophyte in a wet cell).

## Demonstration run (`YEARS=10 npm run demo`, seed demo-1, default 14-lineage world, stage 4 terrain)

| Lineage | Zygotes in 10 years | Max lineage generation | Mean generation time | N at year 10 census | He | F_IS |
| --- | --- | --- | --- | --- | --- | --- |
| Moss | 3,410 | 5 | 1,859 d | 3,400 | 0.91 | 0.20 |
| Liverwort | 1,169 | 4 | 1,813 d | 2,043 | 0.87 | n/a |
| Hornwort | 2,479 | 7 | 969 d | 265 | 0.87 | 1.00 (selfed) |
| Clubmoss | 13,471 | 2 | 2,356 d | 2,001 | 0.86 | 0.65 |
| Spikemoss | 3,441 | 3 | 1,385 d | 242 | 0.91 | 0.18 |
| Fern | 1,260 | 3 | 1,954 d | 34 | 0.75 | 0.92 |
| Water fern | 1,859 | 4 | 1,691 d | 859 | 0.82 | 0.20 |
| Conifer | 763 | 1 | not yet measured | 46 | 0.88 | 0.33 |
| Cycad | 517 | 1 | not yet measured | 18 | 0.89 | −0.07 |
| Ginkgo | 976 | 2 | 2,399 d | 103 | 0.88 | −0.08 |
| Ephedra | 562 | 1 | not yet measured | 33 | 0.89 | −0.04 |
| Annual herb | 1,670 | 10 | 386 d | all seeds at census | | |
| Perennial herb | 6,221 | 5 | 1,439 d | 552 | 0.89 | 0.07 |
| Wind shrub | 1,348 | 2 | 2,513 d | 37 | 0.87 | −0.09 |

No lineage went extinct in 10 years; 11,990 individuals at year 10 (near the 12,000 cap). Compared
with stage 3 on the same seed, zygote counts shifted with the new environment: clubmoss rose
(9,397 to 13,471) while the annual herb (5,462 to 1,670), perennial herb (9,070 to 6,221) and fern
(1,651 to 1,260) fell. The terrestrial fern is down to 34 free-living individuals with high
selfing (F_IS 0.92) and lower He (0.75), as expected for drift in a shrinking population; whether
it recovers or goes extinct in longer runs is not yet checked. The mating-system signal in F_IS is
unchanged in direction. Run time 209 s for 3,650 ticks (about 57 ms per tick on average).
Final state hash `01ba97b09ec220ce`.

Preset runs (2 years each, seed varies, in Node): montane, serpentine, coastal, tropical and divided
keep most lineages; Mediterranean scrub is poor for seed plants (spring germination meets the summer
drought) and boreal loses the hornwort and annual herb. See known-limitations.md.

## Not tested yet

Rendering output is checked by screenshots only. UI components have no automated component tests.
Runs beyond 10 years and other seeds were not checked for population stability. Long-term soil change and niche shifts under selection are not yet demonstrated by a controlled experiment (planned with the laboratory tools). Response to selection (e.g. drought selecting for water-use alleles) is not yet demonstrated by a controlled experiment; that belongs with the laboratory tools. Node versus browser determinism was not re-checked in stage 2.
