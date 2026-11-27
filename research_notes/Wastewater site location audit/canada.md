# Canadian wastewater monitoring site location audit

Research snapshot: **2026-10-04**. Scope: all **75 unique Canadian monitoring IDs** currently present in `public/aggregates/sites.json`, across all pathogens. This is a research artifact; dashboard and ingestion files were not changed.

## Can every Canadian site be assigned a defensible location?

### Takeaway

**65 of 75 sites now have usable official representative coordinates** after checking two public PHAC location files. This is a substantial improvement over province-center placement, but it does **not** establish 65 exact sampling-point locations. The remaining ten consist of three suspect source records and seven unresolved IDs. The supplied machine-readable audit contains all 75 IDs with explicit status, provenance, original source metadata, precision notes and separate infrastructure candidates.

### Cited Findings

- The current PHAC dashboard JavaScript loads `siteLoc1.json` and joins public data by `Location`. That file has 43 features; 41 match our current sites exactly. Its geometry coordinates are projected map values; decimal geographic coordinates instead appear in `Site Latitude` / `Site Longitude` properties, with `Site Latitud` misspelled for Kingston. — [Current dashboard code](https://health-infobase.canada.ca/src/js/wastewater/v3/wastewater.js), [Current location metadata](https://health-infobase.canada.ca/src/json/wastewater/siteLoc1.json)
- A second publicly accessible PHAC file, `siteLoc.json`, contains 62 features and restores many retired site records, including Vancouver Lions Gate/Lulu Island/Northwest Langley, Winnipeg West End, Dartmouth, Mill Cove, Toronto Highland Creek and North Toronto. Its publication/update date was not provided in the content; it is treated as historical/alternate metadata, not asserted to be current. — [Alternate location metadata](https://health-infobase.canada.ca/src/json/wastewater/siteLoc.json)
- Deterministic joins across both snapshots produce **65 direct name matches**, including three rejected problem records. Three accepted aliases produce **68 total identity matches** and **65 usable coordinate records**. Aliases are `Melville` → source `Melvile`, `Île-à-la-Crosse` → replacement-character-corrupted source spelling, and `Saint John - Eastern Site` → source `Saint John`. The latter uses the source address, 441 Red Head Road, which the city explicitly identifies as the Eastern facility. — [Both PHAC files](https://health-infobase.canada.ca/src/json/wastewater/siteLoc.json), [Current file](https://health-infobase.canada.ca/src/json/wastewater/siteLoc1.json), [City of Saint John tender](https://saintjohn.ca/sites/default/files/documents/681001T.bid%20polymer_0.pdf)
- The PHAC files include facility names/addresses for many sites, but SHA-attributed Saskatchewan entries often lack both and have visibly coarse geographic coordinates. London Greenway North and South have identical published geographic coordinates. Decimal length and a source `Verified` status do not establish survey accuracy or an exact sampling port. — [PHAC metadata](https://health-infobase.canada.ca/src/json/wastewater/siteLoc.json), [Current metadata](https://health-infobase.canada.ca/src/json/wastewater/siteLoc1.json)

### Inferences

- These 65 points are appropriate for a map labeled **official representative location**, with finer facility precision claimed only after independent verification. Source-provided names and addresses are valuable starting points for that verification.
- Retired-site metadata remains useful for historical measurements. Current PHAC code explicitly excludes a list of retired sites from its current map queries, explaining why one current map file is incomplete for our larger historical dataset. — [Dashboard query exclusions](https://health-infobase.canada.ca/src/js/wastewater/v3/wastewater.js)
- Duplicate geographic coordinates should remain valid duplicate site identities; a visual offset, if needed, should be explicitly described as display-only.

### Gaps

- Exact sampling-port or influent collection-point coordinates are not verified for any site in this audit. The result is **65 official representative points, zero independently verified precise sampling points**.
- The historical/alternate JSON has no documented version date or guarantee that it tracks current facilities. Preserve its provenance, inspect source problems and avoid silently upgrading its precision.

## What source problems and unresolved sites remain?

### Takeaway

Three exact identity matches have location evidence that should be held for review rather than plotted as a site location. Seven IDs lack an accepted PHAC coordinate match. Original problematic coordinates are preserved under `source_records` and never silently repaired.

### Cited Findings

- **Whitehorse – Marwell:** current PHAC metadata gives longitude **+135.0523**, outside Canada. No sign correction is applied. The geographic source value is separate from its projected map geometry. — [PHAC current metadata](https://health-infobase.canada.ca/src/json/wastewater/siteLoc1.json)
- **Halifax Halifax:** both PHAC files associate this label with **Herring COVE WWTP** at 44.56281322, -63.56021586. Halifax Water separately identifies Halifax WWTF at **2180 Barrington Street** and Herring Cove WWTF at **59 Village Road**. This is a material facility-identity conflict. — [PHAC alternate metadata](https://health-infobase.canada.ca/src/json/wastewater/siteLoc.json), [Halifax WWTF notice](https://www.halifaxwater.ca/notice/fairview-and-halifax-area-wastewater-system-maintenance-1), [Herring Cove notice](https://www.halifaxwater.ca/notice/herring-cove-area-wastewater-system-maintenance)
- **Alberton:** PHAC metadata points to **Access PEI O'Leary, 45 East Drive**. The provincial government confirms that address is an O'Leary government office. It should not be represented as an Alberton wastewater facility. — [PHAC alternate metadata](https://health-infobase.canada.ca/src/json/wastewater/siteLoc.json), [Government office listing](https://www.princeedwardisland.ca/en/building/access-pei-oleary?wbdisable=true)
- The seven IDs with no accepted point are **Calgary Fish Creek, Central Colchester, Sackville, Saint John - Lancaster Site, St. Stephen, Sudbury and Victoria**. Both PHAC snapshots were checked. `Central Colchester` has a plausible `Colchester County` record, but it is preserved as an unaccepted alias pending a verified rename/link. — [Current metadata](https://health-infobase.canada.ca/src/json/wastewater/siteLoc1.json), [Alternate metadata](https://health-infobase.canada.ca/src/json/wastewater/siteLoc.json)

### Inferences

- The Whitehorse sign is likely a transcription error; likelihood alone does not justify claiming the repaired position is a verified Marwell sampling location.
- Published governmental metadata can contain office addresses and identity mistakes. Independent source validation matters even when a record says `Verified`.

### Gaps

- The Halifax/Herring Cove identity conflict and Marwell coordinate require authoritative confirmation or an independent collection-site source.
- Victoria is insufficiently specific to match the public monitoring ID to a particular wastewater facility. Several infrastructure records have Victoria as their city, including unrelated institutions; none is accepted.

## Can other government infrastructure data fill the remaining gaps?

### Takeaway

Environment and Climate Change Canada's national GIS offers useful facility-name evidence, including candidates for **nine of the ten** unresolved/suspect sites. Those coordinates describe **final discharge points**, so they are retained separately and are not substituted for sampling sites.

### Cited Findings

- The ECCC public GIS describes wastewater system locations and treatment types. Its current service says data were reported as of **February 2023**, while the Open Government catalogue description mentions **November 2022**; this snapshot-date discrepancy is retained. We retrieved the complete 2,431-record layer in two pages and verified that the second response did not exceed the transfer limit. — [ECCC GIS service](https://maps-cartes.ec.gc.ca/arcgis/rest/services/DMS/Treatment_types/MapServer), [Open Government catalogue](https://open.canada.ca/data/en/dataset/29ba2628-b6c5-4dda-8cfb-fca9852925a9)
- The relevant records explicitly use `Point_Type = Final Discharge Point`. The audit attaches candidates to 63 of our 75 sites by facility name or municipality plus province. These are candidate identity links, not a public PHAC crosswalk. — [ECCC layer](https://maps-cartes.ec.gc.ca/arcgis/rest/services/DMS/Treatment_types/MapServer/1)
- Useful distinct named records include Fish Creek Wastewater Treatment Plant (facility 14277), Central Colchester (10763), Lancaster Lagoon WWTP in Saint John (7951), St. Stephen Lagoon (25115), Sudbury WWTP (9220), Halifax WWTF (20089), and Alberton lagoon (28003). Sackville has two candidate systems, while Victoria has multiple unsuitable or ambiguous city-name matches. — [ECCC queryable records](https://maps-cartes.ec.gc.ca/arcgis/rest/services/DMS/Treatment_types/MapServer/1)

### Inferences

- A discharge point can be downstream from a plant; it cannot be relabeled as the wastewater collection point. A future UI may display it only as a separately named infrastructure approximation with that distinction explicit.
- The best next steps are targeted verification for the small unresolved set, rather than geocoding all sites from scratch. Exact facility names are much stronger candidates than town-name equality.

### Gaps

- This audit has no public PHAC-ID-to-ECCC-facility-ID crosswalk. Candidate IDs are supporting evidence for follow-up, not verified replacements.

### Complete per-site result

All coordinates below are PHAC representative points. A dash indicates that no accepted geographic point is supplied. The JSON additionally includes the original source records and ECCC candidate coordinates, kinds and evidence links.

| Site | Province | Status | Latitude | Longitude | Match / source |
|---|---|---|---:|---:|---|
| Alberton | Prince Edward Island | source_error_review | — | — | [exact](https://health-infobase.canada.ca/src/json/wastewater/siteLoc.json) |
| Assiniboia | Saskatchewan | official_point | 49.63333333 | -105.9833333 | [exact](https://health-infobase.canada.ca/src/json/wastewater/siteLoc1.json) |
| Bathurst | New Brunswick | official_point | 47.62939502 | -65.66202408 | [exact](https://health-infobase.canada.ca/src/json/wastewater/siteLoc1.json) |
| Battery Point | Nova Scotia | official_point | 46.14966879 | -60.20271024 | [exact](https://health-infobase.canada.ca/src/json/wastewater/siteLoc.json) |
| Battleford | Saskatchewan | official_point | 52.73333333 | -108.3 | [exact](https://health-infobase.canada.ca/src/json/wastewater/siteLoc1.json) |
| Birch Hills | Saskatchewan | official_point | 52.98333 | -105.44417 | [exact](https://health-infobase.canada.ca/src/json/wastewater/siteLoc1.json) |
| Brandon | Manitoba | official_point | 49.84188026 | -99.88376254 | [exact](https://health-infobase.canada.ca/src/json/wastewater/siteLoc.json) |
| Bridgewater | Nova Scotia | official_point | 44.37273485 | -64.4975629 | [exact](https://health-infobase.canada.ca/src/json/wastewater/siteLoc.json) |
| Calgary Bonnybrook | Alberta | official_point | 51.01323 | -114.02507 | [exact](https://health-infobase.canada.ca/src/json/wastewater/siteLoc1.json) |
| Calgary Fish Creek | Alberta | unresolved | — | — | [no accepted match](https://health-infobase.canada.ca/src/json/wastewater/siteLoc1.json) |
| Calgary Pine Creek | Alberta | official_point | 50.86333 | -114.06424 | [exact](https://health-infobase.canada.ca/src/json/wastewater/siteLoc1.json) |
| Campbellton | New Brunswick | official_point | 48.00534597 | -66.65605733 | [exact](https://health-infobase.canada.ca/src/json/wastewater/siteLoc1.json) |
| Canora | Saskatchewan | official_point | 51.63333333 | -102.4333333 | [exact](https://health-infobase.canada.ca/src/json/wastewater/siteLoc.json) |
| Central Colchester | Nova Scotia | unresolved | — | — | [no accepted match](https://health-infobase.canada.ca/src/json/wastewater/siteLoc1.json) |
| City of Charlottetown and Town of Stratford | Prince Edward Island | official_point | 46.24626976 | -63.11204937 | [exact](https://health-infobase.canada.ca/src/json/wastewater/siteLoc1.json) |
| Dominion-Bridgeport | Nova Scotia | official_point | 46.21443195 | -59.99930135 | [exact](https://health-infobase.canada.ca/src/json/wastewater/siteLoc.json) |
| Edmonton Goldbar | Alberta | official_point | 53.56120813 | -113.4152164 | [exact](https://health-infobase.canada.ca/src/json/wastewater/siteLoc1.json) |
| Edmundston | New Brunswick | official_point | 47.368893 | -68.324768 | [exact](https://health-infobase.canada.ca/src/json/wastewater/siteLoc1.json) |
| Estevan | Saskatchewan | official_point | 49.13333333 | -102.9833333 | [exact](https://health-infobase.canada.ca/src/json/wastewater/siteLoc1.json) |
| Fredericton | New Brunswick | official_point | 45.95873132 | -66.61845226 | [exact](https://health-infobase.canada.ca/src/json/wastewater/siteLoc1.json) |
| Haines Junction | Yukon | official_point | 60.75922946 | -137.4966361 | [exact](https://health-infobase.canada.ca/src/json/wastewater/siteLoc.json) |
| Halifax Dartmouth | Nova Scotia | official_point | 44.65894242 | -63.55554841 | [exact](https://health-infobase.canada.ca/src/json/wastewater/siteLoc.json) |
| Halifax Halifax | Nova Scotia | source_error_review | — | — | [exact](https://health-infobase.canada.ca/src/json/wastewater/siteLoc1.json) |
| Halifax Millcove | Nova Scotia | official_point | 44.71622188 | -63.67281051 | [exact](https://health-infobase.canada.ca/src/json/wastewater/siteLoc.json) |
| Kingston Cataraqui Bay | Ontario | official_point | 44.21468 | -76.55152 | [exact](https://health-infobase.canada.ca/src/json/wastewater/siteLoc1.json) |
| La Ronge | Saskatchewan | official_point | 55.1 | -105.2833333 | [exact](https://health-infobase.canada.ca/src/json/wastewater/siteLoc1.json) |
| London Greenway North | Ontario | official_point | 42.97549 | -81.2794 | [exact](https://health-infobase.canada.ca/src/json/wastewater/siteLoc1.json) |
| London Greenway South | Ontario | official_point | 42.97549 | -81.2794 | [exact](https://health-infobase.canada.ca/src/json/wastewater/siteLoc1.json) |
| Lumsden | Saskatchewan | official_point | 50.64651 | -104.86765 | [exact](https://health-infobase.canada.ca/src/json/wastewater/siteLoc.json) |
| Maple Creek | Saskatchewan | official_point | 49.91666666 | -109.4833333 | [exact](https://health-infobase.canada.ca/src/json/wastewater/siteLoc1.json) |
| Meadow Lake | Saskatchewan | official_point | 54.13333333 | -108.4333333 | [exact](https://health-infobase.canada.ca/src/json/wastewater/siteLoc1.json) |
| Melville | Saskatchewan | official_point | 50.95 | -102.8 | [alias](https://health-infobase.canada.ca/src/json/wastewater/siteLoc.json) |
| Miramichi | New Brunswick | official_point | 47.00126927 | -65.56598217 | [exact](https://health-infobase.canada.ca/src/json/wastewater/siteLoc1.json) |
| Moncton | New Brunswick | official_point | 46.07661305 | -64.76780034 | [exact](https://health-infobase.canada.ca/src/json/wastewater/siteLoc1.json) |
| Montague | Prince Edward Island | official_point | 46.16831282 | -62.6516316 | [exact](https://health-infobase.canada.ca/src/json/wastewater/siteLoc.json) |
| Montreal North | Quebec | official_point | 45.68029695 | -73.52195901 | [exact](https://health-infobase.canada.ca/src/json/wastewater/siteLoc1.json) |
| Montreal South | Quebec | official_point | 45.67123753 | -73.52419468 | [exact](https://health-infobase.canada.ca/src/json/wastewater/siteLoc1.json) |
| Moose Jaw | Saskatchewan | official_point | 50.4 | -105.5333333 | [exact](https://health-infobase.canada.ca/src/json/wastewater/siteLoc1.json) |
| North Battleford | Saskatchewan | official_point | 52.76416144 | -108.3228436 | [exact](https://health-infobase.canada.ca/src/json/wastewater/siteLoc1.json) |
| Pasqua | Saskatchewan | official_point | 50.73648 | -103.99088 | [exact](https://health-infobase.canada.ca/src/json/wastewater/siteLoc.json) |
| Peel G.E. Booth | Ontario | official_point | 43.57 | -79.65 | [exact](https://health-infobase.canada.ca/src/json/wastewater/siteLoc1.json) |
| Prince Albert | Saskatchewan | official_point | 53.20684694 | -105.6908729 | [exact](https://health-infobase.canada.ca/src/json/wastewater/siteLoc1.json) |
| Regina | Saskatchewan | official_point | 50.4760421 | -104.7524946 | [exact](https://health-infobase.canada.ca/src/json/wastewater/siteLoc1.json) |
| Sackville | New Brunswick | unresolved | — | — | [no accepted match](https://health-infobase.canada.ca/src/json/wastewater/siteLoc1.json) |
| Saint John - Eastern Site | New Brunswick | official_point | 45.26255614 | -66.01988567 | [alias](https://health-infobase.canada.ca/src/json/wastewater/siteLoc1.json) |
| Saint John - Lancaster Site | New Brunswick | unresolved | — | — | [no accepted match](https://health-infobase.canada.ca/src/json/wastewater/siteLoc1.json) |
| Saskatoon | Saskatchewan | official_point | 52.18231392 | -106.6059578 | [exact](https://health-infobase.canada.ca/src/json/wastewater/siteLoc1.json) |
| Souris | Prince Edward Island | official_point | 46.35510121 | -62.2550395 | [exact](https://health-infobase.canada.ca/src/json/wastewater/siteLoc.json) |
| Southey | Saskatchewan | official_point | 50.93333333 | -104.5 | [exact](https://health-infobase.canada.ca/src/json/wastewater/siteLoc1.json) |
| St. John's | Newfoundland and Labrador | official_point | 47.55431323 | -52.71014409 | [exact](https://health-infobase.canada.ca/src/json/wastewater/siteLoc1.json) |
| St. Stephen | New Brunswick | unresolved | — | — | [no accepted match](https://health-infobase.canada.ca/src/json/wastewater/siteLoc1.json) |
| Sudbury | Ontario | unresolved | — | — | [no accepted match](https://health-infobase.canada.ca/src/json/wastewater/siteLoc1.json) |
| Summerside | Prince Edward Island | official_point | 46.39624377 | -63.81118734 | [exact](https://health-infobase.canada.ca/src/json/wastewater/siteLoc.json) |
| Swift Current | Saskatchewan | official_point | 50.30671 | -107.79045 | [exact](https://health-infobase.canada.ca/src/json/wastewater/siteLoc1.json) |
| Toronto Ashbridges Bay | Ontario | official_point | 43.65527819 | -79.32203944 | [exact](https://health-infobase.canada.ca/src/json/wastewater/siteLoc1.json) |
| Toronto Highland Creek | Ontario | official_point | 43.76688702 | -79.15070697 | [exact](https://health-infobase.canada.ca/src/json/wastewater/siteLoc.json) |
| Toronto Humber | Ontario | official_point | 43.63159283 | -79.48133388 | [exact](https://health-infobase.canada.ca/src/json/wastewater/siteLoc1.json) |
| Toronto North Toronto | Ontario | official_point | 43.69984854 | -79.35699482 | [exact](https://health-infobase.canada.ca/src/json/wastewater/siteLoc.json) |
| Trenton | Nova Scotia | official_point | 45.61085232 | -62.62853399 | [exact](https://health-infobase.canada.ca/src/json/wastewater/siteLoc.json) |
| Unity | Saskatchewan | official_point | 52.45 | -109.1666666 | [exact](https://health-infobase.canada.ca/src/json/wastewater/siteLoc.json) |
| Vancouver Annacis Island | British Columbia | official_point | 49.16539335 | -122.9505982 | [exact](https://health-infobase.canada.ca/src/json/wastewater/siteLoc1.json) |
| Vancouver Iona Island | British Columbia | official_point | 49.21739798 | -123.2018253 | [exact](https://health-infobase.canada.ca/src/json/wastewater/siteLoc1.json) |
| Vancouver Lions Gate | British Columbia | official_point | 49.31982154 | -123.1353431 | [exact](https://health-infobase.canada.ca/src/json/wastewater/siteLoc.json) |
| Vancouver Lulu Island | British Columbia | official_point | 49.11508279 | -123.1473075 | [exact](https://health-infobase.canada.ca/src/json/wastewater/siteLoc.json) |
| Vancouver Northwest Langley | British Columbia | official_point | 49.19023021 | -122.664767 | [exact](https://health-infobase.canada.ca/src/json/wastewater/siteLoc.json) |
| Victoria | British Columbia | unresolved | — | — | [no accepted match](https://health-infobase.canada.ca/src/json/wastewater/siteLoc1.json) |
| Watrous | Saskatchewan | official_point | 51.66666666 | -105.4666666 | [exact](https://health-infobase.canada.ca/src/json/wastewater/siteLoc.json) |
| Weyburn | Saskatchewan | official_point | 49.66666666 | -103.85 | [exact](https://health-infobase.canada.ca/src/json/wastewater/siteLoc1.json) |
| Whitehorse - Marwell | Yukon | source_error_review | — | — | [exact](https://health-infobase.canada.ca/src/json/wastewater/siteLoc1.json) |
| Winnipeg North End | Manitoba | official_point | 49.95086989 | -97.10555717 | [exact](https://health-infobase.canada.ca/src/json/wastewater/siteLoc1.json) |
| Winnipeg South End | Manitoba | official_point | 49.79545075 | -97.09696833 | [exact](https://health-infobase.canada.ca/src/json/wastewater/siteLoc1.json) |
| Winnipeg West End | Manitoba | official_point | 49.83537868 | -97.33299067 | [exact](https://health-infobase.canada.ca/src/json/wastewater/siteLoc.json) |
| Yarmouth | Nova Scotia | official_point | 43.83745 | -66.11738 | [exact](https://health-infobase.canada.ca/src/json/wastewater/siteLoc.json) |
| Yorkton | Saskatchewan | official_point | 51.21666666 | -102.4666666 | [exact](https://health-infobase.canada.ca/src/json/wastewater/siteLoc1.json) |
| Île-à-la-Crosse | Saskatchewan | official_point | 55.508861 | -107.986826 | [alias](https://health-infobase.canada.ca/src/json/wastewater/siteLoc.json) |

Reproduction: run `python research_notes/"Wastewater site location audit"/audit_canada_locations.py` from the repository root. Input snapshots, SHA-256 manifest and all 75 detailed records are saved alongside this report.
