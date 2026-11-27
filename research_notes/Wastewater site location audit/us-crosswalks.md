# US CDC NWSS location crosswalk investigation

## Can the existing anonymous CDC sites be assigned verified exact locations?

### Takeaway
No explicit authoritative identifier crosswalk was verified in this bounded investigation. The existing US records can be located to their reported counties; they cannot responsibly be assigned precise named-plant coordinates merely by matching counties or populations. This is a negative research result, not proof that every jurisdiction lacks a public crosswalk.

### Cited Findings
- The current CDC SARS-CoV-2 dataset uses a persistent arbitrary anonymous integer for `site`. Its geographic metadata describes county-level resolution; `county_fips` means the counties served, and `sample_location` distinguishes treatment-plant and upstream sampling. The live API metadata was also inspected. — [CDC dataset](https://data.cdc.gov/Public-Health-Surveillance/CDC-Wastewater-Data-for-SARS-CoV-2/j9g8-acpt), [machine-readable schema](https://data.cdc.gov/api/views/j9g8-acpt.json)
- The weekly WVAL dataset retains this anonymous site identifier and includes county names, population and contributing source; it does not establish a named-plant join in the inspected schema. — [CDC weekly dataset](https://data.cdc.gov/Public-Health-Surveillance/CDC-Wastewater-Viral-Activity-Level-for-SARS-CoV-2/atcp-73re)
- An archived January 31, 2024 CDC dashboard says map points were plotted within sampling ZIP codes, rather than at exact sampling locations; names and ZIP codes were withheld from the public data. It also explains that one sewershed can cross counties and several sewersheds can serve the same county. This is historical documentation, not a claim about today's map implementation. — [CDC archived dashboard, page 4](https://stacks.cdc.gov/view/cdc/147197/cdc_147197_DS1.pdf)
- CDC's public repository links analytics and jurisdiction scripts. The inspected WVAL documentation names internal `site_id` and `wwtp_name` fields but supplies a calculation workflow rather than a verified public anonymous-ID location lookup. — [CDC repository](https://github.com/CDCgov/NWSS), [jurisdiction script documentation](https://github.com/CDCgov/NWSS/blob/master/jurisdiction-scripts/WVAL%20Collaborative%20Script/README.md)

### Inferences
- A location discovered for a named utility is not sufficient evidence that it is a particular anonymous CDC integer. County/population coincidences and time-series resemblance should remain candidate links requiring verification.
- County-centroid map placement is defensible only when explicitly labeled an approximate county/service-area location. It does not locate a sampling point or prove which plant supplied the sample.
- Removing some sites from an active map must not change their identifiers or imply that they disappeared from the historical inventory.

### Gaps
- No verified exact CDC site matches were produced: `us-verified-locations.json` contains an empty `matches` list with provenance and scope of each investigated lead.
- Local accounting on October 4, 2026: `public/aggregates/sites.json` has **1,820 unique US site IDs**. The separate raw-data inventory researcher reports **1,828 unique US IDs**; these counts cover different data products and should not be conflated. The 1,820 map IDs are retained in the companion JSON for reproducibility.
- This did not manually inspect all 50 states and every utility. Washington's full dashboard page returned HTTP 403, so its downloadable schema was not verified. No organizations were contacted.

## Which public alternatives would improve geography, and can their IDs join CDC?

### Takeaway
California offers a strong source-specific alternative: named sewersheds with published approximate centroid coordinates and named measurements. WastewaterSCAN also exposes named locations. Neither inspected source supplied a verified crosswalk to the anonymous integers used in this dashboard.

### Cited Findings
- CDPH's official dashboard source repository publishes **123 named sewershed centroid rows**, with columns `sewershed`, `lat`, and `lng`. Its README explicitly identifies these as approximate sewershed locations and says that sewershed boundary polygons are excluded from this public repository. Example keys include `Chico_WPCP` and `OrovilleSC`. — [centroid CSV](https://raw.githubusercontent.com/calsuwers/public_dashboard_v2/main/shape_file/CA_all_sewersheds_centroids.csv), [CDPH README](https://github.com/calsuwers/public_dashboard_v2/blob/main/README.md)
- The inspected CDPH metrics CSV has `wwtp_name` and `Label_Name`; these are named keys rather than the CDC anonymous integers. — [metrics CSV](https://raw.githubusercontent.com/calsuwers/public_dashboard_v2/main/data/saveReportMetricsRPHO/saveReportMetrics.csv)
- California's public raw measurement CSV includes `wwtp_name`, `zipcode`, `epaid`, `site_id`, and `epa_registry_id`. The first observed record pairs `IEUA_RP1_Ontario` with local site ID `06071-002-01-00-00`, rather than a CDC anonymous integer. Only the header and first observation were inspected, so this establishes a different identifier example, not an exhaustive census of CA identifier formats. — [official download](https://data.chhs.ca.gov/dataset/a6ca879a-6014-4b72-9ea6-07ef8b87ae83/resource/2742b824-3736-4292-90a9-7fad98e94c06/download/wastewatersurveillancecalifornia.csv), [dataset landing page](https://lab.data.ca.gov/dataset/cdph-wastewater-surveillance-data-california)
- WastewaterSCAN's dashboard documentation identifies named locations (for example Sacramento, San Jose, and individual San Francisco locations). Its documentation does not establish a CDC integer crosswalk in the inspected material. Database reuse has its own attribution/license and research-use conditions; this audit did not bulk reuse its measurement data. — [WastewaterSCAN documentation](https://data.wastewaterscan.org/about/)
- Public NCBI metadata also uses provider identifiers: the inspected Washington record has `WA0023949`, while a New York record has `NY081026158A`. Neither identifier is the anonymous CDC integer, and no explicit linkage was found in these records. This investigation used location metadata only. — [Washington metadata](https://www.ncbi.nlm.nih.gov/biosample/SAMN52377175), [New York metadata](https://www.ncbi.nlm.nih.gov/biosample/SAMN41396432)

### Inferences
- Ingesting named California data under its own stable source IDs would permit documented approximate sewershed placement without inventing a CDC ID match. Its 123 centroids are potential geographic records, not 123 proven matches to our CDC rows.
- A reliable future merge should require an agency-published crosswalk, explicit common ID, or direct agency confirmation. The CDC/CA/provider identifier namespaces should remain separate until that evidence exists.

### Gaps
- No named US location was promoted to verified exact status. No app/ingestion change was made.
- EPA identifiers in California data may support future authoritative facility geocoding, but that join was not performed; a plant's coordinates and its sewershed centroid are different geographic objects.
- Exact sampling coordinates may be unavailable even after a plant is identified, particularly for upstream observations or changing collection points.
