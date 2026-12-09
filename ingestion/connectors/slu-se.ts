import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import type { Connector } from "./types";
import { canonicalize } from "./types";

// Sweden — SLU (Swedish University of Agricultural Sciences), SEEC group: wastewater
// surveillance of SARS-CoV-2, influenza A/B and RSV, published on the Swedish Pathogens
// Portal (pathogens.se) and recorded at https://doi.org/10.17044/scilifelab.14256317.
// CC BY 4.0. Data are preliminary and may be revised; we re-read the full file each run.
//
// One row per sample × target. 24 h flow-proportional composite samples, taken on Mondays
// (Uppsala: weekly composite), at ~19 treatment plants, 2023-09 → present. We use
// `copies_day_inhabitant`: gene copies per day per connected inhabitant (concentration ×
// flow ÷ population), so flow-normalized. "Invalid sample" rows and NA values are dropped;
// negative samples are kept as 0 (non-detects), like the other sources.
// SLU changed its processing method from week 36 of 2026, which may shift values.
//
// The CSV's file name changes with each upload (/media/dashboard_data/data_<date>_<id>.csv),
// so we find the current link on the dashboard's overview page, then download it to a temp
// file (DuckDB reads it from there).

const PAGE = "https://www.pathogens.se/dashboards/slu-wastewater/";
const PROVENANCE = "https://doi.org/10.17044/scilifelab.14256317";
const UNIT = "copies/person/day";

export interface SePlant {
  name: string;
  county: string; // admin1 (län)
  lat: number;
  lon: number;
}

/** SLU `city` key → display name, county and approximate treatment-plant location. */
export const SE_PLANTS: Record<string, SePlant> = {
  Gavle: { name: "Gävle (Duvbacken)", county: "Gävleborg", lat: 60.672, lon: 17.19 },
  Goteborg: { name: "Göteborg (Ryaverket)", county: "Västra Götaland", lat: 57.694, lon: 11.9 },
  Helsingborg: { name: "Helsingborg (Öresundsverket)", county: "Skåne", lat: 56.02, lon: 12.7 },
  Jonkoping: { name: "Jönköping (Simsholmen)", county: "Jönköping", lat: 57.776, lon: 14.13 },
  Kalmar: { name: "Kalmar (Kalmar reningsverk)", county: "Kalmar", lat: 56.66, lon: 16.34 },
  Karlstad: { name: "Karlstad (Sjöstadsverket)", county: "Värmland", lat: 59.37, lon: 13.47 },
  Linkoping: { name: "Linköping (Nykvarnsverket)", county: "Östergötland", lat: 58.42, lon: 15.64 },
  Lulea: { name: "Luleå (Uddebo)", county: "Norrbotten", lat: 65.6, lon: 22.12 },
  Malmo: { name: "Malmö (Sjölunda)", county: "Skåne", lat: 55.62, lon: 13.0 },
  Orebro: { name: "Örebro (Skebäck)", county: "Örebro", lat: 59.28, lon: 15.27 },
  Ostersund: { name: "Östersund (Göviken)", county: "Jämtland", lat: 63.18, lon: 14.63 },
  Osthammar: { name: "Östhammar", county: "Uppsala", lat: 60.26, lon: 18.37 },
  "Stockholm-Bromma": { name: "Stockholm (Bromma)", county: "Stockholm", lat: 59.35, lon: 17.92 },
  "Stockholm-Grodinge": { name: "Stockholm (Grödinge / Himmerfjärdsverket)", county: "Stockholm", lat: 59.08, lon: 17.75 },
  "Stockholm-Henriksdal": { name: "Stockholm (Henriksdal)", county: "Stockholm", lat: 59.31, lon: 18.1 },
  "Stockholm-Kappala": { name: "Stockholm (Käppala, Lidingö)", county: "Stockholm", lat: 59.36, lon: 18.22 },
  Umea: { name: "Umeå (Ön)", county: "Västerbotten", lat: 63.81, lon: 20.27 },
  Uppsala: { name: "Uppsala (Kungsängsverket)", county: "Uppsala", lat: 59.83, lon: 17.67 },
  Vasteras: { name: "Västerås (Kungsängsverket)", county: "Västmanland", lat: 59.6, lon: 16.57 },
};

const sql = (s: string) => `'${s.replace(/'/g, "''")}'`;

/** The file location is overridable so tests can run the same SQL on a local fixture. */
export function sluSelect(retrievedAt: string, csv: string): string {
  const plants = Object.entries(SE_PLANTS)
    .map(([k, p]) => `(${[k, p.name, p.county].map(sql).join(", ")}, ${p.lat}, ${p.lon})`)
    .join(", ");
  return canonicalize(`
    WITH plants AS (
      SELECT * FROM (VALUES ${plants}) AS t(city_key, name, county, lat, lon)
    )
    SELECT
      'slu_se'                                    AS source_id,
      'slu_se:' || lower(r.city)                  AS site_id,
      coalesce(p.name, r.city)                    AS site_name,
      'SE'                                        AS country,
      coalesce(p.county, r.city)                  AS admin1,
      NULL                                        AS admin2,
      p.lat                                       AS lat,
      p.lon                                       AS lon,
      TRY_CAST(r.inhabitants AS DOUBLE)           AS population_served,
      CASE r.target
        WHEN 'SARS CoV-2' THEN 'sars_cov_2'
        WHEN 'Influenza A virus' THEN 'influenza_a'
        WHEN 'Influenza B virus' THEN 'influenza_b'
        WHEN 'RSV' THEN 'rsv'
      END                                         AS pathogen,
      TRY_CAST(r.sampling_date AS DATE)           AS sample_date,
      TRY_CAST(r.copies_day_inhabitant AS DOUBLE) AS value_raw,
      '${UNIT}'                                   AS unit_raw,
      'copies_per_capita'                         AS metric_type,
      true                                        AS flow_normalized,
      false                                       AS pmmov_normalized,
      '${PROVENANCE}'                             AS provenance_url,
      TIMESTAMP '${retrievedAt}'                  AS retrieved_at
    FROM read_csv('${csv}', header = true, all_varchar = true) r
    LEFT JOIN plants p ON r.city = p.city_key
    WHERE r.target IN ('SARS CoV-2', 'Influenza A virus', 'Influenza B virus', 'RSV')
      AND r.category <> 'Invalid sample'
      AND TRY_CAST(r.copies_day_inhabitant AS DOUBLE) IS NOT NULL
      AND TRY_CAST(r.sampling_date AS DATE) IS NOT NULL
  `);
}

/** The current CSV link on the overview page (relative /media/... path → absolute URL). */
export function findCsvLink(html: string): string {
  const m = html.match(/href="([^"]*\/media\/dashboard_data\/[^"]+\.csv)"/i);
  if (!m) throw new Error("SLU page: no dataset CSV link found");
  return new URL(m[1], PAGE).toString();
}

async function downloadCsv(): Promise<string> {
  const headers = { "User-Agent": "Mozilla/5.0 (wastewater-dashboard ingest)" };
  const page = await fetch(PAGE, { headers, signal: AbortSignal.timeout(120_000) });
  if (!page.ok) throw new Error(`SLU page: HTTP ${page.status}`);
  const url = findCsvLink(await page.text());
  const res = await fetch(url, { headers, signal: AbortSignal.timeout(300_000) });
  if (!res.ok) throw new Error(`SLU CSV: HTTP ${res.status}`);
  const body = Buffer.from(await res.arrayBuffer());
  const head = body.subarray(0, 200).toString("utf8").replace(/^﻿/, "");
  for (const col of ["target", "sampling_date", "city", "copies_day_inhabitant", "category"])
    if (!head.split(/\r?\n/)[0].split(",").includes(col))
      throw new Error(`SLU CSV: missing column "${col}"`);
  const file = path.join(await mkdtemp(path.join(tmpdir(), "slu-se-")), "wastewater.csv");
  await writeFile(file, body);
  return file;
}

export const sluSe: Connector = {
  id: "slu_se",
  async selects(retrievedAt: string) {
    return [sluSelect(retrievedAt, await downloadCsv())];
  },
};
