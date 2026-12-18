# Plant Evolution Simulator — stage 3: genetics, development and resource economy

An individual-based, spatially explicit plant life-cycle simulator that runs in a modern browser,
with no server, account or API key. Stage 1 of the roadmap in the design spec
("Plant evolution simulator: biological and technical design") built the scaffold, the
deterministic engine, the world and clock, the playable controls and save/load. Stage 2 added
lineage-specific life cycles: 14 test organisms across bryophytes, lycophytes, ferns, gymnosperms
and angiosperms, each with its own declared stages, ploidy and reproductive biology. Stage 3 (this
version, 0.3.0) adds a linked genome with dominance, pleiotropy and epistasis expressed according to
each life-cycle phase, a small inherited gene-regulatory network that drives development, a
carbon, water and mineral-nutrient resource economy with trade-offs, and population-genetics
statistics (see docs/biological-model.md §3, §5 and §9).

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
| `npm test` | Runs all unit tests once (about 90 s). |
| `npm run typecheck` | TypeScript type check of the app and tests. |
| `npm run build` | Type-checks, then builds a static site into `dist/`. |
| `npm run preview` | Serves the built `dist/` at http://localhost:4173. |
| `npm run demo` | Runs the 10-year reproducible demonstration headless and prints populations by stage, reproduction counters, generation times and population genetics. Use `SEED=abc YEARS=5 npm run demo` to change it. |

The built `dist/` folder is a static site: any static web server can host it, and it keeps working
offline once loaded.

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
* Map layers: habitat patches and substrate, soil moisture, today's surface water film, ground-level
  light, soil nutrients, mineral stress, mycorrhizal fungus, elevation.

## Folder structure

```
src/
  engine/              simulation engine (plain TypeScript, no React or DOM)
    core/              types, params, seeded RNG, calendar, pipeline, context, events, hash
    environment/       world grid and patches, weather generator, hydrology and water film
    organisms/         individual creation, stage changes, deaths
    lifecycles/        clade modules and template factories + shared helpers and registry
    genetics/          genetic architecture (loci, traits), genome (meiosis, syngamy, mutation, expression), regulatory network
    ecology/           physiology and resource economy, development (GRN signals, allocation), mortality, census
    reproduction/      water-film fertilization, seed-plant pollination and seeds, propagules, dispersal, recruitment
    speciation/        lineage records, generation accounting, population genetics (speciation proper is Prompt 8)
  rendering/           canvas renderer (reads state, never writes it)
  persistence/         JSON experiment format and IndexedDB saves
  ui/                  React components and the run loop hook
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
