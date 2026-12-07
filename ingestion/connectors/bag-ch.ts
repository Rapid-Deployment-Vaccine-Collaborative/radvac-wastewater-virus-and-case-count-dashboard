import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import type { Connector } from "./types";
import { canonicalize } from "./types";

// Switzerland (and Liechtenstein) — two sources, both reported as gene copies per day per
// 100,000 people (concentration × daily inflow ÷ population served, so flow-normalized).
//
// 1. Federal Office of Public Health (BAG/FOPH) — respiratory-virus wastewater monitoring,
//    run with Eawag. `RESPVIRUSES_wastewater` export: one row per plant × day × virus on a
//    daily grid (value NA on days without a sample). 11 plants (one per canton, plus
//    Liechtenstein's), 2022-02 → present: SARS-CoV-2, influenza A, influenza B, RSV.
//    Open use with attribution (opendata.swiss "terms_by"). Values below the limit of
//    quantification are published (flag `belowLoq`) and kept.
// 2. Kanton Basel-Stadt open data (data.bs.ch, dataset 100187), CC BY 4.0: SARS-CoV-2 at
//    ARA Basel measured by the cantonal laboratory, an independent series from the federal
//    one at the same plant (the federal program switched to Eawag's own analysis in 2023).
//
// Neither file has coordinates; plant locations are in the table below.
// The BAG endpoint answers HEAD requests with 404, which DuckDB's httpfs sends first, so
// the file is downloaded with fetch into a temp file and read from there.

const BAG_CSV = "https://www.idd.bag.admin.ch/api/v1/export/latest/RESPVIRUSES_wastewater/csv";
const BAG_PROVENANCE = "https://opendata.swiss/en/dataset/covid19-abteilung-uebertragbare-krankheiten";
const BS_CSV = "https://data.bs.ch/api/explore/v2.1/catalog/datasets/100187/exports/csv?delimiter=%3B";
const BS_PROVENANCE = "https://data.bs.ch/explore/dataset/100187/";

export interface ChPlant {
  name: string;
  canton: string; // admin1
  country: "CH" | "LI";
  lat: number;
  lon: number;
}

/** BAG `georegion2` plant key → display name, canton and approximate plant location. */
export const CH_PLANTS: Record<string, ChPlant> = {
  aire: { name: "STEP d'Aïre (Geneva)", canton: "Geneva", country: "CH", lat: 46.2, lon: 6.098 },
  altenrhein: { name: "ARA Altenrhein", canton: "St. Gallen", country: "CH", lat: 47.487, lon: 9.552 },
  basel: { name: "ARA Basel", canton: "Basel-Stadt", country: "CH", lat: 47.585, lon: 7.597 },
  buholz: { name: "ARA Buholz (Lucerne)", canton: "Lucerne", country: "CH", lat: 47.067, lon: 8.289 },
  chur: { name: "ARA Chur", canton: "Graubünden", country: "CH", lat: 46.862, lon: 9.506 },
  laupen: { name: "ARA Sensetal (Laupen)", canton: "Bern", country: "CH", lat: 46.904, lon: 7.236 },
  lausanne: { name: "STEP Vidy (Lausanne)", canton: "Vaud", country: "CH", lat: 46.519, lon: 6.592 },
  liechtenstein: { name: "ARA Bendern", canton: "Liechtenstein", country: "LI", lat: 47.212, lon: 9.505 },
  lugano: { name: "IDA Bioggio (Lugano)", canton: "Ticino", country: "CH", lat: 46.013, lon: 8.913 },
  neuchatel: { name: "STEP Neuchâtel", canton: "Neuchâtel", country: "CH", lat: 46.987, lon: 6.935 },
  werdhoelzli: { name: "ARA Werdhölzli (Zurich)", canton: "Zurich", country: "CH", lat: 47.398, lon: 8.481 },
};

const sql = (s: string) => `'${s.replace(/'/g, "''")}'`;
const UNIT = "gene copies/day per 100,000 people";

/** File locations are overridable so tests can run the same SQL on local fixtures. */
export function bagSelect(retrievedAt: string, csv = BAG_CSV): string {
  const plants = Object.entries(CH_PLANTS)
    .map(([k, p]) => `(${[k, p.name, p.canton, p.country].map(sql).join(", ")}, ${p.lat}, ${p.lon})`)
    .join(", ");
  return canonicalize(`
    WITH plants AS (
      SELECT * FROM (VALUES ${plants}) AS t(plant_key, name, canton, country, lat, lon)
    )
    SELECT
      'bag_ch'                                    AS source_id,
      'bag_ch:' || r.georegion2                   AS site_id,
      coalesce(p.name, r.georegion2)              AS site_name,
      coalesce(p.country, CASE WHEN r.georegion1 = 'FL' THEN 'LI' ELSE 'CH' END) AS country,
      coalesce(p.canton, r.georegion1)            AS admin1,
      NULL                                        AS admin2,
      p.lat                                       AS lat,
      p.lon                                       AS lon,
      TRY_CAST(r.pop AS DOUBLE)                   AS population_served,
      CASE r.valueCategory
        WHEN 'sars-cov-2' THEN 'sars_cov_2'
        WHEN 'influenza_a' THEN 'influenza_a'
        WHEN 'influenza_b' THEN 'influenza_b'
        WHEN 'respiratory_syncytial_virus' THEN 'rsv'
      END                                         AS pathogen,
      TRY_CAST(r.temporal AS DATE)                AS sample_date,
      TRY_CAST(r.value AS DOUBLE)                 AS value_raw,
      '${UNIT}'                                   AS unit_raw,
      'copies_per_capita'                         AS metric_type,
      true                                        AS flow_normalized,
      false                                       AS pmmov_normalized,
      '${BAG_PROVENANCE}'                         AS provenance_url,
      TIMESTAMP '${retrievedAt}'                  AS retrieved_at
    FROM read_csv('${csv}', header = true, all_varchar = true, nullstr = 'NA') r
    LEFT JOIN plants p ON r.georegion2 = p.plant_key
    WHERE r.temporal_type = 'date' AND r.georegion2_type = 'wastewater_treatment_plant'
      AND TRY_CAST(r.value AS DOUBLE) IS NOT NULL
      AND r.valueCategory IN ('sars-cov-2', 'influenza_a', 'influenza_b', 'respiratory_syncytial_virus')
  `);
}

export function baselSelect(retrievedAt: string, csv = BS_CSV): string {
  const p = CH_PLANTS.basel;
  return canonicalize(`
    SELECT
      'bag_ch'                                    AS source_id,
      'bag_ch:basel_kl_bs'                        AS site_id,
      'ARA Basel (Basel-Stadt cantonal lab)'      AS site_name,
      'CH'                                        AS country,
      'Basel-Stadt'                               AS admin1,
      NULL                                        AS admin2,
      ${p.lat}                                    AS lat,
      ${p.lon}                                    AS lon,
      NULL                                        AS population_served,
      'sars_cov_2'                                AS pathogen,
      TRY_CAST(datum AS DATE)                     AS sample_date,
      TRY_CAST(sc2_pro100000 AS DOUBLE)           AS value_raw,
      '${UNIT}'                                   AS unit_raw,
      'copies_per_capita'                         AS metric_type,
      true                                        AS flow_normalized,
      false                                       AS pmmov_normalized,
      '${BS_PROVENANCE}'                          AS provenance_url,
      TIMESTAMP '${retrievedAt}'                  AS retrieved_at
    FROM read_csv('${csv}', delim = ';', header = true, all_varchar = true)
    WHERE TRY_CAST(sc2_pro100000 AS DOUBLE) IS NOT NULL
  `);
}

async function downloadBag(): Promise<string> {
  const res = await fetch(BAG_CSV, { signal: AbortSignal.timeout(300_000) });
  if (!res.ok) throw new Error(`BAG wastewater CSV: HTTP ${res.status}`);
  const file = path.join(await mkdtemp(path.join(tmpdir(), "bag-ch-")), "wastewater.csv");
  await writeFile(file, Buffer.from(await res.arrayBuffer()));
  return file;
}

export const bagCh: Connector = {
  id: "bag_ch",
  async selects(retrievedAt: string) {
    return [bagSelect(retrievedAt, await downloadBag()), baselSelect(retrievedAt)];
  },
};
