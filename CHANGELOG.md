# Changelog

## 0.2.0 — stage 2: lineage-specific life cycles (2026-12-18)

* Life-cycle framework generalized: templates declare their own stage sequences (no shared sequence
  is imposed); four factories (bryophyte, homosporous, heterosporous, perennial seed plant) build 13
  of the 14 templates. Each template names its founder stage and its sperm water source.
* 14 lineage templates in 5 clades: moss, liverwort (gemmae), hornwort (monoicous, photosynthetic
  horn with progressive spore release); clubmoss (subterranean mycoheterotrophic gametophyte, sperm
  in wet soil), spikemoss; fern, water fern (heterosporous, sporocarps open when flooded); conifer,
  cycad (dioecious, insect-pollinated, motile sperm), Ginkgo (dioecious, wind, motile sperm), Ephedra
  (dioecious, second fertilization makes an extra zygote); annual herb, perennial herb (gametophytic
  self-incompatibility, iteroparous), dioecious wind-pollinated shrub.
* Ploidy is a lineage property: lineages can be founded as polyploids (`FounderSpec.ploidy`); the
  engine checks P and P/2 for every individual; endosperm is 3P/2.
* Genes are expressed by phase (`gametophyteVigour` vs `vigour`); new loci for XY/UV sex and the
  S-locus.
* World: mycorrhizal inoculum layer (and map layer). Physiology: mycoheterotrophic carbon gain.
* Reproduction: wind pollen-cloud radius, XY dioecy, SI rejection, motile-sperm-in-ovule counter,
  gnetalean second fertilization, gemma cohorts, per-lineage spore-bank decay.
* Propagule cap is now per cell, lineage and kind (2), so megaspores are not crowded out by moss
  spores. Dispersal caps only cells that received packets (faster).
* Default scenario: 14 lineages. UI: life-cycle tab grouped by clade, lineage ploidy shown.
* Tests: 72 (27 new in `tests/lineages.test.ts`).
* Saves from 0.1.0 load with a version warning but their template ids and parameters differ
  (`conifer` stages `sapling`/`tree` are now `juvenile`/`adult`); start a new world instead.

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
