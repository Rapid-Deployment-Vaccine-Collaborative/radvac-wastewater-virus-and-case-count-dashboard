import type { Connector } from "./types";
import { canonicalize } from "./types";

// Sciensano — national wastewater-based epidemiological surveillance (Belgium), served by
// the federal geoportal as a WFS (data.geo.be/ws/sciensano), CC BY-NC-SA 4.0.
// One row per PCR replicate: plant × sample × target gene × replicate. About 45 plants
// (Flanders, Wallonia, Brussels); SARS-CoV-2 since 2020, influenza A/B and RSV A/B since 2024.
// Weekly 24 h composite samples (twice weekly in earlier years).
//
// Value: gene copies/mL as published, ×1000 → gene copies/L, not normalized for flow or
// PMMoV. Per plant and sampling day we average replicates (and, for SARS-CoV-2, the E and
// N genes, as Sciensano does). RSV is the sum of the RSV A and RSV B means. Rows in PCR
// cycle-threshold units (early, unquantified 2020-21 samples) and rows Sciensano flags
// "Quality concerns" are dropped.
//
// Coordinates come with each row (requested in EPSG:4326). Population served comes from
// the catchment-area layer, joined on the catchment polygon version the row was sampled in.

const WFS = "https://data.geo.be/ws/sciensano/wfs";
const layer = (name: string) =>
  `${WFS}?service=WFS&version=2.0.0&request=GetFeature&typeNames=sciensano:${name}` +
  `&outputFormat=csv&srsName=EPSG:4326`;
const PROVENANCE = "https://www.geo.be/catalog/details/002a8732-18f7-4537-8572-9efcbefb2a96";

export interface BeLayers {
  covid: string;
  influenza: string;
  rsv: string;
  catchments: string;
}

const LAYERS: BeLayers = {
  covid: layer("wastewatertreatmentplantscovid"),
  influenza: layer("wastewatertreatmentplantsinfluenza"),
  rsv: layer("wastewatertreatmentplantsrsv"),
  catchments:
    `${WFS}?service=WFS&version=2.0.0&request=GetFeature` +
    `&typeNames=sciensano:wastewatercatchmentareas&outputFormat=csv` +
    `&propertyName=polygonID,siteID,popServ`,
};

/** Region from the plant id prefix (Aquafin / SPGE / Brussels operators). */
const REGION_SQL = `CASE
  WHEN starts_with(siteID, 'BE_F_') THEN 'Flanders'
  WHEN starts_with(siteID, 'BERW') THEN 'Wallonia'
  WHEN starts_with(siteID, 'BEBRU') THEN 'Brussels'
END`;

/** Layer URLs are overridable so tests can run the same SQL on local fixtures. */
export function sciensanoSelect(retrievedAt: string, files: BeLayers = LAYERS): string {
  const read = (f: string) => `read_csv('${f}', header = true, all_varchar = true)`;
  return canonicalize(`
    WITH raw AS (
      SELECT siteID, siteName, polygonID, geom, collDTStart, measure, value, unit, quality
      FROM ${read(files.covid)}
      UNION ALL BY NAME
      SELECT siteID, siteName, polygonID, geom, collDTStart, measure, value, unit, quality
      FROM ${read(files.influenza)}
      UNION ALL BY NAME
      SELECT siteID, siteName, polygonID, geom, collDTStart, measure, value, unit, quality
      FROM ${read(files.rsv)}
    ),
    clean AS (
      SELECT siteID, siteName, polygonID,
        TRY_CAST(regexp_extract(geom, 'POINT \\(([-0-9.]+) ([-0-9.]+)\\)', 1) AS DOUBLE) AS lon,
        TRY_CAST(regexp_extract(geom, 'POINT \\(([-0-9.]+) ([-0-9.]+)\\)', 2) AS DOUBLE) AS lat,
        TRY_CAST(substr(collDTStart, 1, 10) AS DATE) AS d,
        CASE
          WHEN measure LIKE 'SARS-CoV-2%' THEN 'sars_cov_2'
          WHEN measure = 'Influenza virus type A' THEN 'influenza_a'
          WHEN measure = 'Influenza virus type B' THEN 'influenza_b'
          WHEN measure LIKE 'Human respiratory syncytial virus type%' THEN 'rsv'
        END AS pathogen,
        measure,
        TRY_CAST(value AS DOUBLE) * 1000 AS gc_per_l
      FROM raw
      WHERE unit = 'Gene copy per millilitre' AND quality = 'No quality concern'
    ),
    -- Mean of replicates per plant × day × target.
    per_target AS (
      SELECT siteID, d, pathogen, measure,
        any_value(siteName) AS siteName, max(polygonID) AS polygonID,
        any_value(lat) AS lat, any_value(lon) AS lon, avg(gc_per_l) AS v
      FROM clean
      WHERE pathogen IS NOT NULL AND gc_per_l IS NOT NULL AND d IS NOT NULL
      GROUP BY siteID, d, pathogen, measure
    ),
    -- SARS-CoV-2: mean of genes. RSV: A + B (only when both subtypes were measured).
    per_day AS (
      SELECT siteID, d, pathogen,
        any_value(siteName) AS siteName, max(polygonID) AS polygonID,
        any_value(lat) AS lat, any_value(lon) AS lon,
        CASE WHEN pathogen = 'rsv' THEN sum(v) ELSE avg(v) END AS v,
        count(*) AS n_targets
      FROM per_target GROUP BY siteID, d, pathogen
    ),
    pop AS (
      SELECT polygonID, TRY_CAST(popServ AS DOUBLE) AS popServ FROM ${read(files.catchments)}
    )
    SELECT
      'sciensano_be'                       AS source_id,
      'sciensano_be:' || siteID            AS site_id,
      siteName                             AS site_name,
      'BE'                                 AS country,
      ${REGION_SQL}                        AS admin1,
      NULL                                 AS admin2,
      lat                                  AS lat,
      lon                                  AS lon,
      pop.popServ                          AS population_served,
      pathogen                             AS pathogen,
      d                                    AS sample_date,
      v                                    AS value_raw,
      'gene copies/L'                      AS unit_raw,
      'concentration'                      AS metric_type,
      false                                AS flow_normalized,
      false                                AS pmmov_normalized,
      '${PROVENANCE}'                      AS provenance_url,
      TIMESTAMP '${retrievedAt}'           AS retrieved_at
    FROM per_day LEFT JOIN pop USING (polygonID)
    WHERE pathogen <> 'rsv' OR n_targets = 2
  `);
}

export const sciensanoBe: Connector = {
  id: "sciensano_be",
  selects(retrievedAt: string) {
    return [sciensanoSelect(retrievedAt)];
  },
};
