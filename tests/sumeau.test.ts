import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { DuckDBInstance } from "@duckdb/node-api";
import { CANONICAL_COLUMNS } from "../ingestion/connectors/types";
import {
  FR_REGION_BY_PLANT,
  parseStations,
  plantSlug,
  sumeauSelect,
} from "../ingestion/connectors/sumeau-fr";
import { query } from "../ingestion/lib/duck";

// Same layout as Odissé's sum-eau-indicateurs CSV export (BOM, ';', wide by plant).
const CSV = `﻿date_complet;semaine;national_12;national_54;amiens;tours_la_riche_la_grange_david;new_plant;region_corse
2026-11-09;2026-S46;5661.4;5372.6;4420.01;;12.5;1523.5
2026-11-02;2026-S45;4662.4;3748.6;3706.31;2935.5;;1314.9
`;

// Shaped like the sumeau_stations records (only the fields the connector reads).
const STATIONS = [
  { nom: "AMIENS", population: 160240, centroide: { lat: 49.91, lon: 2.25 } },
  // Spelled differently from the indicators column label; the slug still matches.
  { nom: "TOURS- LA RICHE LA GRANGE DAVID", population: 286087, centroide: { lat: 47.39, lon: 0.65 } },
  { nom: "NOWHERE", population: 1, centroide: { lat: 0, lon: 0 } },
  { nom: "", population: 1, centroide: { lat: 48, lon: 2 } },
];

test("plant names slug the way Odissé names its columns", () => {
  assert.equal(plantSlug("STEU DE: BREST (ZONE-PORTUAIRE)"), "steu_de_brest_zone_portuaire");
  assert.equal(plantSlug("ANGLET (PONT DE L'AVEUGLE No2)"), "anglet_pont_de_l_aveugle_no2");
  assert.equal(plantSlug("TOURS, LA RICHE LA GRANGE DAVID"), "tours_la_riche_la_grange_david");
  assert.equal(plantSlug("BESANÇON - PORT-DOUVOT"), "besancon_port_douvot");
  assert.equal(Object.keys(FR_REGION_BY_PLANT).length, 55);
  assert.equal(new Set(Object.values(FR_REGION_BY_PLANT)).size, 13); // every metropolitan region
});

test("stations outside metropolitan France or without a name are dropped", () => {
  assert.deepEqual(parseStations(STATIONS).map((p) => p.slug), [
    "amiens",
    "tours_la_riche_la_grange_david",
  ]);
});

test("SUM'Eau wide rows become one canonical row per plant-week", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "sumeau-test-"));
  const file = path.join(dir, "sumeau.csv");
  await writeFile(file, CSV, "utf8");
  const instance = await DuckDBInstance.create(":memory:");
  const conn = await instance.connect();
  try {
    const sql = sumeauSelect("2026-12-07 00:00:00", parseStations(STATIONS), file);
    const columns = await query<{ column_name: string }>(conn, `DESCRIBE ${sql}`);
    assert.deepEqual(columns.map((c) => c.column_name), [...CANONICAL_COLUMNS]);
    const rows = await query<Record<string, unknown>>(
      conn,
      `SELECT * EXCLUDE (sample_date, retrieved_at), sample_date::VARCHAR AS sample_date
       FROM (${sql}) ORDER BY site_id, sample_date`,
    );
    // National/regional aggregates are not plants; blank cells are not measurements.
    assert.deepEqual(
      rows.map((r) => `${r.site_id} ${r.sample_date} ${r.value_raw}`),
      [
        "sumeau_fr:amiens 2026-11-02 3706.31",
        "sumeau_fr:amiens 2026-11-09 4420.01",
        "sumeau_fr:new_plant 2026-11-09 12.5",
        "sumeau_fr:tours_la_riche_la_grange_david 2026-11-02 2935.5",
      ],
    );
    const [amiens, , unknown, tours] = rows;
    assert.equal(amiens.admin1, "Hauts-de-France");
    assert.equal(amiens.site_name, "AMIENS");
    assert.equal(amiens.population_served, 160240);
    assert.equal(amiens.lat, 49.91);
    assert.equal(tours.admin1, "Centre-Val de Loire");
    // A plant SpF adds later keeps its data but has no region or position until mapped.
    assert.equal(unknown.admin1, null);
    assert.equal(unknown.lat, null);
    for (const r of rows) {
      assert.equal(r.country, "FR");
      assert.equal(r.pathogen, "sars_cov_2");
      assert.equal(r.metric_type, "concentration");
    }
  } finally {
    conn.close();
    await rm(dir, { recursive: true, force: true });
  }
});
