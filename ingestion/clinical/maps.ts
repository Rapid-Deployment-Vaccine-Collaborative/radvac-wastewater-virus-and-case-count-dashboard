// Map aggregates for the clinical page:
//   clinical/map.json       state choropleth (from `cw`, the deduped clinical table)
//   clinical/counties.json  NSSP ED data by health service area (from `cc`, see connectors)

import { copyFile, readFile } from "node:fs/promises";
import path from "node:path";
import type { DuckDBConnection } from "@duckdb/node-api";
import {
  CLINICAL_PATHOGENS,
  ED_LEVELS,
  ED_LEVEL_LIMITED,
  ED_LEVEL_NONE,
  STATE_CODE_BY_FIPS,
  STATE_MAP_METRICS,
  clinicalKey,
  type ClinicalCountyMap,
  type ClinicalStateMap,
} from "../../shared/clinical";
import { query } from "../lib/duck";

export const MAP_WEEKS = 52;
/** Above this share of HSA-weeks with conflicting county rows, publication aborts. */
const MAX_CONFLICT_SHARE = 0.01;

const round = (v: number) => Math.round(v * 100) / 100;
const sqlList = (xs: readonly string[]) => xs.map((x) => `'${x}'`).join(", ");

function addDays(iso: string, days: number): string {
  return new Date(Date.parse(`${iso}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
}

/** The `n` weekly dates ending at `last`, oldest first. */
export function weeksEnding(last: string, n = MAP_WEEKS): string[] {
  return Array.from({ length: n }, (_, i) => addDays(last, -7 * (n - 1 - i)));
}

/** Linear-interpolated quantile of an ascending-sorted array. */
export function quantile(sorted: number[], q: number): number {
  if (!sorted.length) return 0;
  const pos = (sorted.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
}

/** Four thresholds (20/40/60/80th percentiles) → five color classes. */
export function classBreaks(values: number[]): number[] {
  const sorted = [...values].sort((a, b) => a - b);
  return [0.2, 0.4, 0.6, 0.8].map((q) => round(quantile(sorted, q)));
}

export async function buildStateMap(conn: DuckDBConnection): Promise<ClinicalStateMap | null> {
  // Each series gets its own 52-week window: NHSN usually lags NSSP by a week or more.
  const rows = await query<{ pathogen: string; metric: string; admin1: string; week: string; value: number }>(
    conn,
    `WITH last AS (
       SELECT pathogen, metric, max(week_end) AS wk FROM cw
       WHERE admin1 <> 'ALL' AND metric IN (${sqlList(STATE_MAP_METRICS)}) GROUP BY ALL
     )
     SELECT cw.pathogen, cw.metric, cw.admin1, strftime(cw.week_end, '%Y-%m-%d') AS week, cw.value
     FROM cw JOIN last l ON cw.pathogen = l.pathogen AND cw.metric = l.metric
     WHERE cw.admin1 <> 'ALL' AND cw.week_end > l.wk - INTERVAL ${7 * MAP_WEEKS} DAY`,
  );
  if (!rows.length) return null;
  const states = [...new Set(rows.map((r) => r.admin1))].sort();
  const stateIdx = new Map(states.map((s, i) => [s, i]));

  const byKey = new Map<string, typeof rows>();
  for (const r of rows) {
    const k = clinicalKey(r.pathogen, r.metric);
    byKey.set(k, [...(byKey.get(k) ?? []), r]);
  }
  const series: ClinicalStateMap["series"] = {};
  for (const [key, list] of [...byKey.entries()].sort()) {
    const weeks = weeksEnding(list.reduce((m, r) => (r.week > m ? r.week : m), ""));
    const weekIdx = new Map(weeks.map((w, i) => [w, i]));
    const values: (number | null)[][] = weeks.map(() => states.map(() => null));
    for (const r of list) {
      const w = weekIdx.get(r.week);
      if (w != null) values[w][stateIdx.get(r.admin1)!] = round(r.value);
    }
    series[key] = {
      weeks,
      breaks: classBreaks(values.flat().filter((v): v is number => v != null)),
      values,
    };
  }
  return { states, series };
}

/** NSSP still uses a few retired county FIPS; map them to the code in the us-atlas geometry. */
export const FIPS_ALIASES: Record<string, string> = {
  "46113": "46102", // Shannon County, SD → Oglala Lakota County (renamed 2015)
};

const LEVEL_CODE: Record<string, string> = {
  ...Object.fromEntries(ED_LEVELS.map((l, i) => [l, String(i + 1)])),
  "Limited Data": ED_LEVEL_LIMITED,
  "Data Unavailable": ED_LEVEL_NONE,
};

async function tableExists(conn: DuckDBConnection, name: string): Promise<boolean> {
  const [{ n }] = await query<{ n: number }>(
    conn,
    `SELECT count(*) AS n FROM information_schema.tables WHERE table_name = '${name}'`,
  );
  return n > 0;
}

/** Throws (aborting publication) if county rows break the model's invariants. */
async function validateCounties(conn: DuckDBConnection): Promise<void> {
  const [bad] = await query<Record<string, number>>(
    conn,
    `SELECT
       count(*) FILTER (WHERE dayofweek(week_end) <> 6) AS not_saturday,
       count(*) FILTER (WHERE NOT regexp_full_match(fips, '[0-9]{5}')) AS bad_fips,
       count(*) FILTER (WHERE pathogen IS NULL OR pathogen NOT IN (${sqlList(CLINICAL_PATHOGENS)})) AS bad_pathogen,
       count(*) FILTER (WHERE level IS NOT NULL AND level NOT IN (${sqlList(Object.keys(LEVEL_CODE))})) AS bad_level
     FROM cc`,
  );
  const problems = Object.entries(bad).filter(([, n]) => n > 0);
  if (problems.length)
    throw new Error(
      `county rows failed validation (${problems.map(([k, n]) => `${k}=${n}`).join(", ")}); publication aborted`,
    );
}

/** us-atlas TopoJSON (lon/lat, ids = FIPS) copied next to the data so the page fetches it
 * like any other aggregate. The bytes only change when the package version does. */
export const GEOMETRY_FILES = {
  "us-states.topo.json": "states-10m.json",
  "us-counties.topo.json": "counties-10m.json",
} as const;

export async function copyGeometry(dir: string): Promise<void> {
  const src = path.join(process.cwd(), "node_modules", "us-atlas");
  for (const [dest, file] of Object.entries(GEOMETRY_FILES))
    await copyFile(path.join(src, file), path.join(dir, dest));
}

/** County FIPS present in the bundled us-atlas geometry, or null if it isn't installed. */
async function atlasCountyIds(): Promise<Set<string> | null> {
  try {
    const file = path.join(process.cwd(), "node_modules", "us-atlas", "counties-10m.json");
    const topo = JSON.parse(await readFile(file, "utf8")) as {
      objects: { counties: { geometries: { id: string }[] } };
    };
    return new Set(topo.objects.counties.geometries.map((g) => g.id));
  } catch {
    return null;
  }
}

export async function buildCountyMap(conn: DuckDBConnection): Promise<ClinicalCountyMap | null> {
  if (!(await tableExists(conn, "cc"))) return null;
  await validateCounties(conn);

  const [{ last }] = await query<{ last: string | null }>(
    conn,
    `SELECT strftime(max(week_end), '%Y-%m-%d') AS last FROM cc`,
  );
  if (!last) return null;
  const weeks = weeksEnding(last);

  // CDC repeats each HSA's value on all of its counties; collapse to one value per HSA.
  await conn.run(`
    CREATE OR REPLACE TABLE ccw AS
    SELECT hsa_id, pathogen, week_end,
           mode(coalesce(level, 'Data Unavailable')) AS level,
           median(pct) AS pct,
           count(DISTINCT coalesce(level, 'Data Unavailable')) > 1
             OR count(DISTINCT pct) > 1 AS conflict
    FROM cc WHERE week_end >= DATE '${weeks[0]}'
    GROUP BY ALL
  `);
  const [{ conflicts, total }] = await query<{ conflicts: number; total: number }>(
    conn,
    `SELECT count(*) FILTER (WHERE conflict) AS conflicts, count(*) AS total FROM ccw`,
  );
  if (total && conflicts / total > MAX_CONFLICT_SHARE)
    throw new Error(
      `counties in the same HSA disagree in ${conflicts}/${total} HSA-weeks; publication aborted`,
    );
  if (conflicts) console.warn(`  counties: ${conflicts} HSA-weeks had conflicting county rows (used the mode)`);

  const hsas = await query<{ id: string; name: string }>(
    conn,
    `SELECT hsa_id AS id, any_value(hsa_name) AS name FROM cc
     GROUP BY hsa_id ORDER BY TRY_CAST(hsa_id AS INTEGER), hsa_id`,
  );
  const hsaIdx = new Map(hsas.map((h, i) => [h.id, i]));

  const countyRows = await query<{ fips: string; hsa_id: string }>(
    conn,
    `SELECT fips, any_value(hsa_id) AS hsa_id FROM cc GROUP BY fips ORDER BY fips`,
  );
  const counties: Record<string, number> = {};
  for (const r of countyRows) counties[r.fips] = hsaIdx.get(r.hsa_id)!;
  for (const [old, current] of Object.entries(FIPS_ALIASES))
    if (old in counties && !(current in counties)) {
      counties[current] = counties[old];
      delete counties[old];
    }

  const weekIdx = new Map(weeks.map((w, i) => [w, i]));
  const data: ClinicalCountyMap["data"] = {};
  const levels: Record<string, string[][]> = {};
  for (const p of CLINICAL_PATHOGENS) {
    data[p] = { level: [], pct: weeks.map(() => hsas.map(() => null)) };
    levels[p] = weeks.map(() => hsas.map(() => ED_LEVEL_NONE));
  }
  const rows = await query<{ hsa_id: string; pathogen: string; week: string; level: string; pct: number | null }>(
    conn,
    `SELECT hsa_id, pathogen, strftime(week_end, '%Y-%m-%d') AS week, level, pct FROM ccw`,
  );
  for (const r of rows) {
    const w = weekIdx.get(r.week);
    const h = hsaIdx.get(r.hsa_id);
    if (w == null || h == null) continue;
    levels[r.pathogen][w][h] = LEVEL_CODE[r.level] ?? ED_LEVEL_NONE;
    data[r.pathogen].pct[w][h] = r.pct == null ? null : round(r.pct);
  }
  for (const p of CLINICAL_PATHOGENS) data[p].level = levels[p].map((codes) => codes.join(""));

  // States where no county reports any level for any pathogen in the latest week.
  const lastW = weeks.length - 1;
  const reporting = new Set<string>();
  const allStates = new Set<string>();
  for (const [fips, h] of Object.entries(counties)) {
    const st = STATE_CODE_BY_FIPS[fips.slice(0, 2)] ?? fips.slice(0, 2);
    allStates.add(st);
    if (CLINICAL_PATHOGENS.some((p) => data[p].level[lastW][h] !== ED_LEVEL_NONE)) reporting.add(st);
  }
  const no_county_data = [...allStates].filter((s) => !reporting.has(s)).sort();

  const atlas = await atlasCountyIds();
  if (atlas) {
    const unmatched = Object.keys(counties).filter((f) => !atlas.has(f));
    if (unmatched.length)
      console.warn(`  counties: ${unmatched.length} NSSP FIPS not in us-atlas geometry: ${unmatched.slice(0, 12).join(", ")}`);
  }

  return { weeks, hsas, counties, no_county_data, data };
}
