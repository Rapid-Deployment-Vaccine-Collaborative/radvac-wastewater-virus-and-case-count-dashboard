import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { DuckDBInstance } from "@duckdb/node-api";
import { materializeParts } from "../ingestion/lib/materialize";
import { writeClinicalAggregates } from "../ingestion/clinical/writer";
import { canonicalizeClinical, socrataCsv } from "../ingestion/clinical/connectors";
import type { ClinicalIndex, ClinicalJurisdictionFile } from "../shared/clinical";
import { clip, mondayWeeksToSaturday, pctChange, rangeStart } from "../app/lib/clinical";

const part = (rows: string) =>
  canonicalizeClinical(`SELECT 'cdc_nhsn_hrd' AS source_id, 'US' AS country, admin1,
    'sars_cov_2' AS pathogen, metric, week_end::DATE AS week_end, value::DOUBLE AS value,
    'https://data.cdc.gov/d/ua7e-t2fy' AS provenance_url, TIMESTAMP '2026-11-01' AS retrieved_at
    FROM (VALUES ${rows}) t(admin1, metric, week_end, value)`);

// Two Saturdays for CA and national, one for NY; NY lacks a prior week.
const fixture = part(`
  ('CA', 'hosp_admissions_per100k', '2026-10-24', 1.5),
  ('CA', 'hosp_admissions_per100k', '2026-10-31', 2.25),
  ('NY', 'hosp_admissions_per100k', '2026-10-31', 3.0),
  ('ALL', 'hosp_admissions_per100k', '2026-10-24', 1.0),
  ('ALL', 'hosp_admissions_per100k', '2026-10-31', 1.25)`);

async function withConn<T>(fn: (conn: Awaited<ReturnType<DuckDBInstance["connect"]>>) => Promise<T>) {
  const instance = await DuckDBInstance.create(":memory:");
  const conn = await instance.connect();
  try {
    return await fn(conn);
  } finally {
    conn.close();
  }
}

test("clinical writer emits per-jurisdiction files, index and latest week", async () => {
  const output = await mkdtemp(path.join(tmpdir(), "clinical-test-"));
  try {
    await withConn(async (conn) => {
      await materializeParts(conn, [fixture], "c");
      await writeClinicalAggregates(conn, output);
    });
    const dir = path.join(output, "clinical");
    assert.deepEqual((await readdir(dir)).sort(), ["US-ALL.json", "US-CA.json", "US-NY.json", "index.json"]);
    const read = async <T>(f: string): Promise<T> => JSON.parse(await readFile(path.join(dir, f), "utf8"));

    const ca = await read<ClinicalJurisdictionFile>("US-CA.json");
    assert.equal(ca.name, "California");
    assert.deepEqual(ca.series.sars_cov_2__hosp_admissions_per100k, [
      ["2026-10-24", 1.5],
      ["2026-10-31", 2.25],
    ]);

    const index = await read<ClinicalIndex>("index.json");
    assert.deepEqual(index.jurisdictions.map((j) => j.name), ["United States", "California", "New York"]);
    assert.equal(index.series.sars_cov_2__hosp_admissions_per100k.max_week, "2026-10-31");
    // National is excluded from the state table; missing prior week → prev null.
    assert.deepEqual(index.latest.sars_cov_2__hosp_admissions_per100k, [
      { admin1: "CA", week: "2026-10-31", value: 2.25, prev: 1.5 },
      { admin1: "NY", week: "2026-10-31", value: 3, prev: null },
    ]);
    assert.equal(index.coverage[0].n_sites, 3);
  } finally {
    await rm(output, { recursive: true, force: true });
  }
});

test("clinical writer rejects non-Saturday weeks and keeps existing files", async () => {
  const output = await mkdtemp(path.join(tmpdir(), "clinical-test-"));
  try {
    await withConn(async (conn) => {
      await materializeParts(conn, [fixture], "c");
      await writeClinicalAggregates(conn, output);
      await materializeParts(conn, [part(`('CA', 'hosp_admissions', '2026-10-28', 5)`)], "c");
      await assert.rejects(writeClinicalAggregates(conn, output), /not_saturday=1/);
    });
    const ca = JSON.parse(await readFile(path.join(output, "clinical", "US-CA.json"), "utf8"));
    assert.ok(ca.series.sars_cov_2__hosp_admissions_per100k, "previous files retained");
  } finally {
    await rm(output, { recursive: true, force: true });
  }
});

test("socrata URLs are encoded and SQL-quoted", () => {
  const url = socrataCsv("rdmq-nq56", { $where: "trend_source in ('State')" });
  assert.equal(
    url,
    "https://data.cdc.gov/resource/rdmq-nq56.csv?$limit=1000000&$where=trend_source%20in%20(''State'')",
  );
});

test("wastewater Monday weeks align to MMWR week-ending Saturdays", () => {
  assert.deepEqual(mondayWeeksToSaturday([["2026-10-26", 40], ["2026-12-28", 55]]), [
    ["2026-10-31", 40],
    ["2027-01-02", 55],
  ]);
});

test("range clipping and week-over-week change", () => {
  assert.equal(rangeStart("2026-10-31", "1y"), "2025-10-31");
  assert.equal(rangeStart("2026-10-31", "all"), null);
  const data: [string, number][] = [["2025-10-25", 1], ["2025-11-01", 2], ["2026-10-31", 3]];
  assert.deepEqual(clip(data, "2025-10-31"), [["2025-11-01", 2], ["2026-10-31", 3]]);
  assert.equal(pctChange(3, 2), 50);
  assert.equal(pctChange(3, 0), null);
  assert.equal(pctChange(3, null), null);
});
