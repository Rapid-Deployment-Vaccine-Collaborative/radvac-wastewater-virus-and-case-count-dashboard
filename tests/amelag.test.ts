import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { DuckDBInstance } from "@duckdb/node-api";
import { CANONICAL_COLUMNS } from "../ingestion/connectors/types";
import { DE_STATES, amelagSelect } from "../ingestion/connectors/amelag-de";
import { STATIC_CENTROIDS } from "../ingestion/lib/centroids";
import { query } from "../ingestion/lib/duck";

const HEAD =
  "standort\tbundesland\tdatum\tviruslast\tviruslast_normalisiert\tvorhersage\tobere_schranke\tuntere_schranke\teinwohner\tlaborwechsel\ttyp\tunter_bg";
const row = (site: string, bl: string, date: string, raw: string, norm: string, typ: string) =>
  [site, bl, date, raw, norm, "1", "2", "0.5", "1000", "nein", typ, "nein"].join("\t");

// Same layout as amelag_einzelstandorte.tsv.
const TSV = [
  HEAD,
  row("Aachen", "NW", "2026-11-24", "250", "204.6", "SARS-CoV-2"),
  row("Aachen", "NW", "2026-11-25", "NA", "NA", "SARS-CoV-2"), // no sample that day
  row("Aachen", "NW", "2026-11-24", "10", "NA", "Influenza A"), // not normalized → dropped
  row("Aachen", "NW", "2026-11-24", "30", "31", "Influenza B"),
  row("Aachen", "NW", "2026-11-24", "40", "41", "Influenza A+B"), // sum, skipped
  // Aachen reports RSV both ways; only the A+B sum is kept.
  row("Aachen", "NW", "2026-11-24", "500", "520", "RSV A+B"),
  row("Aachen", "NW", "2026-11-24", "700", "720", "RSV A/B"),
  row("Bonn", "NW", "2026-11-24", "900", "910", "RSV A/B"),
  row("Berlin Ruhleben", "BE", "2026-11-24", "5", "6", "SARS-CoV-2"),
  row("Nowhere", "XX", "2026-11-24", "1", "2", "SARS-CoV-2"),
].join("\n");

test("every federal state has a map centroid", () => {
  const de = new Set(STATIC_CENTROIDS.filter((c) => c.country === "DE").map((c) => c.admin1));
  assert.deepEqual([...de].sort(), Object.values(DE_STATES).sort());
});

test("AMELAG rows map to canonical rows with one RSV assay per plant", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "amelag-test-"));
  const file = path.join(dir, "amelag.tsv");
  await writeFile(file, TSV, "utf8");
  const instance = await DuckDBInstance.create(":memory:");
  const conn = await instance.connect();
  const sql = amelagSelect("2026-12-07 00:00:00", file);
  const columns = await query<{ column_name: string }>(conn, `DESCRIBE ${sql}`);
  assert.deepEqual(columns.map((c) => c.column_name), [...CANONICAL_COLUMNS]);
  const rows = await query<Record<string, unknown>>(
    conn,
    `SELECT site_id, admin1, pathogen, value_raw, sample_date::VARCHAR AS d, population_served
     FROM (${sql}) ORDER BY site_id, pathogen`,
  );
  assert.deepEqual(
    rows.map((r) => `${r.site_id} ${r.admin1} ${r.pathogen} ${r.value_raw}`),
    [
      "amelag_de:Aachen Nordrhein-Westfalen influenza_b 31",
      "amelag_de:Aachen Nordrhein-Westfalen rsv 520",
      "amelag_de:Aachen Nordrhein-Westfalen sars_cov_2 204.6",
      "amelag_de:Berlin Ruhleben Berlin sars_cov_2 6",
      "amelag_de:Bonn Nordrhein-Westfalen rsv 910",
      // Unknown state codes pass through rather than being dropped.
      "amelag_de:Nowhere XX sars_cov_2 2",
    ],
  );
  assert.equal(rows[0].d, "2026-11-24");
  assert.equal(rows[0].population_served, 1000);
});
