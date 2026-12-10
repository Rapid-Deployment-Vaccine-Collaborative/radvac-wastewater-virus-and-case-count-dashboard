import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import type { Connector } from "./types";
import { canonicalize } from "./types";

// Scotland — Public Health Scotland (PHS), COVID-19 wastewater surveillance (samples taken
// and tested with the Scottish Environment Protection Agency, SEPA). Published weekly on the
// NHS Scotland Open Data portal under the UK Open Government Licence (OGL v3).
//
// We use the "COVID-19 Wastewater by Individual Wastewater Treatment Works" resource: one
// row per plant × week, ~110 plants reporting (2020-05 → present), SARS-CoV-2 only.
// Values: `Average(Mgc)`, million gene copies per person per day (Mgc/p/d), i.e. flow- and
// population-normalized. We store copies/person/day (× 1e6), the unit Sweden and NWSS use.
// `NA` (quality flag ":") means no sample that week and is dropped; 0 is a non-detect, kept.
//
// Weeks run Saturday → Friday (WeekBeginning/WeekEnding). We date each value on the Tuesday
// of that week (WeekBeginning + 3 days), so it lands in the Monday-start week holding most
// of its days, as we do for Denmark.
//
// The file name changes with each upload (…_by_wwtw_<date>.csv), but the resource id is
// stable, so we ask the portal's CKAN API for the resource's current download URL.
//
// The file has no health board or location columns. Plant → NHS health board and population
// served come from PHS's archived SEPA file on the same portal (every plant matches);
// coordinates are approximate (the town or works served). Markers are placed at the mean of
// a board's plants, so small errors don't matter.

const RESOURCE_ID = "d53421a7-7467-425f-a7f8-22fa7e81add6";
const RESOURCE_API = `https://www.opendata.nhs.scot/api/3/action/resource_show?id=${RESOURCE_ID}`;
const PROVENANCE =
  "https://www.opendata.nhs.scot/dataset/viral-respiratory-diseases-including-influenza-and-covid-19-data-in-scotland/resource/d53421a7-7467-425f-a7f8-22fa7e81add6";
const COUNTRY = "GB-SCT"; // ISO 3166-2
const UNIT = "copies/person/day";

export interface ScotPlant {
  board: string; // NHS health board → admin1
  population: number;
  lat: number;
  lon: number;
}

const p = (board: string, population: number, lat: number, lon: number): ScotPlant => ({
  board: `NHS ${board}`, population, lat, lon,
});
const AA = "Ayrshire and Arran", BO = "Borders", DG = "Dumfries and Galloway", FI = "Fife",
  FV = "Forth Valley", GR = "Grampian", GGC = "Greater Glasgow and Clyde", HI = "Highland",
  LA = "Lanarkshire", LO = "Lothian", OR = "Orkney", SH = "Shetland", TA = "Tayside",
  WI = "Western Isles";

/** PHS `WastewaterTreatmentWork` → health board, population served and approximate location. */
export const SCOT_PLANTS: Record<string, ScotPlant> = {
  Allanfearn: p(HI, 62058, 57.5, -4.15), // Inverness
  Allers: p(LA, 30137, 55.74, -4.16), // East Kilbride
  Alloa: p(FV, 34758, 56.11, -3.79),
  Alness: p(HI, 9287, 57.69, -4.25),
  Alva: p(FV, 5243, 56.15, -3.8),
  Annan: p(DG, 8256, 54.99, -3.26),
  Ardoch: p(GGC, 46376, 55.95, -4.6), // Dumbarton
  Armadale: p(LO, 12225, 55.9, -3.7),
  Aviemore: p(HI, 3549, 57.19, -3.83),
  Banchory: p(GR, 7626, 57.05, -2.49),
  Banff: p(GR, 10621, 57.66, -2.52),
  Bathgate: p(LO, 13272, 55.9, -3.64),
  Biggar: p(LA, 3023, 55.62, -3.52),
  Blackburn: p(LO, 18993, 55.87, -3.63),
  Blackridge: p(LO, 2136, 55.89, -3.77),
  Blackwood: p(LA, 3935, 55.67, -3.92),
  Blairgowrie: p(TA, 9016, 56.59, -3.34),
  Boness: p(FV, 15349, 56.01, -3.61),
  Bonnybridge: p(FV, 14426, 55.99, -3.89),
  Bothwellbank: p(LA, 21609, 55.81, -4.06),
  Bowhouse: p(FI, 5209, 56.07, -3.56),
  Buckie: p(GR, 13598, 57.68, -2.96),
  Carbarns: p(LA, 42545, 55.77, -3.95), // Wishaw
  Coldstream: p(BO, 2196, 55.65, -2.25),
  Cumnock: p(AA, 13690, 55.45, -4.26),
  Cupar: p(FI, 9078, 56.32, -3.01),
  Dalbeattie: p(DG, 4227, 54.93, -3.82),
  Daldowie: p(GGC, 211013, 55.83, -4.1), // Glasgow east
  Dalmarnock: p(GGC, 142556, 55.84, -4.21), // Glasgow
  Dalmuir: p(GGC, 428173, 55.91, -4.43), // Clydebank / Glasgow north-west
  Dalscone: p(DG, 5548, 55.09, -3.58), // Dumfries
  Denny: p(FV, 11283, 56.02, -3.91),
  Dunbar: p(LO, 9888, 56.0, -2.52),
  Dunblane: p(FV, 8253, 56.19, -3.96),
  Dunfermline: p(FI, 69986, 56.07, -3.45),
  Dunnswood: p(LA, 27032, 55.96, -3.99), // Cumbernauld
  Dunoon: p(HI, 9000, 55.95, -4.92), // Argyll and Bute (NHS Highland)
  Duns: p(BO, 2991, 55.78, -2.34),
  "East Calder": p(LO, 73313, 55.89, -3.47), // Livingston
  Ellon: p(GR, 10445, 57.37, -2.07),
  Erskine: p(GGC, 69455, 55.9, -4.46),
  Eyemouth: p(BO, 5205, 55.87, -2.09),
  Fairlie: p(AA, 1535, 55.75, -4.85),
  Falkirk: p(FV, 70966, 56.0, -3.78),
  Fauldhouse: p(LO, 4911, 55.82, -3.72),
  Forfar: p(TA, 14857, 56.64, -2.89),
  Forres: p(GR, 12563, 57.61, -3.61),
  "Fort William": p(HI, 8222, 56.82, -5.1),
  Fraserburgh: p(GR, 17883, 57.69, -2.0),
  Galashiels: p(BO, 14921, 55.62, -2.81),
  Girvan: p(AA, 7721, 55.24, -4.86),
  "Grantown on Spey": p(HI, 2347, 57.33, -3.61),
  Guardbridge: p(FI, 4599, 56.36, -2.89),
  Haddington: p(LO, 9000, 55.96, -2.78),
  Hamilton: p(LA, 51156, 55.78, -4.04),
  Harthill: p(LA, 3705, 55.86, -3.75),
  Hatton: p(TA, 194131, 56.48, -2.85), // Dundee
  Hawick: p(BO, 14679, 55.42, -2.79),
  Helensburgh: p(HI, 12814, 56.0, -4.73), // Argyll and Bute (NHS Highland)
  Huntly: p(GR, 5191, 57.45, -2.79),
  Inverclyde: p(GGC, 75134, 55.95, -4.76), // Greenock
  Inverurie: p(GR, 10938, 57.28, -2.37),
  "Ironmill Bay": p(FI, 17128, 56.04, -3.5), // Dunfermline south
  Jedburgh: p(BO, 4000, 55.48, -2.55),
  Kelso: p(BO, 7070, 55.6, -2.43),
  Kincardine: p(FI, 3004, 56.07, -3.72),
  Kinneil: p(FV, 40416, 56.01, -3.64), // Grangemouth / Bo'ness
  Kirkcaldy: p(FI, 51344, 56.11, -3.16),
  Kirkwall: p(OR, 7757, 58.98, -2.96),
  Lanark: p(LA, 10509, 55.67, -3.78),
  Langholm: p(DG, 2207, 55.15, -3.0),
  Largs: p(AA, 12865, 55.79, -4.87),
  Lerwick: p(SH, 7843, 60.15, -1.15),
  Lesmahagow: p(LA, 4361, 55.64, -3.89),
  Levenmouth: p(FI, 116205, 56.19, -3.0),
  Linlithgow: p(LO, 12531, 55.98, -3.6),
  "Loch Ryan": p(DG, 11116, 54.9, -5.02), // Stranraer
  Lockerbie: p(DG, 4128, 55.12, -3.36),
  Lossiemouth: p(GR, 37651, 57.72, -3.28), // Elgin / Lossiemouth
  Mauldslie: p(LA, 17044, 55.73, -3.87), // Carluke
  Maybole: p(AA, 4484, 55.35, -4.68),
  Meadowhead: p(AA, 190898, 55.6, -4.68), // Irvine / Kilmarnock / Ayr
  Montrose: p(TA, 14789, 56.71, -2.47),
  Muirkirk: p(AA, 1604, 55.52, -4.07),
  Nairn: p(HI, 9729, 57.58, -3.87),
  Neilston: p(GGC, 5502, 55.78, -4.43),
  "New Cumnock": p(AA, 3471, 55.4, -4.19),
  Newbridge: p(LO, 24821, 55.94, -3.41), // Edinburgh west
  Newburgh: p(FI, 2327, 56.35, -3.24),
  "Newport & Tayport": p(FI, 7810, 56.44, -2.9),
  "Newtown St Boswell": p(BO, 1463, 55.58, -2.67),
  Nigg: p(GR, 218123, 57.13, -2.07), // Aberdeen
  Oban: p(HI, 8500, 56.41, -5.47), // Argyll and Bute (NHS Highland)
  Paisley: p(GGC, 82387, 55.85, -4.42),
  Peebles: p(BO, 8352, 55.65, -3.19),
  Penicuik: p(LO, 12402, 55.83, -3.22),
  Persley: p(GR, 38352, 57.18, -2.15), // Aberdeen north
  Perth: p(TA, 50990, 56.4, -3.43),
  Peterhead: p(GR, 22492, 57.5, -1.78),
  Philipshill: p(LA, 43889, 55.78, -4.16), // East Kilbride
  Sanquhar: p(DG, 1784, 55.37, -3.92),
  Seafield: p(LO, 605569, 55.97, -3.14), // Edinburgh
  Selkirk: p(BO, 5621, 55.55, -2.84),
  Shieldhall: p(GGC, 376856, 55.86, -4.34), // Glasgow south-west
  Shotts: p(LA, 8248, 55.82, -3.8),
  Skellyton: p(LA, 14740, 55.74, -3.97), // Larkhall
  Springfield: p(FI, 2453, 56.29, -3.05),
  "St Andrews": p(FI, 15876, 56.34, -2.8),
  Stevenston: p(AA, 69291, 55.64, -4.75),
  Stirling: p(FV, 48428, 56.12, -3.94),
  Stonehouse: p(LA, 5042, 55.7, -4.0),
  Stornoway: p(WI, 7247, 58.21, -6.39),
  Strathaven: p(LA, 6957, 55.68, -4.07),
  Swinstie: p(LA, 10508, 55.8, -3.9), // Cleland / Newmains
  Thurso: p(HI, 7831, 58.59, -3.52),
  Tillicoultry: p(FV, 6253, 56.15, -3.74),
  Troqueer: p(DG, 24294, 55.06, -3.62), // Dumfries
  Turriff: p(GR, 5501, 57.54, -2.46),
  Uplawmoor: p(GGC, 620, 55.77, -4.5),
  Whitburn: p(LO, 12675, 55.86, -3.69),
  Wick: p(HI, 6851, 58.44, -3.09),
  Winchburgh: p(LO, 3860, 55.96, -3.47),
};

const sql = (s: string) => `'${s.replace(/'/g, "''")}'`;

/** Reads PHS's per-plant CSV (a temp file in production, a fixture in tests). */
export function phsSelect(retrievedAt: string, csv: string): string {
  const plants = Object.entries(SCOT_PLANTS)
    .map(([k, v]) => `(${sql(k)}, ${sql(v.board)}, ${v.population}, ${v.lat}, ${v.lon})`)
    .join(", ");
  return canonicalize(`
    WITH plants AS (
      SELECT * FROM (VALUES ${plants}) AS t(plant, board, population, lat, lon)
    )
    SELECT
      'phs_scot'                                  AS source_id,
      'phs_scot:' || regexp_replace(lower(r.WastewaterTreatmentWork), '[^a-z0-9]+', '_', 'g') AS site_id,
      r.WastewaterTreatmentWork                   AS site_name,
      '${COUNTRY}'                                AS country,
      coalesce(p.board, 'Scotland')               AS admin1,
      NULL                                        AS admin2,
      p.lat                                       AS lat,
      p.lon                                       AS lon,
      p.population                                AS population_served,
      'sars_cov_2'                                AS pathogen,
      strptime(r.WeekBeginning, '%Y%m%d')::DATE + 3 AS sample_date,
      TRY_CAST(r."Average(Mgc)" AS DOUBLE) * 1e6  AS value_raw,
      '${UNIT}'                                   AS unit_raw,
      'copies_per_capita'                         AS metric_type,
      true                                        AS flow_normalized,
      false                                       AS pmmov_normalized,
      '${PROVENANCE}'                             AS provenance_url,
      TIMESTAMP '${retrievedAt}'                  AS retrieved_at
    FROM read_csv('${csv}', header = true, all_varchar = true) r
    LEFT JOIN plants p ON r.WastewaterTreatmentWork = p.plant
    WHERE TRY_CAST(r."Average(Mgc)" AS DOUBLE) IS NOT NULL
      AND regexp_matches(r.WeekBeginning, '^\\d{8}$')
  `);
}

const REQUIRED = ["WeekBeginning", "WastewaterTreatmentWork", "Average(Mgc)"];

async function downloadCsv(): Promise<string> {
  const headers = { "User-Agent": "Mozilla/5.0 (wastewater-dashboard ingest)" };
  const meta = await fetch(RESOURCE_API, { headers, signal: AbortSignal.timeout(60_000) });
  if (!meta.ok) throw new Error(`PHS resource API: HTTP ${meta.status}`);
  const url = ((await meta.json()) as { result?: { url?: string } }).result?.url;
  if (!url || !/^https:\/\/www\.opendata\.nhs\.scot\//.test(url))
    throw new Error(`PHS resource API: unexpected download URL ${url}`);
  const res = await fetch(url, { headers, signal: AbortSignal.timeout(120_000) });
  if (!res.ok) throw new Error(`PHS CSV: HTTP ${res.status}`);
  const body = Buffer.from(await res.arrayBuffer());
  const head = body.subarray(0, 300).toString("utf8").replace(/^﻿/, "").split(/\r?\n/)[0].split(",");
  for (const col of REQUIRED)
    if (!head.includes(col)) throw new Error(`PHS CSV: missing column "${col}"`);
  const file = path.join(await mkdtemp(path.join(tmpdir(), "phs-scot-")), "wwtw.csv");
  await writeFile(file, body);
  return file;
}

export const phsScot: Connector = {
  id: "phs_scot",
  async selects(retrievedAt: string) {
    return [phsSelect(retrievedAt, await downloadCsv())];
  },
};
