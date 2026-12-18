# Architecture overview

Stages 1 to 4 (app 0.4.1, simulation 0.4.0). Follows sections 7 and 8 of the design spec, with the differences listed at the end.

## Layers

```
 UI (React)  ──commands, reads──▶  Engine (plain TypeScript)  ◀──reads──  Renderer (Canvas 2D)
     │                                   │
     └──── Persistence (JSON, IndexedDB) ┘   serializes the whole SimState
```

* **Engine** (`src/engine`) has no React or DOM imports. It is a set of functions over one plain,
  JSON-serializable `SimState` object: `createSimulation`, `step`, `runTicks`, `advanceSeason`,
  `advanceYear`, `queueCommand`, `stateHash`. It runs headless in Node (tests, `npm run demo`).
* **Sync** (`src/sync`, stage 4.1) runs the engine in a Web Worker (`engine.worker.ts` wrapping
  `EngineHost` in `host.ts`) or, as a fallback, on the main thread (`MainThreadClient` in
  `client.ts`). Both implement one `EngineClient` interface: run, pause, speed, step, run to the
  next season or year, commands, replace state, and three queries (full state, one cell's details,
  trait statistics). See "Engine in a Web Worker" below.
* **UI** (`src/ui`) holds only the latest `SimView` from the engine client and re-renders when a
  new one arrives. User actions that change the world go through the engine's command queue and
  are logged in `commandLog`.
* **Renderer** (`src/rendering`) draws layers and individuals from state; nothing it draws feeds back.
* **Persistence** (`src/persistence`) writes and reads the experiment JSON and IndexedDB records.

## Engine modules

| Folder | Responsibility |
| --- | --- |
| `core/` | `types.ts` (state types), `params.ts` (scenario and global parameters, versions), `rng.ts` (sfc32 streams), `clock.ts` (tick, season, year, day length), `simulation.ts` (construction and the pipeline), `context.ts` (per-phase context), `events.ts`, `hash.ts` |
| `environment/` | `world.ts` (grid, weighted Voronoi patches, world construction, wetness), `terrain.ts` (fractal elevation, slope, aspect, D8 flow, contributing area, landforms, water bodies, static microclimate), `geology.ts` (parent materials, initial soils, derived soil properties, slow soil processes), `weather.ts` (daily weather from climate statistics, trends, drought spells, heat waves), `climate.ts` (expected normals, per-year climate record), `hydrology.ts` (routed daily water balance, ponding, flooding, water film, pollinator field), `editing.ts` (edit commands, parameter paths and limits), `presets.ts` (8 contrasting environments) |
| `organisms/` | `individual.ts`: creation with ploidy and transition checks, `setStage`, `kill`, size allometry, slot accounting |
| `lifecycles/` | `types.ts` (template interface), `bryophytes.ts` (factory: moss, liverwort, hornwort), `freeSporingVascular.ts` (homosporous and heterosporous factories: clubmoss, spikemoss, fern, water fern), `seedPlant.ts` (perennial seed-plant factory), `gymnosperms.ts` (conifer, cycad, Ginkgo, Ephedra), `angiosperms.ts` (annual herb, perennial herb, wind shrub), `common.ts`, `registry.ts` (14 templates grouped by clade) |
| `genetics/` | `architecture.ts` (chromosomes, 24 traits, QTLs with pleiotropy and dominance, markers, epistasis, locus map), `grn.ts` (signals, regulators, developmental modules, bounded network update), `genome.ts` (meiosis with Haldane crossovers on linked chromosomes, syngamy, mitotic copy, mutation by locus kind, phase- and ploidy-aware expression with a per-genome cache, S-alleles and XY helpers) |
| `ecology/` | `physiology.ts` (light, water, nutrients, carbon economy, storage, allocation, GRN stepping), `development.ts` (signals for the GRN, module accessors, root/rhizoid and leaf allocation), `mortality.ts`, `census.ts` (also computes population genetics and realized niches), `disturbance.ts` (fire, grazing, trampling, user disturbances, canopy recovery), `niche.ts` (tolerance curves, edaphic performance factors, founder suitability, realized niches) |
| `reproduction/` | `waterFilmFertilization.ts` (surface film or wet soil), `seedPlants.ts` (ovules, wind and animal pollination, gametophytic SI, single, gnetalean and double fertilization, seed maturation), `propagules.ts`, `dispersal.ts`, `recruitment.ts` |
| `speciation/` | `lineages.ts`: lineage records, zygote and generation-interval accounting, extinction detection; `popgen.ts`: He, Ho, F_IS, F_ST, Nm, allelic richness, Ne and selfing share per lineage, and trait summaries with correlations |

The type and runtime checks keep life cycles honest: `createIndividual` refuses a genome whose
ploidy does not match the stage (gametophytes P/2, sporophytes P) and refuses any origin the template
does not declare; `setStage` refuses undeclared transitions and any stage change that would switch
phase (phase changes need meiosis or syngamy); the water-film fertilization routine throws for seed
plants and the seed-plant routines throw for free-sporing plants.

## Update order (one tick = one day)

| # | Phase id | What runs | Design-spec phase |
| --- | --- | --- | --- |
| 1 | `commands` | queued user commands (introductions, map edits, water, barriers, habitat painting, disturbances, parameter changes), logged | 1 Commands |
| 2 | `calendar` | season and year boundary events; slow soil processes every `soilStep_d` days | 2 Calendar |
| 3 | `weather` | daily weather draw from the climate (with trends, drought spells, heat waves); per-year climate record | 3 Weather |
| 4 | `hydrology` | routed water balance (interception, infiltration, runoff, evapotranspiration, drainage, seepage, ponding, flooding), water film | 5 Hydrology |
| 5 | `light` | leaf area per cell, side shade from tall neighbours | 6 Light |
| 6 | `fields` | pollinator activity field, mycorrhizal inoculum, nutrient resupply, soil processes and nutrient cycling every `soilStep_d` days (fluxes to the ledger) | 7 Signals and biotic fields |
| 6b | `animals` | animal agents (stage 5, only when enabled): bees (set the pollinator field), grazers, frugivores; move, feed, breed, die | — (stage 5) |
| 7 | `disturbance` | canopy recovery, grazing, trampling, fire ignition and spread | 4 Disturbance |
| 8 | `physiology` | light by height, carbon gain × niche factors, respiration, host transfer, growth, hydration, stress, GRN | 8 Development program, 9 Acquisition, 10 Allocation and growth |
| 9 | `development` | template stage transitions, gametangia, seed germination | 11 Stage transitions |
| 10 | `mortality` | hazards; dependants of dead hosts die | 12 Mortality |
| 11 | `gameteTransfer` | water-film sperm (bryophytes, lycophytes, ferns); pollination (seed plants) | 13 Male gamete transfer |
| 12 | `fertilization` | pollen-tube timers, single or double fertilization, seed maturation | 14 Fertilization and embryo development |
| 13 | `sporogenesis` | meiosis in sporangia and release of spore and pollen cohorts; cones, ovules; clonal growth | 14 (sporangia), 15 Asexual reproduction |
| 14 | `dispersal` | cohorts split into packets and moved (stopped by barriers); new seeds moved | 16 Dispersal |
| 15 | `recruitment` | bank viability loss, germination with lazy genotype realization (no slots on barriers, ponds, streams) | 17 Propagule bank and establishment |
| 16 | `statistics` | ledger day count and pools; census every 30 ticks (realized niches, demography, banks, patch occupancy, colonization / local-extinction / bloom / pulse / crash events, animal counts); extinction check each year | 18 Logging, census |

Disturbance runs after the light and field phases and before physiology, which differs from the
spec's order (disturbance before hydrology): a fire's open canopy and ash then affect the same
day's growth, and the day's water balance is computed on the pre-fire canopy. All spec phases are
now present.

## Ecology layer (stage 5)

New modules in `src/engine/ecology/`, each called from the existing phases rather than as a
separate simulation:

| Module | Called from | Role |
| --- | --- | --- |
| `lifeHistory.ts` | `createIndividual`, `setStage` (germinate), `kill`, `releaseCohort` | Per-individual reproduction history; per-lineage life-history stats; birth, recruit and death counts between censuses |
| `demography.ts` | census | DemographyRecord per lineage; patch occupancy comparison and ecological events |
| `interactions.ts` | physiology (facilitation, mycorrhizas), mortality (pathogens), recruitment (seed predation), fields (inoculum) | Optional interaction modules, strengths in `params.interactions` |
| `animals.ts` | `animals` phase | Animal agents (state.animals); own random stream `animals` |
| `ledger.ts` | physiology, `kill`, disturbance, hydrology and soil phases, statistics | Yearly C, water, N and P fluxes and pools (`state.ledger`), closure residuals |
| `sandbox.ts` | commands phase | Trait-shifted founders and new named lineages |

The protected baseline (`state.baseline`) is written once by `createSimulation`. The UI's
Experiment tab runs it in a second engine client (worker, else main thread) with the new
`runTo(tick)` target and compares the two views. Two random streams were added (`animals`,
`interactions`); existing streams are unchanged, but draws added inside existing phases (life-history
switches, runners, pathogen attribution) change results relative to 0.4, so the simulation version
is 0.5.0 and the save schema 3.

## Engine in a Web Worker (stage 4.1)

```
 page (React, Canvas)                         worker (EngineHost + engine)
   run / pause / speed / step / runTo  ───▶    runs ticks in 40 ms slices, reads messages between slices
   commands (edits, introductions)     ───▶    queueCommand (+ applyPendingCommands for edits)
   getState / queryCell / queryTraits  ───▶    full state / CellDetail / TraitSummaryData
                                       ◀───    view (at most every 150 ms, slower if views are costly,
                                               never before the page acknowledged the last one)
```

* **Why a view, not the state.** The full state costs about 50 µs per individual to copy (genomes,
  regulatory state, history): about 0.4 s at 10,000 individuals. A view (`src/sync/view.ts`) keeps
  everything except individuals and propagule cohorts, which it reduces to the fields the map and
  summary panels use; census records are sent incrementally. Details are fetched on demand: the
  Inspector asks for one cell (individuals, propagule bank and performance factors), the Genetics
  tab for trait statistics, Save for the full state.
* **Back-pressure.** The worker sends a new view only after the page has acknowledged the previous
  one, so a slow phone never builds up a queue of views.
* **Determinism.** The host calls the same engine functions in the same order as the main-thread
  engine; a test (`tests/worker.test.ts`) and a browser check confirm identical state hashes.
* **Fallback.** `useSimulation` starts on the main thread at once, then tries to move the state into
  a worker. If the worker cannot be created, reports an error, or does not answer within 5 s, the
  run stays on the main thread and the Status tab shows the reason. The player can switch engines
  at any time; the switch pauses, copies the exact state, and resumes.
* **Worker packaging.** The worker is inlined in the main bundle (`?worker&inline`) and started
  from a blob: URL, which works on hosts that block separate worker files (sandboxed frames).
  Cost: about 150 kB more JavaScript.

## Offline cache (stage 4.1)

`build/offlineCache.ts` is a small Vite plugin that writes `dist/sw.js` at build time with the list
of every built file and a cache name derived from their contents. The service worker caches all of
them at install; pages are fetched network-first (4 s timeout) with the cached page as the offline
fallback, and other files cache-first. Each new build replaces the old cache. `src/ui/offline.ts`
registers it and reports the status in the Status tab. Service workers need https or localhost and
are refused in sandboxed frames; there the app still runs, without the offline cache.
`public/manifest.webmanifest` and the 192 and 512 px icons make the app installable.

## Editing between ticks (stage 4)

The editor calls `queueCommand` and then `applyPendingCommands`, which runs only the commands phase
as if it were the start of the next tick (the tick counter is advanced and restored), and logs the
commands with that tick. Nothing else runs in between, so the state is identical to queueing the
commands and stepping; a test checks both paths give the same state hash, and that replaying a run
from its seed and `commandLog` reproduces it exactly. Edits that change elevation recompute
topography, wetness and microclimate; soil edits recompute water capacity, infiltration and
fertility. The renderer keeps small caches (elevation range for hillshading) that the UI clears
after each edit.

## Determinism

* Every random draw comes from one of 16 named sfc32 streams (`world`, `weather`, `founders`,
  `development`, `mortality`, `gametes`, `meiosis`, `mutation`, `clonal`, `dispersal`,
  `establishment`, `order`, and from stage 4 `terrain`, `soil`, `climate`, `disturbance`), seeded by hashing `seed::streamName`. Stream positions live in the state.
* Individuals are visited in id order; ids come from a counter in the state. Contests inside a cell
  (several receptive females) use a shuffle from the `order` stream.
* Each phase sees the state as it was when the phase began: births are buffered and appended at the
  end of the phase; deaths are flagged and swept at the end of the phase.
* No `Math.random`, wall-clock time or object identity enters the simulation (tested).
* The state hash is FNV-1a over canonical JSON (sorted keys).
* Result: the same seed, simulator version and settings give the same state; a run in the browser
  and in Node gave the same individual counts and hash at tick 395 (see the test report).

## Life-cycle framework (stage 2)

A template is data plus hooks. The data declares stages (phase, ploidy `P` or `P/2`, lifestyle,
slot, physiology) and transitions; the hooks (`develop`, `reproduce`, `pollinate`, `fertilize`,
`establish`, `isReceptiveFemale`, `isSpermSource`, `onSyngamy`, `makeFounder`) run in the fixed
pipeline phases. Nothing forces a common stage sequence: a bryophyte has no seed stage, a seed plant
has no free-living gametophyte, a clubmoss gametophyte is subterranean and fed by a fungus. Shared
behaviour lives in four factories so that a new lineage is mostly parameters and notes. Ploidy is a
lineage property (`LineageRecord.sporophytePloidy`), so the same template can found a diploid or a
tetraploid lineage; `createIndividual` checks every new individual against it.

## Genetics and development (stage 3)

Genomes are `{ sets: number[][] }`: one array of 85 allele values per chromosome set, in the locus
order of `LOCI`. Map positions live in the shared locus table, not in the genome, so saves stay
small. `express(genome, phase)` returns the trait vector, the regulatory parameters and the module
baselines; it is cached on the genome object under a non-enumerable symbol (never saved) because
the genome is immutable after creation and many propagules share one parental genome by reference.
Each individual carries `dev = { act, out, ref }`: `ref` is computed once at birth, `act` and `out`
are updated by the physiology phase every 2 days (5 for seeds) with a stagger by id, so the cost is
spread evenly over ticks. Templates read developmental decisions through `mod(ind, name)`; no
template reads raw genes. Performance: about 53 ms per tick at 12,000 individuals in Node (stage 2
was about 40 ms).

## Differences from the design spec in this stage

* The engine runs in a Web Worker as specified (stage 4.1), with a main-thread fallback the spec
  did not ask for.
* World layers are plain number arrays rather than `Float32Array`, which keeps saves simple JSON.
  Copying them to the page costs about 6 to 10 ms per view, so typed arrays were not needed yet.
* Seed-plant female gametophytes live in ovule records, as specified; spores and pollen are cohorts
  with lazy genotypes, as specified. Male microgametophytes of the heterosporous lycophyte are
  individuals (so they can be inspected) rather than cohorts.
