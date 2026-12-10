import assert from "node:assert/strict";
import { test } from "node:test";
import { deflateRawSync } from "node:zlib";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { DuckDBInstance } from "@duckdb/node-api";
import { CANONICAL_COLUMNS } from "../ingestion/connectors/types";
import { sciensanoSelect } from "../ingestion/connectors/sciensano-be";
import { bagSelect, baselSelect } from "../ingestion/connectors/bag-ch";
import { DK_NATIONAL, DK_REGIONS, parseSsiArchive, ssiSelect } from "../ingestion/connectors/ssi-dk";
import { SE_PLANTS, findCsvLink, sluSelect } from "../ingestion/connectors/slu-se";
import { CO_PLANTS, cdpheSelect, denverDate, parseFeatures, rowsToCsv } from "../ingestion/connectors/cdphe-co";
import { SCOT_PLANTS, phsSelect } from "../ingestion/connectors/phs-scot";
import { unzip } from "../ingestion/lib/unzip";
import { query } from "../ingestion/lib/duck";

async function fixture(files: Record<string, string>): Promise<Record<string, string>> {
  const dir = await mkdtemp(path.join(tmpdir(), "eu-conn-test-"));
  const out: Record<string, string> = {};
  for (const [name, body] of Object.entries(files)) {
    out[name] = path.join(dir, name);
    await writeFile(out[name], body, "utf8");
  }
  return out;
}

async function run(sql: string) {
  const conn = await (await DuckDBInstance.create(":memory:")).connect();
  const cols = await query<{ column_name: string }>(conn, `DESCRIBE ${sql}`);
  assert.deepEqual(cols.map((c) => c.column_name), [...CANONICAL_COLUMNS]);
  return query<Record<string, unknown>>(
    conn,
    `SELECT site_id, country, admin1, pathogen, sample_date::VARCHAR AS d, value_raw, lat, lon,
            population_served FROM (${sql}) ORDER BY site_id, pathogen, d`,
  );
}

// ---- Belgium (Sciensano WFS) ------------------------------------------------------------
const BE_HEAD = "FID,siteID,siteName,polygonID,collDTStart,measure,value,unit,quality,geom";
const be = (site: string, date: string, measure: string, value: string, unit = "Gene copy per millilitre", q = "No quality concern") =>
  ["x", site, site === "BE_F_TP_020" ? "Gent" : "Namur", `${site}_2025`, `${date}T08:00:00`, `"${measure}"`, value, unit, q, '"POINT (3.68 51.05)"'].join(",");

test("Sciensano: replicate/gene means, RSV A+B sum, units in gc/L, region from id", async () => {
  const f = await fixture({
    covid: [
      BE_HEAD,
      be("BE_F_TP_020", "2026-11-23", "SARS-CoV-2 E gene", "10"),
      be("BE_F_TP_020", "2026-11-23", "SARS-CoV-2 E gene", "20"),
      be("BE_F_TP_020", "2026-11-23", "SARS-CoV-2 nucleocapsid gene, allele 2", "30"),
      be("BE_F_TP_020", "2026-11-16", "SARS-CoV-2 E gene", "33", "PCR cycle threshold"), // Ct → dropped
      be("BERW9209404", "2026-11-23", "SARS-CoV-2 E gene", "5", undefined, "Quality concerns"), // dropped
    ].join("\n"),
    flu: [BE_HEAD, be("BE_F_TP_020", "2026-11-23", "Influenza virus type A", "0.5")].join("\n"),
    rsv: [
      BE_HEAD,
      be("BE_F_TP_020", "2026-11-23", "Human respiratory syncytial virus type A", "1"),
      be("BE_F_TP_020", "2026-11-23", "Human respiratory syncytial virus type B", "2"),
      be("BERW9209404", "2026-11-23", "Human respiratory syncytial virus type A", "4"), // B missing → dropped
    ].join("\n"),
    catch: "polygonID,siteID,popServ\nBE_F_TP_020_2025,BE_F_TP_020,242877",
  });
  const rows = await run(
    sciensanoSelect("2026-12-07 00:00:00", { covid: f.covid, influenza: f.flu, rsv: f.rsv, catchments: f.catch }),
  );
  assert.deepEqual(
    rows.map((r) => [r.site_id, r.admin1, r.pathogen, r.d, r.value_raw, r.population_served]),
    [
      ["sciensano_be:BE_F_TP_020", "Flanders", "influenza_a", "2026-11-23", 500, 242877],
      ["sciensano_be:BE_F_TP_020", "Flanders", "rsv", "2026-11-23", 3000, 242877],
      // E-gene replicate mean 15, N2 30 → gene mean 22.5 gc/mL = 22,500 gc/L.
      ["sciensano_be:BE_F_TP_020", "Flanders", "sars_cov_2", "2026-11-23", 22500, 242877],
    ],
  );
  assert.equal(rows[0].lat, 51.05);
  assert.equal(rows[0].lon, 3.68);
});

// ---- Switzerland (BAG + Basel-Stadt) ----------------------------------------------------
test("BAG: drops NA days, maps viruses and Liechtenstein, keeps plant coordinates", async () => {
  const head =
    "valueCategory,temporal,temporal_type,georegion1,georegion1_type,georegion2,georegion2_type,flow,conc,pop,value,belowLoq";
  const f = await fixture({
    bag: [
      head,
      "sars-cov-2,2026-11-22,date,ZH,canton,werdhoelzli,wastewater_treatment_plant,1,1,471000,6.5e12,FALSE",
      "sars-cov-2,2026-11-23,date,ZH,canton,werdhoelzli,wastewater_treatment_plant,NA,NA,471000,NA,FALSE",
      "respiratory_syncytial_virus,2026-11-22,date,FL,country,liechtenstein,wastewater_treatment_plant,1,1,39315,0,TRUE",
      "influenza_b,2026-11-22,date,XX,canton,newplant,wastewater_treatment_plant,1,1,1000,7,FALSE",
    ].join("\n"),
    bs: "datum;sc2_pro100000;sc2_pro100000_median7t;7t_median_bs_bl\n2026-12-06;5.4e13;4.3e13;4.0\n2026-12-05;;;4.0",
  });
  const rows = await run(bagSelect("2026-12-07 00:00:00", f.bag));
  assert.deepEqual(
    rows.map((r) => [r.site_id, r.country, r.admin1, r.pathogen, r.value_raw]),
    [
      ["bag_ch:liechtenstein", "LI", "Liechtenstein", "rsv", 0],
      ["bag_ch:newplant", "CH", "XX", "influenza_b", 7], // unknown plant kept, no coordinates
      ["bag_ch:werdhoelzli", "CH", "Zurich", "sars_cov_2", 6.5e12],
    ],
  );
  assert.equal(rows[2].lat, 47.398);
  assert.equal(rows[1].lat, null);

  const bs = await run(baselSelect("2026-12-07 00:00:00", f.bs));
  assert.deepEqual(bs.map((r) => [r.site_id, r.admin1, r.d, r.value_raw]), [
    ["bag_ch:basel_kl_bs", "Basel-Stadt", "2026-12-06", 5.4e13],
  ]);
});

// ---- Denmark (SSI zip) ------------------------------------------------------------------
/** Build a deflate zip in memory (one local header + central directory entry per file). */
function makeZip(files: Record<string, string>): Buffer {
  const locals: Buffer[] = [];
  const central: Buffer[] = [];
  let offset = 0;
  for (const [name, body] of Object.entries(files)) {
    const data = deflateRawSync(Buffer.from(body));
    const n = Buffer.from(name);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(8, 8);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(body.length, 22);
    local.writeUInt16LE(n.length, 26);
    const cd = Buffer.alloc(46);
    cd.writeUInt32LE(0x02014b50, 0);
    cd.writeUInt16LE(8, 10);
    cd.writeUInt32LE(data.length, 20);
    cd.writeUInt32LE(body.length, 24);
    cd.writeUInt16LE(n.length, 28);
    cd.writeUInt32LE(offset, 42);
    locals.push(local, n, data);
    central.push(cd, n);
    offset += 30 + n.length + data.length;
  }
  const cdBuf = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(Object.keys(files).length, 8);
  end.writeUInt16LE(Object.keys(files).length, 10);
  end.writeUInt32LE(cdBuf.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, cdBuf, end]);
}

test("SSI: reads regional SARS-CoV-2 and national flu A out of the weekly zip", async () => {
  const zip = makeZip({
    "SARS-CoV-2 koncentration/2026-12-02_region_wastewater_data_sarscov2.csv":
      "region,date,week,rna_mean_faeces,ci_low_rna,ci_high_rna,level,lab\n" +
      "Region Zealand,2026-11-17,2026-W47,2227.22,711.37,6973.11,Medium level,SSI\n" +
      "Region Zealand,2026-11-24,2026-W48,NA,NA,NA,,SSI\n",
    "SARS-CoV-2 koncentration/2026-12-02_dk_wastewater_data_influenza.csv":
      "date,week,matrix_faeces,ci_low_rna,ci_high_rna,level,lab\n2026-11-24,2026-W48,6.85,3.92,11.98,Very low level,SSI\n",
    "SARS-CoV-2 koncentration/2026-12-02_dk_wastewater_data_sarscov2.csv":
      "date,week,rna_mean_faeces,ci_low_rna,ci_high_rna,level,lab\n2026-11-17,2026-W47,2305.96,1,2,Medium level,SSI\n",
  });
  const files = unzip(zip);
  assert.equal(files.size, 3);
  const parsed = parseSsiArchive(files);
  // National SARS-CoV-2 is not ingested (it would double-count the regions).
  assert.deepEqual(parsed, [
    { region: "Region Zealand", pathogen: "sars_cov_2", date: "2026-11-17", value: 2227.22 },
    { region: null, pathogen: "influenza_a", date: "2026-11-24", value: 6.85 },
  ]);
  const rows = await run(ssiSelect("2026-12-07 00:00:00", parsed, "https://example.org"));
  assert.deepEqual(rows.map((r) => [r.admin1, r.pathogen, r.lat]), [
    [DK_NATIONAL.admin1, "influenza_a", DK_NATIONAL.lat],
    ["Region Zealand", "sars_cov_2", DK_REGIONS["Region Zealand"].lat],
  ]);
});

// ---- Sweden (SLU via pathogens.se) ------------------------------------------------------
test("SLU: copies/person/day, drops invalid/NA and other targets, keeps negatives as 0", async () => {
  const head = "target,sample,sampling_date,city,inhabitants,copies_l,copies_day_inhabitant,pmmov_normalised,category,flow";
  const f = await fixture({
    slu: [
      head,
      "SARS CoV-2,w48y26upp,2026-11-23,Uppsala,180000,52000,3.1e7,1.2,Positive sample,45000000",
      "RSV,w48y26upp,2026-11-23,Uppsala,180000,0,0,0,Negative sample,45000000",
      "Influenza A virus,w48y26upp,2026-11-23,Uppsala,180000,NA,NA,NA,Invalid sample,45000000", // dropped
      "Influenza B virus,w48y26lul,2026-11-23,Lulea,77000,800,NA,0.1,Positive sample,NA", // no flow → dropped
      "PMMoV,w48y26upp,2026-11-23,Uppsala,180000,9e6,5e9,1000,Positive sample,45000000", // not a target
      "Norovirus GII,w48y26upp,2026-11-23,Uppsala,180000,9e4,5e6,10,Positive sample,45000000", // not a target
      "Influenza A virus,w48y26new,2026-11-23,Newtown,1000,10,7,0.1,Positive sample,1", // unknown plant kept
    ].join("\n"),
  });
  const rows = await run(sluSelect("2026-12-09 00:00:00", f.slu));
  assert.deepEqual(
    rows.map((r) => [r.site_id, r.country, r.admin1, r.pathogen, r.d, r.value_raw, r.population_served]),
    [
      ["slu_se:newtown", "SE", "Newtown", "influenza_a", "2026-11-23", 7, 1000],
      ["slu_se:uppsala", "SE", "Uppsala", "rsv", "2026-11-23", 0, 180000],
      ["slu_se:uppsala", "SE", "Uppsala", "sars_cov_2", "2026-11-23", 3.1e7, 180000],
    ],
  );
  assert.equal(rows[1].lat, SE_PLANTS.Uppsala.lat);
  assert.equal(
    findCsvLink('<a href="/media/dashboard_data/data_2026-12-08_Dpu7nJW.csv">'),
    "https://www.pathogens.se/media/dashboard_data/data_2026-12-08_Dpu7nJW.csv",
  );
  assert.throws(() => findCsvLink("<p>no link</p>"));
});

// ---- Colorado (CDPHE ArcGIS) ------------------------------------------------------------
test("CDPHE: Lab Phase 3 only, Denver calendar day, own US-CO series", async () => {
  // 2026-12-03 00:00 in Denver (MST) = 07:00 UTC; summer dates are 06:00 UTC (MDT).
  const dec3 = Date.UTC(2026, 11, 3, 7);
  const jul1 = Date.UTC(2026, 6, 1, 6);
  assert.equal(denverDate(dec3), "2026-12-03");
  assert.equal(denverDate(jul1), "2026-07-01");
  const at = (a: Record<string, unknown>) => ({ attributes: a });
  const rows = parseFeatures([
    at({ utility: "Boulder", pcr_target: "FLUBV", measure_date: dec3, viral_conc_raw_LP3: 54300, lab_phase: "Lab Phase 3" }),
    at({ utility: "Boulder", pcr_target: "RSV", measure_date: jul1, viral_conc_raw_LP3: 600, lab_phase: "Lab Phase 3" }), // non-detect → 0
    at({ utility: "Boulder", pcr_target: "RSV", measure_date: jul1, viral_conc_raw_LP2: 9, lab_phase: "Lab Phase 2" }), // old method
    at({ utility: "Boulder", pcr_target: "WNV", measure_date: dec3, viral_conc_raw_LP3: 5, lab_phase: "Lab Phase 3" }), // not tracked
    at({ utility: "Boulder", pcr_target: "FLUAV", measure_date: dec3, viral_conc_raw_LP3: null, lab_phase: "Lab Phase 3" }), // no value
    at({ utility: "New, Town", pcr_target: "sars-cov-2", measure_date: dec3, viral_conc_raw_LP3: 7000, lab_phase: "Lab Phase 3" }),
  ]);
  assert.equal(rows.length, 3);
  const f = await fixture({ co: rowsToCsv(rows) });
  const out = await run(cdpheSelect("2026-12-09 00:00:00", f.co));
  assert.deepEqual(
    out.map((r) => [r.site_id, r.country, r.admin1, r.pathogen, r.d, r.value_raw]),
    [
      ["cdphe_co:boulder", "US-CO", "Boulder", "influenza_b", "2026-12-03", 54300],
      ["cdphe_co:boulder", "US-CO", "Boulder", "rsv", "2026-07-01", 0],
      ["cdphe_co:new_town", "US-CO", "Colorado", "sars_cov_2", "2026-12-03", 7000],
    ],
  );
  assert.equal(out[0].lat, CO_PLANTS.Boulder.lat);
  assert.equal(out[2].lat, null);
});

// ---- Scotland (PHS open data) -----------------------------------------------------------
test("PHS Scotland: Mgc/p/d → copies/person/day, Tuesday of the Sat–Fri week, drops NA", async () => {
  const head = "Season,ISOyear,WeekBeginning,WeekEnding,WastewaterTreatmentWork,Average(Mgc),Average(Mgc)QF,PercentCoverage";
  const f = await fixture({
    phs: [
      head,
      "2026/27,2026,20261128,20261204,Seafield,38.5,,100",
      "2026/27,2026,20261128,20261204,Perth,0,,100", // non-detect kept as 0
      "2026/27,2026,20261128,20261204,Hawick,NA,:,0", // no sample → dropped
      "2026/27,2026,20261128,20261204,New Works,2.5,,100", // unknown plant kept
    ].join("\n"),
  });
  const rows = await run(phsSelect("2026-12-10 00:00:00", f.phs));
  assert.deepEqual(
    rows.map((r) => [r.site_id, r.country, r.admin1, r.pathogen, r.d, r.value_raw, r.population_served]),
    [
      ["phs_scot:new_works", "GB-SCT", "Scotland", "sars_cov_2", "2026-12-01", 2.5e6, null],
      ["phs_scot:perth", "GB-SCT", "NHS Tayside", "sars_cov_2", "2026-12-01", 0, 50990],
      ["phs_scot:seafield", "GB-SCT", "NHS Lothian", "sars_cov_2", "2026-12-01", 38.5e6, 605569],
    ],
  );
  assert.equal(rows[2].lat, SCOT_PLANTS.Seafield.lat);
});
