import type { Connector } from "./types";
import { canonicalize } from "./types";

// RIVM — Dutch National SARS-CoV-2 Sewage Surveillance (CSV, CC BY 4.0).
// One row per 24-hour influent sample per treatment plant (RWZI/AWZI), 2020-03→present.
// The only published value is RNA_flow_per_100000: SARS-CoV-2 RNA particles per 100,000
// inhabitants per day (concentration × daily flow ÷ population). Zeros are non-detects.
// Since 2025-07 RIVM samples ~40% of plants once a week and refreshes the file weekly.
// Metadata: https://data.rivm.nl/meta/srv/eng/catalog.search#/metadata/a2960b68-9d3f-4dc3-9485-600570cd52b9
//
// RIVM publishes no plant coordinates. Plants are placed with Rijkswaterstaat's Urban
// Waste Water Directive register on PDOK (CC0), whose uwwcode is "NL" + the same plant
// code zero-padded to five digits, and which carries lat/lon and the NUTS-3 region. The
// first four characters of the NUTS code are the province (NUTS-2). Plants missing from
// the register keep their measurements (national series) but get no province or marker.

const CSV = "https://data.rivm.nl/covid-19/COVID-19_rioolwaterdata.csv";
const PLANTS =
  "https://api.pdok.nl/rws/richtlijn-stedelijk-afvalwater/ogc/v1/collections/rsa_rwzi/items?f=json&limit=1000";

/** NUTS-2 code → province, as coded in the plant register (NUTS 2016/2021). */
export const NL_PROVINCE_BY_NUTS2: Record<string, string> = {
  NL11: "Groningen",
  NL12: "Friesland",
  NL13: "Drenthe",
  NL21: "Overijssel",
  NL22: "Gelderland",
  NL23: "Flevoland",
  NL31: "Utrecht",
  NL32: "Noord-Holland",
  NL33: "Zuid-Holland",
  NL34: "Zeeland",
  NL41: "Noord-Brabant",
  NL42: "Limburg",
};

/** One treatment plant from the register, keyed by RIVM's numeric plant code. */
export interface NlPlant {
  code: number;
  lat: number;
  lon: number;
  province: string | null;
}

interface RegisterFeature {
  properties?: {
    uwwcode?: unknown;
    uwwlatitude?: unknown;
    uwwlongitude?: unknown;
    uwwnuts?: unknown;
  };
}

/** Parse the register's GeoJSON features; rows without a usable code or position are dropped. */
export function parsePlants(features: RegisterFeature[]): NlPlant[] {
  const plants: NlPlant[] = [];
  for (const f of features) {
    const p = f.properties ?? {};
    const m = /^NL(\d+)$/.exec(String(p.uwwcode ?? ""));
    const lat = Number(p.uwwlatitude);
    const lon = Number(p.uwwlongitude);
    // Reject (0,0) and anything outside the Netherlands rather than misplace a marker.
    if (!m || !(lat > 50 && lat < 54 && lon > 3 && lon < 8)) continue;
    const nuts2 = String(p.uwwnuts ?? "").slice(0, 4);
    plants.push({
      code: Number(m[1]),
      lat,
      lon,
      province: NL_PROVINCE_BY_NUTS2[nuts2] ?? null,
    });
  }
  return plants;
}

// DuckDB's httpfs opens remote files with a HEAD request, which the PDOK OGC API answers
// with 404, so the register (≈320 small rows) is fetched here and inlined as VALUES.
async function fetchPlants(): Promise<NlPlant[]> {
  const res = await fetch(PLANTS, { signal: AbortSignal.timeout(120_000) });
  if (!res.ok) throw new Error(`RWZI register: HTTP ${res.status} from ${PLANTS}`);
  const body = (await res.json()) as { features?: RegisterFeature[] };
  const plants = parsePlants(body.features ?? []);
  if (!plants.length) throw new Error(`RWZI register returned no usable plants: ${PLANTS}`);
  return plants;
}

/** `csv` is overridable so tests can run the same SQL on a local fixture. */
export function rivmSelect(retrievedAt: string, plants: NlPlant[], csv = CSV): string {
  const values = plants
    .map(
      (p) =>
        `(${p.code}, ${p.lat}, ${p.lon}, ${p.province ? `'${p.province}'` : "NULL"})`,
    )
    .join(",\n        ");
  return canonicalize(`
    WITH p AS (
      SELECT * FROM (VALUES
        ${values}
      ) AS t(code, lat, lon, province)
    )
    SELECT
      'rivm_nl'                                     AS source_id,
      'rivm_nl:' || s."RWZI_AWZI_code"              AS site_id,
      s."RWZI_AWZI_name"                            AS site_name,
      'NL'                                          AS country,
      p.province                                    AS admin1,
      NULL                                          AS admin2,
      p.lat                                         AS lat,
      p.lon                                         AS lon,
      NULL                                          AS population_served,
      'sars_cov_2'                                  AS pathogen,
      s."Date_measurement"                          AS sample_date,
      s."RNA_flow_per_100000"                       AS value_raw,
      'RNA particles/100,000 people/day'            AS unit_raw,
      'copies_per_capita'                           AS metric_type,
      true                                          AS flow_normalized,
      false                                         AS pmmov_normalized,
      '${CSV}'                                      AS provenance_url,
      TIMESTAMP '${retrievedAt}'                    AS retrieved_at
    FROM read_csv('${csv}', delim = ';', header = true, all_varchar = true) s
    LEFT JOIN p ON TRY_CAST(s."RWZI_AWZI_code" AS INTEGER) = p.code
    WHERE nullif(trim(s."RWZI_AWZI_code"), '') IS NOT NULL
  `);
}

export const rivmNl: Connector = {
  id: "rivm_nl",
  async selects(retrievedAt: string) {
    return [rivmSelect(retrievedAt, await fetchPlants())];
  },
};
