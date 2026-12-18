# Changelog

## 0.1.0 — stage 1 foundation (2026-12-18)

* React + TypeScript + Vite application; engine in `src/engine` with no React or DOM dependency.
* Seeded sfc32 random streams (12 named streams) stored in the state; state hash; no `Math.random`.
* Calendar: tick = 1 day, 4 seasons of 91.25 d, 365-day year; generation measured per lineage.
* World: 48 × 32 cells of 1 m with cell and patch ids, Voronoi habitat mosaic, moisture and light
  gradients, soil and rock substrates; daily weather generator; soil-water bucket and a separate
  surface water film; pollinator activity field.
* Fifteen-phase deterministic update pipeline (commands → calendar → weather → hydrology → light →
  fields → physiology → development → mortality → gamete transfer → fertilization → sporogenesis and
  clonal growth → dispersal → recruitment → statistics).
* Starter organisms with declared, enforced stage transitions and ploidy: dioicous moss, heterosporous
  spikemoss, homosporous fern, monoecious wind-pollinated conifer, insect-pollinated annual herb.
* Playable UI: start, pause, resume, single step, advance season, advance year, speed slider, reset
  and new seed; map with five layers; status, life cycles, inspector, save/load and model tabs;
  event log; founder introduction by clicking the map.
* Persistence: JSON experiment export/import with seed, versions, parameters and state hash;
  IndexedDB browser saves.
* Tests: 45 unit tests; `npm run demo` headless demonstration.
