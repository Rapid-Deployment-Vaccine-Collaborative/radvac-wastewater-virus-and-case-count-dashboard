import type { Connector } from "./types";
import { canonicalize } from "./types";
import { unzip } from "../lib/unzip";

// Statens Serum Institut — national wastewater surveillance (Denmark).
// SSI samples 29 treatment plants (≈49% of the population) weekly but publishes only
// aggregates: SARS-CoV-2 for each of the 5 regions (2022-01 → present) and influenza A
// nationally (2024-12 → present). We ingest each region as one "site", plus one national
// influenza A site; there is no per-plant series to ingest.
//
// Values: weekly means of faecal-normalized RNA (pathogen RNA relative to the faecal
// marker PMMoV), weighted by catchment population — SSI's own scale, not gene copies/L.
// `date` is the Tuesday of the sampling week. SSI revises history when lab standards
// change (see the changelog in the archive), so we re-read the whole series each run.
//
// The data ship as a zip whose file name changes weekly
// (…/data-wastewater-sarscov2-week48-2026-pmov.zip), so we find the current link on the
// surveillance page, then read the CSVs out of the archive and inline them as VALUES.

const PAGE =
  "https://en.ssi.dk/surveillance-and-preparedness/surveillance-in-denmark/national-wastewater-surveillance-of-sars-cov-2-and-influenza-a";
const UNIT = "faecal-normalized RNA (pathogen/PMMoV, SSI scale)";

/** Region name in SSI's file → approximate region centroid (markers are placed here). */
export const DK_REGIONS: Record<string, { lat: number; lon: number }> = {
  "Capital Region of Denmark": { lat: 55.85, lon: 12.35 },
  "Region Zealand": { lat: 55.45, lon: 11.75 },
  "Region of Southern Denmark": { lat: 55.4, lon: 9.3 },
  "Central Denmark Region": { lat: 56.25, lon: 9.45 },
  "North Denmark Region": { lat: 57.1, lon: 10.0 },
};
/** The national influenza series gets its own marker, between Jutland and Zealand. */
export const DK_NATIONAL = { admin1: "Denmark (national)", lat: 56.05, lon: 10.75 };

export interface DkRow {
  region: string | null; // null = national
  pathogen: "sars_cov_2" | "influenza_a";
  date: string;
  value: number;
}

/** Parse SSI's comma-separated files (no quoting in practice) into rows by header name. */
function parseCsv(text: string): Record<string, string>[] {
  const lines = text.replace(/^﻿/, "").split(/\r?\n/).filter((l) => l.trim());
  const head = lines[0].split(",").map((h) => h.trim());
  return lines.slice(1).map((l) => {
    const cells = l.split(",");
    return Object.fromEntries(head.map((h, i) => [h, (cells[i] ?? "").trim()]));
  });
}

/** Rows from the archive's files: regional SARS-CoV-2 and national influenza A. */
export function parseSsiArchive(files: Map<string, Buffer>): DkRow[] {
  const find = (re: RegExp) => [...files.keys()].find((k) => re.test(k.split("/").pop() ?? ""));
  const regional = find(/region_wastewater_data_sarscov2\.csv$/);
  const flu = find(/dk_wastewater_data_influenza\.csv$/);
  if (!regional) throw new Error(`SSI archive: no regional SARS-CoV-2 file in ${[...files.keys()]}`);

  const rows: DkRow[] = [];
  const num = (s: string | undefined) => (s && s !== "NA" && Number.isFinite(+s) ? +s : null);
  const regionalRows = parseCsv(files.get(regional)!.toString("utf8"));
  if (!regionalRows.length || !("rna_mean_faeces" in regionalRows[0]) || !("region" in regionalRows[0]))
    throw new Error("SSI regional file: unexpected columns");
  for (const r of regionalRows) {
    const v = num(r.rna_mean_faeces);
    if (v === null || !/^\d{4}-\d{2}-\d{2}$/.test(r.date)) continue;
    if (!DK_REGIONS[r.region]) throw new Error(`SSI: unknown region "${r.region}"`);
    rows.push({ region: r.region, pathogen: "sars_cov_2", date: r.date, value: v });
  }
  if (flu) {
    for (const r of parseCsv(files.get(flu)!.toString("utf8"))) {
      const v = num(r.matrix_faeces ?? r.rna_mean_faeces);
      if (v === null || !/^\d{4}-\d{2}-\d{2}$/.test(r.date)) continue;
      rows.push({ region: null, pathogen: "influenza_a", date: r.date, value: v });
    }
  }
  return rows;
}

const sql = (s: string) => `'${s.replace(/'/g, "''")}'`;

export function ssiSelect(retrievedAt: string, rows: DkRow[], provenance: string): string {
  if (!rows.length) throw new Error("SSI: no rows parsed");
  const values = rows
    .map((r) => {
      const admin1 = r.region ?? DK_NATIONAL.admin1;
      const c = r.region ? DK_REGIONS[r.region] : DK_NATIONAL;
      const site = r.region ? `${r.region} (regional average)` : "Denmark (national average)";
      const key = r.region ? r.region.toLowerCase().replace(/[^a-z]+/g, "_") : "national";
      return `(${sql(key)}, ${sql(admin1)}, ${sql(site)}, ${c?.lat ?? "NULL"}, ${c?.lon ?? "NULL"}, ${sql(r.pathogen)}, DATE ${sql(r.date)}, ${r.value})`;
    })
    .join(",\n");
  return canonicalize(`
    SELECT
      'ssi_dk'                                    AS source_id,
      'ssi_dk:' || site_key                     AS site_id,
      site                                        AS site_name,
      'DK'                                        AS country,
      admin1                                      AS admin1,
      NULL                                        AS admin2,
      lat                                         AS lat,
      lon                                         AS lon,
      NULL                                        AS population_served,
      pathogen                                    AS pathogen,
      d                                           AS sample_date,
      v                                           AS value_raw,
      '${UNIT}'                                   AS unit_raw,
      'concentration'                             AS metric_type,
      false                                       AS flow_normalized,
      true                                        AS pmmov_normalized,
      ${sql(provenance)}                          AS provenance_url,
      TIMESTAMP '${retrievedAt}'                  AS retrieved_at
    FROM (VALUES ${values}) AS t(site_key, admin1, site, lat, lon, pathogen, d, v)
  `);
}

async function fetchArchive(): Promise<{ files: Map<string, Buffer>; url: string }> {
  const headers = { "User-Agent": "Mozilla/5.0 (wastewater-dashboard ingest)" };
  const page = await fetch(PAGE, { headers, signal: AbortSignal.timeout(120_000) });
  if (!page.ok) throw new Error(`SSI page: HTTP ${page.status}`);
  const html = await page.text();
  const m = html.match(/href="([^"]*wastewaterdata\/[^"]+\.zip)"/i);
  if (!m) throw new Error("SSI page: no wastewater data zip link found");
  const url = new URL(m[1], PAGE).toString();
  const res = await fetch(url, { headers, signal: AbortSignal.timeout(120_000) });
  if (!res.ok) throw new Error(`SSI zip: HTTP ${res.status}`);
  return { files: unzip(Buffer.from(await res.arrayBuffer())), url };
}

export const ssiDk: Connector = {
  id: "ssi_dk",
  async selects(retrievedAt: string) {
    const { files } = await fetchArchive();
    return [ssiSelect(retrievedAt, parseSsiArchive(files), PAGE)];
  },
};
