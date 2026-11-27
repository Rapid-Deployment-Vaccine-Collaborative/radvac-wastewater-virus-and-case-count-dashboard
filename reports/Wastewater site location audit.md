# Research recovers wastewater sites’ documented geography

**We can recover evidence-backed map positions for most site IDs, but we cannot establish the precise sampling location of every site.** This October 4, 2026 audit covers all **2,038 distinct IDs** in the dashboard’s raw data. It supplies **2,008 usable geographic representations**: 135 published New Zealand site points, 65 Canadian official representative points, and 1,808 US county-based approximations. Another **30 records remain unresolved or held for source errors**. These categories have different geographic precision; the audit independently verified no exact sampling-port coordinates. Every ID, accepted coordinate, unresolved record, and source is preserved in the [complete machine-readable audit](/home/dan/Dropbox/PROJECTS/the-best-wastewater-virus-dashboard/reports/wastewater-site-location-audit.json). **The dashboard and its artificial marker placements have not been changed.**

## The full inventory contains 131 IDs absent from the map

The existing map contains **1,907 distinct IDs**, whereas the raw data contains 2,038. The difference is 123 historical New Zealand IDs and eight US territory IDs. Counts refer to surveillance identifiers, not necessarily separate facilities: multiple sampling streams can share a facility or coordinate. The existing 3,395 map records include repeated IDs for different pathogens. These figures come from the complete local raw-data inventory, retained in the [merged audit](/home/dan/Dropbox/PROJECTS/the-best-wastewater-virus-dashboard/reports/wastewater-site-location-audit.json).

| Country | Raw IDs | Existing map IDs | Accepted geographic representations | Held or unresolved |
|---|---:|---:|---|---:|
| New Zealand | 135 | 12 | 135 published site points | 0 |
| Canada | 75 | 75 | 65 official representative points | 10 |
| United States | 1,828 | 1,820 | 1,689 county points; 119 multi-county means | 20 |
| **Total** | **2,038** | **1,907** | **2,008** | **30** |

## New Zealand’s archive restores 123 missing site locations

**All 135 New Zealand IDs match official ESR coordinate records directly by site identifier.** The latest metadata contains only 12 sites; its March 20, 2025 revision supplies their points. The October 31, 2024 revision supplies the latest valid rows for the other 123. These are published historical site positions with immutable source references, rather than positions inferred from place names. Historical sites should retain their last observation dates rather than appear automatically active. ([2025 ESR metadata](https://github.com/ESR-NZ/covid_in_wastewater/blob/55bdc006d016e418ddd7e782cfcb701a2485aca0/data/sites.csv), [2024 ESR metadata](https://github.com/ESR-NZ/covid_in_wastewater/blob/5475daa1d76168fffa26a3ae3b6d7d7a2fd2c79b/data/sites.csv))

Four IDs have tiny historical longitude differences of 0.000001–0.000002 degrees; those variants are preserved and do not establish substantive relocation. Auckland Central and Western share one published coordinate. Survey accuracy and exact sampling points remain unverified. A future map should preserve genuine overlaps and offer a list or explicitly described display offset. ([Per-site evidence](</home/dan/Dropbox/PROJECTS/the-best-wastewater-virus-dashboard/research_notes/Wastewater site location audit/nz-locations.json>))

## Canada provides 65 usable points and three source errors

Two public PHAC location files produce **65 direct identity matches and three accepted aliases**. After holding three erroneous or conflicting source records, **65 of 75 Canadian IDs have usable official representative coordinates**. Many include facility names or addresses; others have coarse community coordinates. An exact identity match does not establish exact coordinate accuracy. ([Current PHAC metadata](https://health-infobase.canada.ca/src/json/wastewater/siteLoc1.json), [Alternate PHAC metadata](https://health-infobase.canada.ca/src/json/wastewater/siteLoc.json))

The held records are **Whitehorse–Marwell**, whose longitude has a positive sign; **Halifax Halifax**, associated with Herring Cove rather than Halifax’s separately identified facility; and **Alberton**, associated with an O’Leary government office. Original values are retained without silent corrections. Seven IDs remain unmatched: Calgary Fish Creek, Central Colchester, Sackville, Saint John–Lancaster, St. Stephen, Sudbury, and Victoria. ([PHAC metadata](https://health-infobase.canada.ca/src/json/wastewater/siteLoc.json), [Marwell source](https://health-infobase.canada.ca/src/json/wastewater/siteLoc1.json), [Halifax facility notice](https://www.halifaxwater.ca/notice/fairview-and-halifax-area-wastewater-system-maintenance-1), [O’Leary office](https://www.princeedwardisland.ca/en/building/access-pei-oleary?wbdisable=true))

ECCC infrastructure records offer candidates for nine of these ten cases, but describe **final discharge points** and lack a verified PHAC-ID crosswalk. They remain separate candidate evidence, not replacement sampling coordinates. ([ECCC location layer](https://maps-cartes.ec.gc.ca/arcgis/rest/services/DMS/Treatment_types/MapServer/1))

## US county geography does not identify anonymous facilities

CDC publishes anonymous site integers and counties served. **No authoritative anonymous-ID-to-named-facility crosswalk was verified in the investigated sources.** This bounded investigation did not inspect every state and utility or establish that no crosswalk exists anywhere. County, population, or nearby-plant similarities alone cannot justify assigning a facility to a CDC ID. ([CDC schema](https://data.cdc.gov/api/views/j9g8-acpt.json), [US investigation](</home/dan/Dropbox/PROJECTS/the-best-wastewater-virus-dashboard/research_notes/Wastewater site location audit/us-crosswalks.md>))

The audit matched reported county names to Census geography for **1,808 IDs**. Single-county records use Census internal points; 119 multi-county records use unweighted means of those points. **These are administrative-area representatives, not facility locations or sewershed centroids.** Twenty records remain unresolved because of missing counties, territory coverage, retired Bedford City references, or apparent interstate county lists. ([Census geography](https://www.census.gov/geographies/reference-files/time-series/geo/gazetteer-files.2025.html), [Per-ID results](/home/dan/Dropbox/PROJECTS/the-best-wastewater-virus-dashboard/reports/wastewater-site-location-audit.json))

California publishes 123 named approximate sewershed centroids, but the inspected data did not establish their linkage to these CDC integers. They could support a separately identified source; they cannot be counted as recovered CDC locations. ([Official centroid file](https://raw.githubusercontent.com/calsuwers/public_dashboard_v2/main/shape_file/CA_all_sewersheds_centroids.csv))

## Implementation should expose the evidence behind each dot

The research supports replacing artificial regional layouts with labeled published points and county representatives, while keeping unresolved records visible in an accompanying list. Equal-sized circles can still represent individual IDs, but tooltips should state the location type and source, and shared coordinates need an overlap interaction. Further precision depends chiefly on authoritative CDC identifier crosswalks and targeted confirmation of the small Canadian problem set. The saved JSON preserves that distinction and supports implementation without inventing coordinates.
