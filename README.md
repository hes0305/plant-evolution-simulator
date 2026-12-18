# Plant Evolution Simulator — stage 5: life histories, ecology and ecosystem cycles

An individual-based, spatially explicit plant life-cycle simulator that runs in a modern browser,
with no server, account or API key. Stage 1 of the roadmap in the design spec
("Plant evolution simulator: biological and technical design") built the scaffold, the
deterministic engine, the world and clock, the playable controls and save/load. Stage 2 added
lineage-specific life cycles: 14 test organisms across bryophytes, lycophytes, ferns, gymnosperms
and angiosperms, each with its own declared stages, ploidy and reproductive biology. Stage 3 added
a linked genome expressed according to each life-cycle phase, a small inherited gene-regulatory
network, a carbon, water and nutrient economy with trade-offs, and population-genetics statistics.
Stage 4 (this version, 0.4.0) adds the environment: terrain with slope, aspect, drainage and
landforms; streams, ponds and marshes; geology and soil chemistry that change over time; a routed
daily water balance with flooding; climate (long-term statistics, trends, droughts, heat waves)
kept separate from daily weather; canopy light; fire, grazing, trampling, flooding and erosion;
and heritable tolerance curves so each individual's performance comes from many factors (see
docs/biological-model.md §4). The World tab lets you inspect and edit every layer, and eight
presets build contrasting landscapes. Stage 4.1 moved the engine into a Web Worker and made the app
work offline. Stage 5 (0.5.0) adds measured and heritable life histories (annual, biennial,
perennial, semel- and iteroparous, clonal), seed and spore banks, demography and metapopulation
events, optional interaction modules (facilitation, pathogens, seed predation, mycorrhizas,
decomposers), optional animal agents (bees, grazers, seed-dispersing birds), yearly carbon, water,
nitrogen and phosphorus budgets, and sandbox tools: edited introductions, a protected baseline and
experiment comparison (Ecology and Experiment tabs; docs/biological-model.md §10).

## Run it locally

Requirements: **Node.js 22.12 or newer** (Vite 8 and Vitest 5 need it) and npm.

```bash
cd plant-sim
npm install          # installs exact versions from package-lock.json
npm run dev          # starts the app at http://localhost:5173
```

Other commands:

| Command | What it does |
| --- | --- |
| `npm test` | Runs all 149 unit tests once (about 100 s). |
| `npm run typecheck` | TypeScript type check of the app and tests. |
| `npm run build` | Type-checks, then builds a static site into `dist/`. |
| `npm run preview` | Serves the built `dist/` at http://localhost:4173. |
| `npm run demo` | Runs the 10-year reproducible demonstration headless and prints populations by stage, reproduction counters, generation times and population genetics. Use `SEED=abc YEARS=5 npm run demo` to change it. |

The built `dist/` folder is a static site: any static web server can host it.

## Offline use and the background engine

* The simulation runs in a background **Web Worker**, so the page stays smooth at any speed. The
  worker is part of the app itself; nothing is downloaded or sent anywhere. If a browser or host
  will not start it, the app runs the simulation on the page instead and says so in the Status
  tab, where you can also switch between the two at any time (`?engine=main` forces the page).
* **Offline:** served from its own https address (any static host, such as GitHub Pages or
  Netlify) or from `npm run preview`, the app stores all its files in the browser at the first
  visit (a service worker) and then opens and runs with no connection. On Android, open it in
  Chrome and choose "Add to Home screen" or "Install app" to get an app icon. The Status tab shows
  "Offline use: ready" once the files are stored.
* The claude.ai artifact page cannot offer the offline cache: it runs the app inside a sandboxed
  frame that blocks service workers. The background worker still runs there.

## How to play

* **Start / Pause / Resume** runs the simulation continuously at the chosen **speed** (days per
  second; "max" runs as fast as the engine allows while keeping the page responsive).
* **Step 1 day** advances exactly one tick. **Advance season** and **Advance year** run to the next
  season or year boundary and stop.
* **Reset** rebuilds the world from tick 0 with the seed in the seed box; **New seed** picks a random one.
* Click a map cell to open the **Inspector**: environment values, every individual in the cell
  (stage, phase, ploidy, sex, age, biomass), the propagule bank, and for a selected individual its
  origin, host, resources (carbon, storage, nutrient supply, allocation), expressed traits by
  domain, its developmental modules (inherited versus realized), regulators, genome and life history.
* **Genetics** shows, for every lineage, He, Ho, F_IS, F_ST, gene flow (Nm), alleles per locus,
  effective size and selfing share, charts over time, heritable trait means and spread by domain for
  a chosen lineage and phase, trait correlations, the locus map and the regulatory network.
* **Life cycles** lists each starter organism's stages with live counts and glyphs, its declared
  transitions, and lets you hide a lineage on the map or **Introduce** founders by clicking a cell.
* **Status** shows the calendar, today's weather, totals, and per-lineage generation statistics.
* **Save / load** exports or imports an experiment as JSON, or saves it in this browser (IndexedDB).
* **Model** shows the update pipeline in order, the biological notes with evidence tags, and every
  parameter value in use.
* **World** (stage 4) is the environment editor:
  * **Tools**: Inspect; Soil and terrain (pick a layer such as pH, elevation, parent material,
    texture, N, P, K, Ca, Mg, salinity, metals, overstory openness, grazing or trampling, then set
    or add a value); Water (stream, pond, marsh, dry ground); Barrier (build or remove); Habitat
    corridor (paint meadow, woodland, rock or wet hollow); Disturb (fire, flood, erosion, clearing).
    Click or drag on the map to paint; the brush radius is 0 to 4 cells. On a phone, painting
    takes over touch on the map while a painting tool is selected.
  * **Climate**: edit mean temperature, seasonal amplitude, rainfall amount and seasonality, trends
    per decade, droughts, heat waves, lapse rate and wind; see the expected monthly normals beside
    the observed record for each simulated year.
  * **Presets**: temperate valley, montane slope, Mediterranean scrub, boreal peatland, serpentine
    and limestone mosaic, coastal salt marsh, tropical wet lowland, divided landscape. Pick one and
    press Build world; everything stays editable afterwards.
  * Every edit is logged with its day, so a saved experiment replays exactly.
* **Model** also lets you edit any climate, global or lineage parameter (niche centres included).
* The Inspector shows terrain, microclimate, water body, geology and soil chemistry, and for a
  selected individual its performance factors (light, temperature, water, nutrients, pH,
  salinity, metals, flood, heat) as bars.
* The Genetics tab shows each lineage's realized niche (where it actually lives) and its mean niche
  traits, so niche shifts can be followed.
* Map layers (31): habitat; terrain (elevation with hillshade, slope, aspect, landform, water
  bodies); water (soil moisture, water film, water-table depth); light at ground; microclimate
  (temperature offset, radiation); geology and soil (parent material, depth, sand, pH, organic
  matter, N, P, Ca, salinity, metals, fertility, available nutrients, mineral stress, litter);
  biotic and disturbance (mycorrhiza, grazing, trampling, last fire, last disturbance).

## Folder structure

```
src/
  engine/              simulation engine (plain TypeScript, no React or DOM)
    core/              types, params, seeded RNG, calendar, pipeline, context, events, hash
    environment/       world construction, terrain, geology and soils, climate and weather, hydrology, editing, presets
    organisms/         individual creation, stage changes, deaths
    lifecycles/        clade modules and template factories + shared helpers and registry
    genetics/          genetic architecture (loci, traits), genome (meiosis, syngamy, mutation, expression), regulatory network
    ecology/           physiology and resource economy, niche tolerance curves, disturbance, development, mortality, census
    reproduction/      water-film fertilization, seed-plant pollination and seeds, propagules, dispersal, recruitment
    speciation/        lineage records, generation accounting, population genetics (speciation proper is Prompt 8)
  sync/                engine clients: Web Worker host and messages, main-thread fallback, views
  rendering/           canvas renderer (reads state, never writes it)
  persistence/         JSON experiment format and IndexedDB saves
  ui/                  React components and the run loop hook
build/                 Vite plugin that writes the offline service worker
tests/                 Vitest unit tests; tests/demo holds the reproducible demonstration
docs/                  biological model guide, architecture, data dictionary, limitations, test report
```

## Documentation

* [docs/biological-model.md](docs/biological-model.md): what each process models, what is
  simplified, assumptions, parameter ranges, evidence tags and sources.
* [docs/architecture.md](docs/architecture.md): modules, update order, determinism rules.
* [docs/data-dictionary.md](docs/data-dictionary.md): every state field and unit.
* [docs/known-limitations.md](docs/known-limitations.md)
* [docs/test-report.md](docs/test-report.md)
* [CHANGELOG.md](CHANGELOG.md)
