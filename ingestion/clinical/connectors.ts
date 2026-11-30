// CDC / HHS clinical surveillance connectors (all Socrata on data.cdc.gov, public domain).
// Each SELECT emits the canonical clinical columns via canonicalizeClinical(): one row per
// (jurisdiction, pathogen, metric, MMWR week), with week_end = the week-ending SATURDAY so
// every series (and the wastewater overlay) lines up on the same x values.
//
//   NHSN Hospital Respiratory Data   ua7e-t2fy  2020-08→  states + national, weekly
//   NSSP ED visit percentages        rdmq-nq56  2022-10→  states + national, weekly
//   NREVSS test positivity           seuz-s2cv  2022-10→  national only, weekly
//   COVID-19 cases & deaths (ARCHIVED) pwn4-m3yp 2020-01→2023-05  states, Thu–Wed weeks

import { usStateCodeSql } from "../lib/centroids";

export interface ClinicalConnector {
  /** Matches SourceManifest.id in shared/sources.ts. */
  id: string;
  selects(retrievedAt: string): string[];
}

export const CLINICAL_COLUMNS = [
  "source_id",
  "country",
  "admin1",
  "pathogen",
  "metric",
  "week_end",
  "value",
  "provenance_url",
  "retrieved_at",
] as const;

/** Enforce clinical column order/types so connectors UNION ALL cleanly. */
export function canonicalizeClinical(innerSelect: string): string {
  return `SELECT
    CAST(source_id AS VARCHAR)      AS source_id,
    CAST(country AS VARCHAR)        AS country,
    CAST(admin1 AS VARCHAR)         AS admin1,
    CAST(pathogen AS VARCHAR)       AS pathogen,
    CAST(metric AS VARCHAR)         AS metric,
    CAST(week_end AS DATE)          AS week_end,
    CAST(value AS DOUBLE)           AS value,
    CAST(provenance_url AS VARCHAR) AS provenance_url,
    CAST(retrieved_at AS TIMESTAMP) AS retrieved_at
  FROM (${innerSelect}) _c
  WHERE week_end IS NOT NULL AND value IS NOT NULL AND admin1 IS NOT NULL`;
}

/** Socrata CSV export URL with SoQL params, e.g. $select / $where (URL-encoded, SQL-quoted). */
export function socrataCsv(dataset: string, params: Record<string, string>): string {
  const qs = Object.entries({ $limit: "1000000", ...params })
    .map(([k, v]) => `${k}=${encodeURIComponent(v)}`)
    .join("&");
  return `https://data.cdc.gov/resource/${dataset}.csv?${qs}`.replace(/'/g, "''");
}

/** Socrata timestamps ("2026-10-31T00:00:00.000") may load as VARCHAR or TIMESTAMP. */
const dateOf = (col: string) => `CAST(substr(CAST(${col} AS VARCHAR), 1, 10) AS DATE)`;

/** NHSN jurisdictions are 2-letter codes plus "USA" (national) and "Region N" (dropped). */
const nhsnAdmin1 = `CASE WHEN jurisdiction = 'USA' THEN 'ALL'
  WHEN length(jurisdiction) = 2 THEN jurisdiction END`;

const NHSN = "ua7e-t2fy";
export const nhsnHrd: ClinicalConnector = {
  id: "cdc_nhsn_hrd",
  selects(retrievedAt) {
    const cols: Record<string, [string, string]> = {
      sars_cov_2: ["totalconfc19newadm", "totalconfc19newadmper100k"],
      influenza: ["totalconfflunewadm", "totalconfflunewadmper100k"],
      rsv: ["totalconfrsvnewadm", "totalconfrsvnewadmper100k"],
    };
    const url = socrataCsv(NHSN, {
      $select: ["jurisdiction", "weekendingdate", ...Object.values(cols).flat()].join(","),
    });
    const items = Object.entries(cols).flatMap(([p, [count, rate]]) => [
      `{p: '${p}', m: 'hosp_admissions', v: TRY_CAST(${count} AS DOUBLE)}`,
      `{p: '${p}', m: 'hosp_admissions_per100k', v: TRY_CAST(${rate} AS DOUBLE)}`,
    ]);
    return [
      canonicalizeClinical(`
        SELECT 'cdc_nhsn_hrd' AS source_id, 'US' AS country, admin1,
               x.p AS pathogen, x.m AS metric, week_end, x.v AS value,
               'https://data.cdc.gov/d/${NHSN}' AS provenance_url,
               TIMESTAMP '${retrievedAt}' AS retrieved_at
        FROM (
          SELECT ${nhsnAdmin1} AS admin1, ${dateOf("weekendingdate")} AS week_end,
                 unnest([${items.join(", ")}]) AS x
          FROM read_csv_auto('${url}', all_varchar = true)
        )`),
    ];
  },
};

const NSSP = "rdmq-nq56";
export const nsspEd: ClinicalConnector = {
  id: "cdc_nssp_ed",
  selects(retrievedAt) {
    const url = socrataCsv(NSSP, {
      $select:
        "week_end,geography,trend_source,percent_visits_covid,percent_visits_influenza,percent_visits_rsv",
      $where: "trend_source in ('State', 'United States')",
    });
    return [
      canonicalizeClinical(`
        SELECT 'cdc_nssp_ed' AS source_id, 'US' AS country, admin1,
               x.p AS pathogen, 'ed_visits_pct' AS metric, week_end, x.v AS value,
               'https://data.cdc.gov/d/${NSSP}' AS provenance_url,
               TIMESTAMP '${retrievedAt}' AS retrieved_at
        FROM (
          SELECT CASE WHEN trend_source = 'United States' THEN 'ALL'
                      ELSE ${usStateCodeSql("geography")} END AS admin1,
                 ${dateOf("week_end")} AS week_end,
                 unnest([
                   {p: 'sars_cov_2', v: TRY_CAST(percent_visits_covid AS DOUBLE)},
                   {p: 'influenza',  v: TRY_CAST(percent_visits_influenza AS DOUBLE)},
                   {p: 'rsv',        v: TRY_CAST(percent_visits_rsv AS DOUBLE)}
                 ]) AS x
          FROM read_csv_auto('${url}', all_varchar = true)
        )`),
    ];
  },
};

const NREVSS = "seuz-s2cv";
export const nrevssPositivity: ClinicalConnector = {
  id: "cdc_nrevss",
  selects(retrievedAt) {
    const url = socrataCsv(NREVSS, {});
    return [
      canonicalizeClinical(`
        SELECT 'cdc_nrevss' AS source_id, 'US' AS country, 'ALL' AS admin1,
               CASE pathogen WHEN 'COVID-19' THEN 'sars_cov_2'
                             WHEN 'Influenza' THEN 'influenza'
                             WHEN 'RSV' THEN 'rsv' END AS pathogen,
               'test_positivity_pct' AS metric,
               ${dateOf("week_end")} AS week_end,
               TRY_CAST(percent_test_positivity AS DOUBLE) AS value,
               'https://data.cdc.gov/d/${NREVSS}' AS provenance_url,
               TIMESTAMP '${retrievedAt}' AS retrieved_at
        FROM read_csv_auto('${url}', all_varchar = true)
        WHERE pathogen IN ('COVID-19', 'Influenza', 'RSV')`),
    ];
  },
};

// Archived weekly cases/deaths. Weeks run Thursday–Wednesday; the 4 days Sun–Wed fall in
// the MMWR week ending the following Saturday (end_date + 3), so that is the week used.
// NYC reports separately from NY and is folded in. Freely associated states (FSM, PW, RMI)
// are dropped as jurisdictions but kept in the national total.
const CASES = "pwn4-m3yp";
export const covidCasesArchive: ClinicalConnector = {
  id: "cdc_covid_cases",
  selects(retrievedAt) {
    const url = socrataCsv(CASES, { $select: "state,end_date,new_cases,new_deaths" });
    return [
      canonicalizeClinical(`
        WITH raw AS (
          SELECT CASE WHEN state = 'NYC' THEN 'NY' ELSE state END AS st,
                 ${dateOf("end_date")} + INTERVAL 3 DAY AS week_end,
                 TRY_CAST(new_cases AS DOUBLE) AS cases,
                 TRY_CAST(new_deaths AS DOUBLE) AS deaths
          FROM read_csv_auto('${url}', all_varchar = true)
        ),
        agg AS (
          SELECT st AS admin1, week_end, sum(cases) AS cases, sum(deaths) AS deaths
          FROM raw WHERE st NOT IN ('FSM', 'PW', 'RMI') GROUP BY 1, 2
          UNION ALL
          SELECT 'ALL', week_end, sum(cases), sum(deaths) FROM raw GROUP BY 2
        )
        SELECT 'cdc_covid_cases' AS source_id, 'US' AS country, admin1,
               'sars_cov_2' AS pathogen, x.m AS metric, week_end, x.v AS value,
               'https://data.cdc.gov/d/${CASES}' AS provenance_url,
               TIMESTAMP '${retrievedAt}' AS retrieved_at
        FROM (SELECT admin1, week_end,
                     unnest([{m: 'cases', v: cases}, {m: 'deaths', v: deaths}]) AS x
              FROM agg)`),
    ];
  },
};

export const CLINICAL_CONNECTORS: ClinicalConnector[] = [
  nhsnHrd,
  nsspEd,
  nrevssPositivity,
  covidCasesArchive,
];

export const CLINICAL_CONNECTOR_BY_ID: Record<string, ClinicalConnector> = Object.fromEntries(
  CLINICAL_CONNECTORS.map((c) => [c.id, c]),
);

// ── County (HSA) ED data for the map ─────────────────────────────────────────────────
// Same NSSP dataset, sub-state rows. CDC computes these per health service area (HSA) and
// repeats the HSA's value on each of its counties. Materialized into its own `cc` table
// (one row per county × pathogen × week) because the grain differs from `c`.

export const COUNTY_COLUMNS = [
  "hsa_id", "hsa_name", "fips", "pathogen", "week_end", "pct", "level",
] as const;

export function canonicalizeCounty(innerSelect: string): string {
  return `SELECT
    CAST(hsa_id AS VARCHAR)   AS hsa_id,
    CAST(hsa_name AS VARCHAR) AS hsa_name,
    CAST(fips AS VARCHAR)     AS fips,
    CAST(pathogen AS VARCHAR) AS pathogen,
    CAST(week_end AS DATE)    AS week_end,
    CAST(pct AS DOUBLE)       AS pct,
    CAST(level AS VARCHAR)    AS level
  FROM (${innerSelect}) _c
  WHERE week_end IS NOT NULL AND fips IS NOT NULL AND hsa_id IS NOT NULL`;
}

/** Days of county history fetched; the writer keeps the latest 52 weeks of it. */
const COUNTY_DAYS = 380;

export const nsspCounty = {
  id: "cdc_nssp_ed_county",
  /** `since` (YYYY-MM-DD) defaults to COUNTY_DAYS before today. */
  select(since = new Date(Date.now() - COUNTY_DAYS * 86_400_000).toISOString().slice(0, 10)): string {
    const url = socrataCsv(NSSP, {
      $select: [
        "hsa_nci_id", "hsa", "fips", "week_end",
        "percent_visits_covid", "percent_visits_influenza", "percent_visits_rsv",
        "ed_covid_level", "ed_flu_level", "ed_rsv_level",
      ].join(","),
      $where: `trend_source = 'HSA' AND week_end >= '${since}'`,
    });
    return canonicalizeCounty(`
      SELECT hsa_nci_id AS hsa_id, hsa AS hsa_name,
             lpad(trim(fips), 5, '0') AS fips,
             x.p AS pathogen, ${dateOf("week_end")} AS week_end,
             TRY_CAST(x.v AS DOUBLE) AS pct, x.l AS level
      FROM (
        SELECT *, unnest([
          {p: 'sars_cov_2', v: percent_visits_covid,     l: ed_covid_level},
          {p: 'influenza',  v: percent_visits_influenza, l: ed_flu_level},
          {p: 'rsv',        v: percent_visits_rsv,       l: ed_rsv_level}
        ]) AS x
        FROM read_csv_auto('${url}', all_varchar = true)
      )`);
  },
};
