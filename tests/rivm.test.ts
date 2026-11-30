import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { DuckDBInstance } from "@duckdb/node-api";
import { CANONICAL_COLUMNS } from "../ingestion/connectors/types";
import { parsePlants, rivmSelect } from "../ingestion/connectors/rivm-nl";
import { query } from "../ingestion/lib/duck";

// Same layout as https://data.rivm.nl/covid-19/COVID-19_rioolwaterdata.csv
const CSV = `Version;Date_of_report;Date_measurement;RWZI_AWZI_code;RWZI_AWZI_name;RNA_flow_per_100000
2;2026-11-25;2020-03-30;32002;Tilburg;34621959326395
2;2026-11-25;2026-11-18;32002;Tilburg;0
2;2026-11-25;2026-11-18;1008;Stadskanaal;380654447653741
2;2026-11-25;2026-11-18;99999;Unlisted;12
`;

// Shaped like the PDOK register features (only the fields the connector reads).
const FEATURES = [
  { properties: { uwwcode: "NL32002", uwwlatitude: 51.58, uwwlongitude: 5.06, uwwnuts: "NL412" } },
  { properties: { uwwcode: "NL01008", uwwlatitude: 53.012, uwwlongitude: 6.956, uwwnuts: "NL111" } },
  { properties: { uwwcode: "NL00001", uwwlatitude: 0, uwwlongitude: 0, uwwnuts: "NL111" } },
  { properties: { uwwcode: "BE12345", uwwlatitude: 52, uwwlongitude: 5, uwwnuts: "NL310" } },
  { properties: { uwwcode: "NL00002", uwwlatitude: 52, uwwlongitude: 5, uwwnuts: "NL999" } },
];

test("register rows become plants keyed by RIVM's numeric code", () => {
  assert.deepEqual(parsePlants(FEATURES), [
    { code: 32002, lat: 51.58, lon: 5.06, province: "Noord-Brabant" },
    { code: 1008, lat: 53.012, lon: 6.956, province: "Groningen" },
    { code: 2, lat: 52, lon: 5, province: null },
  ]);
});

test("RIVM rows map to canonical measurements with province and coordinates", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "rivm-test-"));
  const file = path.join(dir, "rivm.csv");
  await writeFile(file, CSV, "utf8");
  const instance = await DuckDBInstance.create(":memory:");
  const conn = await instance.connect();
  try {
    const sql = rivmSelect("2026-11-30 00:00:00", parsePlants(FEATURES), file);
    const rows = await query<Record<string, unknown>>(
      conn,
      `SELECT * EXCLUDE (sample_date, retrieved_at), sample_date::VARCHAR AS sample_date
       FROM (${sql}) ORDER BY site_id, sample_date`,
    );
    const columns = await query<{ column_name: string }>(conn, `DESCRIBE ${sql}`);
    assert.deepEqual(columns.map((c) => c.column_name), [...CANONICAL_COLUMNS]);

    assert.equal(rows.length, 4);
    const [stadskanaal, tilburgFirst, tilburgZero, unlisted] = rows;
    // Leading zeros in the register code must not break the join.
    assert.equal(stadskanaal.site_id, "rivm_nl:1008");
    assert.equal(stadskanaal.admin1, "Groningen");
    assert.equal(stadskanaal.lat, 53.012);
    assert.equal(stadskanaal.value_raw, 380654447653741);
    assert.equal(tilburgFirst.sample_date, "2020-03-30");
    assert.equal(tilburgFirst.admin1, "Noord-Brabant");
    assert.equal(tilburgFirst.unit_raw, "RNA particles/100,000 people/day");
    // A zero is a measured non-detect, not a missing value.
    assert.equal(tilburgZero.value_raw, 0);
    // A plant missing from the register keeps its data but has no place on the map.
    assert.equal(unlisted.site_id, "rivm_nl:99999");
    assert.equal(unlisted.admin1, null);
    assert.equal(unlisted.lat, null);
    for (const r of rows) {
      assert.equal(r.country, "NL");
      assert.equal(r.pathogen, "sars_cov_2");
      assert.equal(r.source_id, "rivm_nl");
    }
  } finally {
    conn.close();
    await rm(dir, { recursive: true, force: true });
  }
});
