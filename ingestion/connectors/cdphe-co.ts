import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import type { Connector } from "./types";
import { canonicalize } from "./types";

// Colorado Department of Public Health and Environment (CDPHE) — Wastewater Surveillance
// Program, sentinel-site model (~22 utilities). Published on the CDPHE Open Data portal
// (ArcGIS feature service); "no restrictions for using or disseminating this data set".
// Dashboard updates twice a week (Wed + Fri), so this runs ahead of CDC NWSS's copy of the
// same plants. It also carries influenza B and RSV, which our CDC feed does not.
//
// Shown as its own trend line, country code "US-CO" (ISO 3166-2), NOT folded into "US":
// CDC NWSS already includes Colorado plants, so merging would count them twice.
//
// Values: raw concentration, gene copies/L, not normalized for flow or population.
// CDPHE changed lab methods twice (phase 1 → 2 in 2023-07, 2 → 3 in 2024-09), which shifts
// levels, so we ingest Lab Phase 3 only (2024-09-30 → present).
// Non-detects are reported as exactly 600 copies/L (no value is ever below it): stored as 0,
// as the other sources store non-detects. Most RSV and influenza B samples are non-detects.
// `measure_date` is local midnight in Colorado (06:00/07:00 UTC); it is converted in the
// America/Denver time zone so the calendar day is kept.

const SERVICE =
  "https://services3.arcgis.com/66aUo8zsujfVXRIT/arcgis/rest/services/CDPHE_Colorado_Wastewater_Surveillance_Data/FeatureServer/0/query";
const PROVENANCE =
  "https://data-cdphe.opendata.arcgis.com/datasets/54a508b3c9c543559a367054fc956e6d_0/explore";
const COUNTRY = "US-CO";
const UNIT = "gene copies/L";
const PAGE = 1000; // the service's maxRecordCount
/** CDPHE's reporting floor: "not detected" is published as this value. */
export const NON_DETECT = 600;

/** CDPHE `pcr_target` → our pathogen vocabulary (EV-D68 and WNV are not in it). */
export const CO_TARGETS: Record<string, string> = {
  "sars-cov-2": "sars_cov_2",
  FLUAV: "influenza_a",
  FLUBV: "influenza_b",
  RSV: "rsv",
};

export interface CoPlant {
  name: string;
  county: string; // admin1
  lat: number;
  lon: number;
}

/** CDPHE `utility` → display name, county and approximate treatment-plant location. */
export const CO_PLANTS: Record<string, CoPlant> = {
  Alamosa: { name: "Alamosa", county: "Alamosa", lat: 37.455, lon: -105.85 },
  Aspen: { name: "Aspen Consolidated Sanitation", county: "Pitkin", lat: 39.205, lon: -106.84 },
  Aurora: { name: "Aurora (Sand Creek)", county: "Arapahoe", lat: 39.775, lon: -104.81 },
  Boulder: { name: "Boulder (75th Street)", county: "Boulder", lat: 40.05, lon: -105.18 },
  "CO Springs - Combined": { name: "Colorado Springs (combined)", county: "El Paso", lat: 38.81, lon: -104.81 },
  "CO Springs - JD Phillips": { name: "Colorado Springs (J.D. Phillips)", county: "El Paso", lat: 38.94, lon: -104.83 },
  "CO Springs - Las Vegas": { name: "Colorado Springs (Las Vegas St.)", county: "El Paso", lat: 38.8, lon: -104.81 },
  Durango: { name: "Durango", county: "La Plata", lat: 37.25, lon: -107.87 },
  "Fort Collins - Drake": { name: "Fort Collins (Drake)", county: "Larimer", lat: 40.56, lon: -105.03 },
  "Glenwood Springs": { name: "Glenwood Springs", county: "Garfield", lat: 39.54, lon: -107.34 },
  "Grand Junction - Persigo": { name: "Grand Junction (Persigo)", county: "Mesa", lat: 39.105, lon: -108.63 },
  Greeley: { name: "Greeley", county: "Weld", lat: 40.42, lon: -104.66 },
  "Highlands Ranch Water and Sanitation District": { name: "Highlands Ranch", county: "Douglas", lat: 39.55, lon: -105.0 },
  "La Junta": { name: "La Junta", county: "Otero", lat: 37.985, lon: -103.53 },
  "Metro Wastewater RWHTF - CC": { name: "Metro Water Recovery, Hite (CC)", county: "Adams", lat: 39.81, lon: -104.95 },
  "Metro Wastewater RWHTF - NTP": { name: "Metro Water Recovery, Northern (NTP)", county: "Adams", lat: 39.96, lon: -104.8 },
  "Metro Wastewater RWHTF - PRC": { name: "Metro Water Recovery, Hite (PRC)", county: "Adams", lat: 39.81, lon: -104.95 },
  Montrose: { name: "Montrose", county: "Montrose", lat: 38.49, lon: -107.88 },
  Pueblo: { name: "Pueblo", county: "Pueblo", lat: 38.25, lon: -104.58 },
  "Silverthorne/Dillon": { name: "Silverthorne/Dillon Joint Sewer Authority", county: "Summit", lat: 39.64, lon: -106.07 },
  "South Platte": { name: "South Platte Renew (Englewood/Littleton)", county: "Arapahoe", lat: 39.64, lon: -105.0 },
  "Steamboat Springs": { name: "Steamboat Springs", county: "Routt", lat: 40.46, lon: -106.82 },
  Telluride: { name: "Telluride", county: "San Miguel", lat: 37.94, lon: -107.84 },
  "Upper Blue SD - Breckenridge": { name: "Upper Blue Sanitation District (Breckenridge)", county: "Summit", lat: 39.52, lon: -106.05 },
};

export interface CoRow {
  utility: string;
  pcr_target: string;
  date: string; // YYYY-MM-DD, Colorado calendar day
  value: number;
}

/** Epoch ms (local midnight in Colorado) → YYYY-MM-DD in America/Denver. */
export function denverDate(ms: number): string {
  return new Date(ms).toLocaleDateString("en-CA", { timeZone: "America/Denver" });
}

/** ArcGIS features → rows: Lab Phase 3, known targets, finite values only. */
export function parseFeatures(features: { attributes: Record<string, unknown> }[]): CoRow[] {
  const rows: CoRow[] = [];
  for (const { attributes: a } of features) {
    const v = a.viral_conc_raw_LP3;
    if (a.lab_phase !== "Lab Phase 3" || typeof v !== "number" || !Number.isFinite(v)) continue;
    if (typeof a.measure_date !== "number" || !CO_TARGETS[String(a.pcr_target)]) continue;
    rows.push({
      utility: String(a.utility),
      pcr_target: String(a.pcr_target),
      date: denverDate(a.measure_date),
      value: v <= NON_DETECT ? 0 : v,
    });
  }
  return rows;
}

const sql = (s: string) => `'${s.replace(/'/g, "''")}'`;

/** Reads a CSV of CoRow (utility,pcr_target,date,value) — a temp file in production. */
export function cdpheSelect(retrievedAt: string, csv: string): string {
  const plants = Object.entries(CO_PLANTS)
    .map(([k, p]) => `(${[k, p.name, p.county].map(sql).join(", ")}, ${p.lat}, ${p.lon})`)
    .join(", ");
  const targets = Object.entries(CO_TARGETS)
    .map(([k, v]) => `(${sql(k)}, ${sql(v)})`)
    .join(", ");
  return canonicalize(`
    WITH plants AS (
      SELECT * FROM (VALUES ${plants}) AS t(utility, name, county, lat, lon)
    ), targets AS (
      SELECT * FROM (VALUES ${targets}) AS t(pcr_target, pathogen)
    )
    SELECT
      'cdphe_co'                                  AS source_id,
      'cdphe_co:' || regexp_replace(lower(r.utility), '[^a-z0-9]+', '_', 'g') AS site_id,
      coalesce(p.name, r.utility)                 AS site_name,
      '${COUNTRY}'                                AS country,
      coalesce(p.county, 'Colorado')              AS admin1,
      NULL                                        AS admin2,
      p.lat                                       AS lat,
      p.lon                                       AS lon,
      NULL                                        AS population_served,
      t.pathogen                                  AS pathogen,
      CAST(r.date AS DATE)                        AS sample_date,
      CAST(r.value AS DOUBLE)                     AS value_raw,
      '${UNIT}'                                   AS unit_raw,
      'concentration'                             AS metric_type,
      false                                       AS flow_normalized,
      false                                       AS pmmov_normalized,
      '${PROVENANCE}'                             AS provenance_url,
      TIMESTAMP '${retrievedAt}'                  AS retrieved_at
    FROM read_csv('${csv}', header = true,
                  columns = {'utility': 'VARCHAR', 'pcr_target': 'VARCHAR', 'date': 'VARCHAR', 'value': 'DOUBLE'}) r
    JOIN targets t ON r.pcr_target = t.pcr_target
    LEFT JOIN plants p ON r.utility = p.utility
  `);
}

const csvCell = (s: string) => (/[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);

export function rowsToCsv(rows: CoRow[]): string {
  return [
    "utility,pcr_target,date,value",
    ...rows.map((r) => [csvCell(r.utility), csvCell(r.pcr_target), r.date, String(r.value)].join(",")),
  ].join("\n");
}

async function fetchRows(): Promise<CoRow[]> {
  const where = `lab_phase = 'Lab Phase 3' AND pcr_target IN (${Object.keys(CO_TARGETS).map(sql).join(", ")})`;
  const rows: CoRow[] = [];
  for (let offset = 0; ; offset += PAGE) {
    const body = new URLSearchParams({
      where,
      outFields: "utility,pcr_target,measure_date,viral_conc_raw_LP3,lab_phase",
      orderByFields: "ObjectId",
      resultOffset: String(offset),
      resultRecordCount: String(PAGE),
      f: "json",
    });
    const res = await fetch(SERVICE, { method: "POST", body, signal: AbortSignal.timeout(120_000) });
    if (!res.ok) throw new Error(`CDPHE: HTTP ${res.status}`);
    const j = (await res.json()) as {
      error?: { message?: string };
      features?: { attributes: Record<string, unknown> }[];
      exceededTransferLimit?: boolean;
    };
    if (j.error || !j.features) throw new Error(`CDPHE: ${j.error?.message ?? "no features"}`);
    rows.push(...parseFeatures(j.features));
    if (!j.exceededTransferLimit && j.features.length < PAGE) break;
    if (offset > 200_000) throw new Error("CDPHE: too many pages");
  }
  if (rows.length < 1000) throw new Error(`CDPHE: only ${rows.length} rows`);
  return rows;
}

export const cdpheCo: Connector = {
  id: "cdphe_co",
  async selects(retrievedAt: string) {
    const file = path.join(await mkdtemp(path.join(tmpdir(), "cdphe-co-")), "rows.csv");
    await writeFile(file, rowsToCsv(await fetchRows()));
    return [cdpheSelect(retrievedAt, file)];
  },
};
