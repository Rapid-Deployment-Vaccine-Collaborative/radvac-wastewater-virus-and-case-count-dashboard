import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { DuckDBInstance } from "@duckdb/node-api";
import { materializeParts } from "../ingestion/lib/materialize";
import { writeClinicalAggregates } from "../ingestion/clinical/writer";
import {
  canonicalizeClinical,
  canonicalizeCounty,
  socrataCsv,
} from "../ingestion/clinical/connectors";
import { classBreaks, weeksEnding } from "../ingestion/clinical/maps";
import type {
  ClinicalCountyMap,
  ClinicalIndex,
  ClinicalJurisdictionFile,
  ClinicalStateMap,
} from "../shared/clinical";
import {
  classLabels,
  classOf,
  clip,
  mondayWeeksToSaturday,
  pctChange,
  rangeStart,
} from "../app/lib/clinical";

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
    assert.deepEqual((await readdir(dir)).sort(), [
      "US-ALL.json", "US-CA.json", "US-NY.json", "index.json", "map.json",
      "us-counties.topo.json", "us-states.topo.json",
    ]);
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

test("state map: per-series 52-week window, missing state is null", async () => {
  const output = await mkdtemp(path.join(tmpdir(), "clinical-test-"));
  try {
    await withConn(async (conn) => {
      await materializeParts(conn, [fixture], "c");
      await writeClinicalAggregates(conn, output);
    });
    const map: ClinicalStateMap = JSON.parse(
      await readFile(path.join(output, "clinical", "map.json"), "utf8"),
    );
    assert.deepEqual(map.states, ["CA", "NY"]); // national excluded
    const s = map.series.sars_cov_2__hosp_admissions_per100k;
    assert.equal(s.weeks.length, 52);
    assert.equal(s.weeks.at(-1), "2026-10-31");
    assert.deepEqual(s.values.at(-1), [2.25, 3]);
    assert.deepEqual(s.values.at(-2), [1.5, null]); // NY has no prior week
    assert.equal(s.breaks.length, 4);
  } finally {
    await rm(output, { recursive: true, force: true });
  }
});

// Two counties share HSA 7 (CT); HSA 9 (RI) only ever reports "Data Unavailable".
const countyPart = (rows: string) =>
  canonicalizeCounty(`SELECT hsa_id, hsa_name, lpad(fips, 5, '0') AS fips, pathogen,
    week_end::DATE AS week_end, pct::DOUBLE AS pct, level
    FROM (VALUES ${rows}) t(hsa_id, hsa_name, fips, pathogen, week_end, pct, level)`);
const counties = countyPart(`
  ('7', 'Hartford, CT', '9003', 'influenza', '2026-10-31', 1.5, 'High'),
  ('7', 'Hartford, CT', '9013', 'influenza', '2026-10-31', 1.5, 'High'),
  ('7', 'Hartford, CT', '9003', 'influenza', '2026-10-24', 0.4, 'Limited Data'),
  ('7', 'Hartford, CT', '9013', 'influenza', '2026-10-24', 0.4, 'Limited Data'),
  ('9', 'Providence, RI', '44007', 'influenza', '2026-10-31', NULL, 'Data Unavailable')`);

test("county map: FIPS padded, one value per HSA, levels encoded, empty states listed", async () => {
  const output = await mkdtemp(path.join(tmpdir(), "clinical-test-"));
  try {
    await withConn(async (conn) => {
      await materializeParts(conn, [fixture], "c");
      await materializeParts(conn, [counties], "cc");
      await writeClinicalAggregates(conn, output);
    });
    const cm: ClinicalCountyMap = JSON.parse(
      await readFile(path.join(output, "clinical", "counties.json"), "utf8"),
    );
    assert.deepEqual(cm.hsas, [{ id: "7", name: "Hartford, CT" }, { id: "9", name: "Providence, RI" }]);
    assert.deepEqual(cm.counties, { "09003": 0, "09013": 0, "44007": 1 });
    assert.equal(cm.weeks.at(-1), "2026-10-31");
    assert.equal(cm.data.influenza.level.at(-1), "4-"); // High, unavailable
    assert.equal(cm.data.influenza.level.at(-2), "L-"); // limited, nothing reported
    assert.deepEqual(cm.data.influenza.pct.at(-1), [1.5, null]);
    assert.equal(cm.data.rsv.level.at(-1), "--");
    assert.deepEqual(cm.no_county_data, ["RI"]);
  } finally {
    await rm(output, { recursive: true, force: true });
  }
});

test("county map rejects an unknown CDC level", async () => {
  const output = await mkdtemp(path.join(tmpdir(), "clinical-test-"));
  try {
    await withConn(async (conn) => {
      await materializeParts(conn, [fixture], "c");
      await materializeParts(
        conn,
        [countyPart(`('7', 'Hartford, CT', '9003', 'influenza', '2026-10-31', 1.5, 'Extreme')`)],
        "cc",
      );
      await assert.rejects(writeClinicalAggregates(conn, output), /bad_level=1/);
    });
  } finally {
    await rm(output, { recursive: true, force: true });
  }
});

test("map class breaks and labels", () => {
  assert.deepEqual(classBreaks([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]), [3, 5, 7, 9]);
  assert.equal(classOf(3, [3, 5, 7, 9]), 0);
  assert.equal(classOf(3.1, [3, 5, 7, 9]), 1);
  assert.equal(classOf(100, [3, 5, 7, 9]), 4);
  assert.deepEqual(classLabels([3, 5, 7, 9]), ["≤ 3", "3–5", "5–7", "7–9", "> 9"]);
  assert.deepEqual(weeksEnding("2026-10-31", 3), ["2026-10-17", "2026-10-24", "2026-10-31"]);
});
