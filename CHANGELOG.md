# Changelog

## 0.5.0 — stage 5: life histories, populations, communities and ecosystem cycles (2026-12-18)

Simulation version 0.5.0, save schema 3 (older saves are refused; start a new world).

* Life histories are measured from individuals (semelparous or iteroparous, annual, biennial,
  perennial, clonal share of births) per lineage. The annual herb has heritable biennial
  (vernalization, `VRN1`) and perennial (`PEP1`) switches and a new overwintering rosette stage;
  the perennial herb spreads by runners (ramets of one genet).
* Demography at every census: births, recruits, deaths, seed and spore banks (with seed age),
  patch occupancy (seed-held patches counted), genets and ramets, λ. Colonization, local
  extinction, recruitment pulses, mass flowering or sporulation and crashes go to the event log,
  which now has type and organism filters.
* Interaction modules with adjustable strengths: nurse-plant facilitation, conspecific soil
  pathogens (Janzen–Connell), seed and spore predation, mycorrhizal feedback with a carbon cost,
  decomposer activity.
* Optional animal agents with energy budgets: solitary bees (their visits now drive pollination),
  vole-sized grazers, migratory fruit-eating birds that destroy some seeds and carry others to
  perches.
* Ecosystem budgets per year for carbon, water, nitrogen and phosphorus, with closure residuals.
  Plant growth draws N and P from soils at tissue stoichiometry; decomposition and mineralization
  are stoichiometric and run at real rates (soil acceleration now applies to pedogenesis only);
  N deposition, nitrate leaching, ash P and dung N; overstory litterfall as an external carbon input.
* Sandbox: introductions with a founder count, a separate named lineage and genome edits (trait
  shifts through the QTLs); a protected baseline saved with every world, a side-by-side comparison
  with the baseline run to the same day in a second worker, restart from baseline, and a founders
  editor for new worlds. New Ecology and Experiment tabs.
* Tests: 149 (19 new in `tests/ecology.test.ts`); the demo prints life histories, demography,
  events and budgets, and runs a second world with animals.

## 0.4.1 — engine in a Web Worker, offline cache (2026-12-18)

The simulation model is unchanged (simulation version stays 0.4.0): the same seed gives the same
results, and 0.4.0 saves load without warnings.

* The engine runs in a background Web Worker by default, so the page stays responsive at any speed.
  The worker ships inside the app (created from a blob: URL), needs no server and works offline.
* The page receives a light view of the state several times a second (map layers, clock, weather,
  lineages, census, events, and each individual's position, stage and height); full details of a
  cell, trait statistics and the full state for saving are fetched from the worker on request.
* Main-thread fallback: if a worker cannot start (blocked by the host, an error, or no answer in
  5 s) the engine runs on the page as before, and the Status tab says why. The Status tab also lets
  you switch engines at any time without losing the run; `?engine=main` in the address forces the
  main thread.
* Offline cache: a generated service worker (`sw.js`, from `build/offlineCache.ts`) stores every
  app file at the first visit; the app then opens and runs with no connection. A web app manifest
  and icons let browsers install it to the home screen. Hosts that forbid service workers (such as
  the claude.ai artifact frame) still run the app online, and the Status tab says the cache is
  unavailable there.
* Tests: 130 (8 new in `tests/worker.test.ts`), plus a headless Chrome check of worker mode,
  main-thread mode, the fallback, offline reload and identical state hashes in both engines.

## 0.4.0 — stage 4: environment and niches (2026-12-18)

* Terrain: fractal elevation with tilt and optional valley; slope, aspect, D8 flow routing,
  contributing area, landform classes; ponds with marsh fringes and streams; static microclimate
  (lapse rate, slope and aspect radiation and temperature).
* Geology and soils: 8 parent materials in bands, patches or uniform layouts; soil depth, texture,
  pH, organic matter, N, P, K, Ca, Mg, salinity, toxic metals and litter per cell; derived water
  capacity, infiltration and fertility; slow processes every 30 days (weathering, soil formation,
  leaching, pH change, decomposition and mineralization, erosion and deposition), accelerated 10×
  by default (editable).
* Hydrology: routed daily water balance with interception, infiltration and saturation excess,
  run-on, interflow, percolation, groundwater seepage, ponding and flood days. The free-water film
  stays a separate variable from soil moisture.
* Climate vs weather: rainfall seasonality, temperature and rainfall trends, drought spells and heat
  waves (own random stream), prevailing wind; expected monthly normals and a per-year observed
  climate record.
* Light: side shading by tall neighbours, canopy openness that recovers over about 8 years.
* Disturbance phase: fire (ignition, spread by fuel, dryness and wind, survival by stage and size,
  ash nutrients, canopy opening), grazing (palatability from defense), trampling; user fire, flood,
  erosion and clearing.
* Niches: performance = product of light, temperature, water, nutrient, pH, salinity, metal, flood
  and heat factors. Six new heritable traits and QTLs (pH optimum and breadth, shade, flood, heat,
  metal tolerance), each with a cost. Template niche centres are editable parameters. Realized
  niches recorded at each census.
* Editing: World tab with brush tools for soil and terrain layers, water bodies, barriers, habitat
  corridors and disturbances; climate and parameter editing (clamped to plausible ranges); 8
  presets. All edits are logged commands and replay exactly. Barriers block establishment,
  dispersal and fire.
* UI: 31 map layers with hillshaded elevation; Inspector shows terrain, soils, water and a
  per-individual performance breakdown; Genetics tab shows realized niches.
* Fix: climate normals now include the wet-day, drought and heat-wave temperature effects, so they
  match the simulated weather.
* Schema 2 (saves from 0.3.0 are refused with a message). 16 random streams. 91 loci per set.
* Tests: 122 (28 new in `tests/environment.test.ts`).

## 0.3.0 — stage 3: genetics, development and resource economy (2026-12-18)

* Genome: 6 linked chromosomes (580 cM), 85 loci per set — 27 pleiotropic QTLs with dominance
  coefficients and phase-specific expression, 8 neutral markers, sex region, S-locus and 48
  regulatory loci. Meiosis with random bivalent pairing and Poisson crossovers (Haldane map);
  mitotic gametes in haploid gametophytes; mutation by locus kind (QTL Gaussian, regulatory with
  10% loss of function, markers stepwise).
* Expression: haploid tissues express one allele; two or more sets use dominance h; three epistatic
  QTL pairs. 24 heritable traits in 5 domains, each tagged with the clades where it acts.
* Gene-regulatory network: 9 environmental and internal signals, 5 regulators, 9 developmental
  modules (germination, dormancy, maturation, reproduction, senescence, clonal, root and leaf
  allocation, storage). Each individual keeps inherited (`dev.ref`) and realized (`dev.out`) values.
  Templates use the modules for maturation, reproduction, chilling, germination, clonality and
  maximum age.
* Resource economy: soil fertility, available nutrients and mineral stress layers; root uptake for
  vascular sporophytes, rhizoid and surface uptake for gametophytes; allocation to roots/rhizoids,
  photosynthetic tissue and stem; storage; reproductive unit costs; defense costs; tissue turnover.
  New parameter `nutrientResupply_d`.
* Population genetics at each census: He, Ho, F_IS, F_ST, Nm, allelic richness, Ne (harmonic and
  variance), selfing share.
* UI: Genetics tab; inspector shows resources, allocation, traits by domain and the regulatory
  network; nutrient and mineral-stress map layers.
* Tests: 94 (22 new in `tests/genome.test.ts`). Saves from 0.2.0 are not compatible (their genomes have
  the old 11-locus layout and no developmental state); start a new world instead.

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
