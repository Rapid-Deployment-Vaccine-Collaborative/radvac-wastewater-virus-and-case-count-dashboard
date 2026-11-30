// Writes the clinical aggregates from the unified `c` table (see ./connectors.ts):
//   public/aggregates/clinical/index.json        jurisdictions, series ranges, latest week
//   public/aggregates/clinical/<CC>-<ADMIN1>.json one file per jurisdiction (ALL = national)
//   public/aggregates/clinical/map.json, counties.json  map data (see ./maps.ts)
// Per-jurisdiction files keep the page's download small: it loads national + one state.

import { mkdir, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import type { DuckDBConnection } from "@duckdb/node-api";
import {
  CLINICAL_METRICS,
  CLINICAL_PATHOGENS,
  clinicalKey,
  type ClinicalIndex,
  type ClinicalJurisdictionFile,
  type ClinicalLatest,
  type ClinicalSourceCoverage,
} from "../../shared/clinical";
import { query } from "../lib/duck";
import { US_STATE_NAME_TO_CODE } from "../lib/centroids";
import { buildCountyMap, buildStateMap, copyGeometry } from "./maps";

const AGG_DIR = path.join(process.cwd(), "public", "aggregates");

const SMALL_WORDS = new Set(["of", "and"]);
const US_NAMES: Record<string, string> = Object.fromEntries(
  Object.entries(US_STATE_NAME_TO_CODE).map(([name, code]) => [
    code,
    name
      .split(" ")
      .map((w, i) => (i && SMALL_WORDS.has(w) ? w : w[0].toUpperCase() + w.slice(1)))
      .join(" "),
  ]),
);

export function jurisdictionName(country: string, admin1: string): string {
  if (admin1 === "ALL") return country === "US" ? "United States" : country;
  return (country === "US" && US_NAMES[admin1]) || admin1;
}

/** Counts stay whole-ish; rates and percentages keep 2 decimals. */
const round = (v: number) => Math.round(v * 100) / 100;

const sqlList = (xs: readonly string[]) => xs.map((x) => `'${x}'`).join(", ");

/** Throw (aborting publication) if rows violate the clinical model's invariants. */
async function validate(conn: DuckDBConnection): Promise<void> {
  const [bad] = await query<{ not_saturday: number; bad_pathogen: number; bad_metric: number }>(
    conn,
    `SELECT
       count(*) FILTER (WHERE dayofweek(week_end) <> 6)                          AS not_saturday,
       count(*) FILTER (WHERE pathogen IS NULL OR pathogen NOT IN (${sqlList(CLINICAL_PATHOGENS)})) AS bad_pathogen,
       count(*) FILTER (WHERE metric IS NULL OR metric NOT IN (${sqlList(CLINICAL_METRICS)}))       AS bad_metric
     FROM c`,
  );
  const problems = Object.entries(bad).filter(([, n]) => n > 0);
  if (problems.length)
    throw new Error(
      `clinical rows failed validation (${problems.map(([k, n]) => `${k}=${n}`).join(", ")}); publication aborted`,
    );
}

export async function writeClinicalAggregates(
  conn: DuckDBConnection,
  outputDir = AGG_DIR,
): Promise<void> {
  await validate(conn);

  // One value per series/week. Sources never overlap on (pathogen, metric), so avg() only
  // collapses exact duplicate rows a source might publish.
  await conn.run(`
    CREATE OR REPLACE TABLE cw AS
    SELECT source_id, country, admin1, pathogen, metric, week_end,
           avg(value) AS value
    FROM c GROUP BY ALL
  `);

  const rows = await query<{
    country: string;
    admin1: string;
    pathogen: string;
    metric: string;
    week: string;
    value: number;
  }>(
    conn,
    `SELECT country, admin1, pathogen, metric,
            strftime(week_end, '%Y-%m-%d') AS week, value
     FROM cw ORDER BY country, admin1, pathogen, metric, week_end`,
  );

  const files = new Map<string, ClinicalJurisdictionFile>();
  for (const r of rows) {
    const file = `${r.country}-${r.admin1}`;
    let f = files.get(file);
    if (!f) {
      f = {
        country: r.country,
        admin1: r.admin1,
        name: jurisdictionName(r.country, r.admin1),
        series: {},
      };
      files.set(file, f);
    }
    (f.series[clinicalKey(r.pathogen, r.metric)] ??= []).push([r.week, round(r.value)]);
  }

  const seriesMeta = await query<{
    pathogen: string;
    metric: string;
    sources: string[];
    provenance_urls: string[];
    min_week: string;
    max_week: string;
  }>(
    conn,
    `SELECT c.pathogen, c.metric,
            list(DISTINCT c.source_id ORDER BY c.source_id) AS sources,
            list(DISTINCT c.provenance_url ORDER BY c.provenance_url) AS provenance_urls,
            strftime(min(c.week_end), '%Y-%m-%d') AS min_week,
            strftime(max(c.week_end), '%Y-%m-%d') AS max_week
     FROM c GROUP BY 1, 2`,
  );

  // Latest week per state (national excluded), with the week before for the change column.
  const latestRows = await query<ClinicalLatest & { pathogen: string; metric: string }>(
    conn,
    `WITH last AS (
       SELECT country, admin1, pathogen, metric, max(week_end) AS wk
       FROM cw WHERE admin1 <> 'ALL' GROUP BY ALL
     )
     SELECT l.admin1, l.pathogen, l.metric,
            strftime(l.wk, '%Y-%m-%d') AS week,
            cur.value AS value, prev.value AS prev
     FROM last l
     JOIN cw cur ON cur.country = l.country AND cur.admin1 = l.admin1
      AND cur.pathogen = l.pathogen AND cur.metric = l.metric AND cur.week_end = l.wk
     LEFT JOIN cw prev ON prev.country = l.country AND prev.admin1 = l.admin1
      AND prev.pathogen = l.pathogen AND prev.metric = l.metric
      AND prev.week_end = l.wk - INTERVAL 7 DAY
     ORDER BY l.pathogen, l.metric, l.admin1`,
  );
  const latest: ClinicalIndex["latest"] = {};
  for (const r of latestRows) {
    (latest[clinicalKey(r.pathogen, r.metric)] ??= []).push({
      admin1: r.admin1,
      week: r.week,
      value: round(r.value),
      prev: r.prev == null ? null : round(r.prev),
    });
  }

  const coverage = await query<ClinicalSourceCoverage>(
    conn,
    `SELECT source_id,
            count(*) AS rows,
            strftime(min(week_end), '%Y-%m-%d') AS min_date,
            strftime(max(week_end), '%Y-%m-%d') AS max_date,
            count(DISTINCT admin1) AS n_sites,
            list(DISTINCT pathogen ORDER BY pathogen) AS pathogens,
            list(DISTINCT metric ORDER BY metric) AS metrics,
            list(DISTINCT provenance_url) AS provenance_urls,
            [] :: VARCHAR[] AS units,
            max(retrieved_at)::VARCHAR AS retrieved_at
     FROM c GROUP BY source_id ORDER BY source_id`,
  );

  const sortedFiles = [...files.entries()].sort(([, a], [, b]) =>
    a.admin1 === "ALL" ? -1 : b.admin1 === "ALL" ? 1 : a.name.localeCompare(b.name),
  );
  const index: ClinicalIndex = {
    generated_at: new Date().toISOString(),
    jurisdictions: sortedFiles.map(([file, f]) => ({
      country: f.country,
      admin1: f.admin1,
      name: f.name,
      file: `${file}.json`,
    })),
    series: Object.fromEntries(
      seriesMeta.map(({ pathogen, metric, ...m }) => [clinicalKey(pathogen, metric), m]),
    ),
    latest,
    coverage,
  };

  // Map files are built (and validated) before anything is written.
  const stateMap = await buildStateMap(conn);
  const countyMap = await buildCountyMap(conn);

  // Build in a temp dir and swap it in, so a crash mid-write never leaves a partial set.
  const finalDir = path.join(outputDir, "clinical");
  const tmpDir = path.join(outputDir, `.clinical-tmp-${process.pid}`);
  await rm(tmpDir, { recursive: true, force: true });
  await mkdir(tmpDir, { recursive: true });
  for (const [file, f] of sortedFiles)
    await writeFile(path.join(tmpDir, `${file}.json`), JSON.stringify(f), "utf8");
  await writeFile(path.join(tmpDir, "index.json"), JSON.stringify(index), "utf8");
  if (stateMap) await writeFile(path.join(tmpDir, "map.json"), JSON.stringify(stateMap), "utf8");
  if (countyMap)
    await writeFile(path.join(tmpDir, "counties.json"), JSON.stringify(countyMap), "utf8");
  if (stateMap || countyMap) await copyGeometry(tmpDir);
  await rm(finalDir, { recursive: true, force: true });
  await rename(tmpDir, finalDir);

  console.log(
    `clinical: ${rows.length} weekly values, ${files.size} jurisdictions, ${seriesMeta.length} series`,
  );
  if (stateMap)
    console.log(`  map: ${stateMap.states.length} states, ${Object.keys(stateMap.series).length} series`);
  if (countyMap)
    console.log(
      `  counties: ${Object.keys(countyMap.counties).length} counties in ${countyMap.hsas.length} HSAs; no county data: ${countyMap.no_county_data.join(", ") || "none"}`,
    );
}
