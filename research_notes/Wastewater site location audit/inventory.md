# Local site inventory, New Zealand coordinates, and US county fallbacks

## How many actual sites and coordinates does the project contain?

### Takeaway
The raw lake contains 2,038 distinct site IDs. The current map contains 1,907, omitting 123 New Zealand sites and 8 US territory sites because both raw coordinates and supported region centroids are absent.

### Cited Findings
- Complete audited accounting, derived from every raw Parquet file using DuckDB: US 1,828 raw / 1,820 mapped / 0 raw coordinate pairs; NZ 135 raw / 12 mapped / 12 raw coordinates; Canada 75 raw / 75 mapped / 0 raw coordinates. The existing 3,395 map rows are site/pathogen combinations, not distinct sites. — [Audit summary](inventory-summary.json); [All-site inventory](all-site-inventory.json).
- COVID coverage is US 1,816 raw / 1,808 mapped, NZ 135 raw / 12 mapped, Canada 75 raw / 75 mapped. Influenza A coverage is US 1,350 raw / 1,344 mapped, Canada 52 raw/mapped; influenza B and RSV each have 52 Canadian sites. — [Audit summary](inventory-summary.json).
- The eight omitted US sites are CDC IDs 2185–2189 in Guam, 2709 in St Croix, and 2711/2712 in St Thomas. All missing NZ sites have no successful join to current ESR metadata. The map SQL requires raw coordinates or a supported region centroid. — [Site marker implementation](../../ingestion/lib/site-markers.ts); [All-site inventory](all-site-inventory.json).
- Twenty-eight US sites have multiple historical location metadata variants; none has a tie between differing metadata records on its latest date. All variants, first/latest dates, pathogen membership and selected latest metadata are retained. Canada and NZ have no raw location metadata variants per ID. — [All-site inventory](all-site-inventory.json).

### Inferences
- The existing US/Canadian dots must not be treated as site coordinate evidence: the generator deliberately lays them out schematically around region centers. Raw coordinates, official coordinates and derived representative points need separate provenance.

### Gaps
- Distinct IDs are not guaranteed to be distinct facilities. For example two NZ IDs share a published coordinate, and a facility can have multiple sampling streams. This audit counts IDs because those are the dashboard's unit of identity.

## Can official New Zealand site locations be recovered?

### Takeaway
Yes. All 135 raw NZ IDs have a directly matching coordinate row in valid official ESR metadata history. Current metadata only contains 12 sites; a historical revision recovers the other 123 without guessing site names.

### Cited Findings
- Current sites.csv contains 12 rows, directly matching the 12 existing raw coordinate pairs. The 2025-03-20 immutable revision supplies these latest source-published rows. — [Current ESR metadata](https://raw.githubusercontent.com/ESR-NZ/covid_in_wastewater/main/data/sites.csv); [Immutable current-metadata revision](https://github.com/ESR-NZ/covid_in_wastewater/blob/55bdc006d016e418ddd7e782cfcb701a2485aca0/data/sites.csv).
- The 2024-10-31 immutable metadata revision supplies the most recent valid coordinates for all other 123 IDs, exact joins on SampleLocation. All 135 records include immutable source URLs, revision date, coordinates, names and regions in the audit. These are source-published historical site points, not independently surveyed positions. — [Historical official ESR metadata](https://github.com/ESR-NZ/covid_in_wastewater/blob/5475daa1d76168fffa26a3ae3b6d7d7a2fd2c79b/data/sites.csv); [Per-site NZ coordinate audit](nz-locations.json).
- Twenty-four metadata-changing commits were downloaded and checked; revision 27ed70446cea159ab550d11b6b49a48406d5ce04 contains literal merge conflict markers and was excluded entirely. — [GitHub metadata history](https://api.github.com/repos/ESR-NZ/covid_in_wastewater/commits?path=data/sites.csv&per_page=100); [Downloaded revision](sources/nz-sites-27ed70446cea159ab550d11b6b49a48406d5ce04.csv).
- Four IDs have tiny coordinate variation across history: MW_Feilding, OT_Mosgiel, TK_Opunake and WG_Otaki differ by only 0.000001–0.000002 longitude degrees. Latest valid rows are selected; all versions are retained. AU_Central and AU_Western share the exact source point (-36.953251, 174.777333). — [Per-site NZ coordinate audit](nz-locations.json).

### Inferences
- Retaining published coordinates rather than inventing offsets preserves truthful map positions; overlapping markers need a count/list interaction or spiderfy action with explicit display offsets.
- Recovering metadata also restores names and regions of the 123 previously omitted NZ sites. Their measurements include historical sites, so the UI should continue displaying the last sample date rather than implying they are all currently active.

### Gaps
- Source point survey accuracy and current operating status were not independently verified. Historical coordinate precision in decimal digits does not establish survey accuracy.

## How much of the US can be placed honestly at county level?

### Takeaway
The county metadata resolves 1,808 of 1,828 raw US site IDs: 1,689 single-county internal points and 119 explicitly approximate multi-county means. Twenty sites retain null coordinates. None of these derived points identifies the facility or sampling location.

### Cited Findings
- Census Gazetteer files publish representative internal-point coordinates with geographic identifiers; they are geographic-area reference positions. The county file covers states/DC/Puerto Rico but excludes Guam and US Virgin Islands. — [2025 Census Gazetteer documentation](https://www.census.gov/geographies/reference-files/time-series/geo/gazetteer-files.2025.html); [Record layouts](https://www.census.gov/programs-surveys/geography/technical-documentation/records-layout/gaz-record-layouts.html).
- Joining latest CDC counties_served metadata to Census by state and normalized county name yields 1,689 county points and 119 complete multi-county matches. No fuzzy joins or cross-state guesses are used. Independent city aliases are accepted only when they uniquely match an official entity. — [Per-site county audit](us-county-locations.json); [CDC SARS-CoV-2 source](https://data.cdc.gov/d/j9g8-acpt); [CDC influenza A source](https://data.cdc.gov/d/ymmh-divb); [Reproducible matching script](build-inventory.py).
- Seventeen Connecticut site IDs use the 2021 Census county reference because CDC still names former counties, while the 2025 reference uses planning regions. Reference year and source URL are preserved per county. — [Per-site county audit](us-county-locations.json); [2021 Census Gazetteer](https://www.census.gov/geographies/reference-files/time-series/geo/gazetteer-files.2021.html).
- Twenty unresolved IDs comprise 3 without county metadata (197, 702, 703), 8 in Guam/USVI, 2 mentioning retired Bedford City (2019, 2027), and 7 with apparent cross-state county lists (1075, 1183, 1786, 2282, 2339, 300, 543). Partial county matches are retained as evidence but do not generate a misleading coordinate. — [Per-site county audit](us-county-locations.json).

### Inferences
- The 119 multi-county coordinates are unweighted means of county internal points, explicitly labelled multi_county. These are display representatives only: they are not sewershed centroids, population-weighted centers, or guaranteed to lie within any listed county.
- Counties served can contain source errors or geographically distant counties; matching names confirms the geography lookup, not the correctness of CDC's original county list. County boundaries would be a more honest visual representation of this precision than apparently exact site dots.

### Gaps
- Exact US facility-ID crosswalk research is covered by the separate US researcher. This artifact makes no exact facility claims.
- The 20 null records could benefit from official territory boundaries, explicit interstate county annotations, retired county-equivalent references, or corrected CDC metadata. These were retained unresolved rather than filled by inference.
- Canadian records are retained in the all-site inventory and linked conceptually to the separate [Canada audit](canada-locations.json); this script intentionally does not overwrite that researcher's findings.

Reproduce from repository root: run `node 'research_notes/Wastewater site location audit/extract-inventory.cjs'`, `python 'research_notes/Wastewater site location audit/download-inventory-sources.py'`, then `python 'research_notes/Wastewater site location audit/build-inventory.py'`. Sources are cached with SHA-256 hashes in inventory-source-hashes.json. Accounting assertions verified 2,038 unique raw IDs, 1,907 mapped IDs, 135 sourced NZ points, 1,828 US records, and null coordinates for unresolved US records. No app, ingestion or live map files were changed. Research date: 2026-10-04.
