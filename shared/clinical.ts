// Clinical (healthcare-based) surveillance from CDC / HHS: hospital admissions, ED visits,
// test positivity, and the archived COVID-19 case series. Kept apart from the wastewater
// `Measurement` model because the grain is different: one value per jurisdiction per
// MMWR week (Sunday–Saturday), always keyed by the week-ending Saturday.

import type { Pathogen } from "./schema";

/** Clinical surveillance reports influenza as a whole, not by A/B subtype. */
export const CLINICAL_PATHOGENS = ["sars_cov_2", "influenza", "rsv"] as const;
export type ClinicalPathogen = (typeof CLINICAL_PATHOGENS)[number];

export const CLINICAL_PATHOGEN_LABELS: Record<ClinicalPathogen, string> = {
  sars_cov_2: "COVID-19",
  influenza: "Influenza",
  rsv: "RSV",
};

/** Wastewater pathogen to overlay on a clinical chart (flu → influenza A, the US target). */
export const WASTEWATER_PATHOGEN_FOR: Record<ClinicalPathogen, Pathogen> = {
  sars_cov_2: "sars_cov_2",
  influenza: "influenza_a",
  rsv: "rsv",
};

export const CLINICAL_METRICS = [
  "hosp_admissions_per100k",
  "hosp_admissions",
  "ed_visits_pct",
  "test_positivity_pct",
  "cases",
  "deaths",
] as const;
export type ClinicalMetric = (typeof CLINICAL_METRICS)[number];

export interface ClinicalMetricInfo {
  label: string;
  unit: string;
  description: string;
}

export const CLINICAL_METRIC_INFO: Record<ClinicalMetric, ClinicalMetricInfo> = {
  hosp_admissions_per100k: {
    label: "Admissions per 100k",
    unit: "admissions/100k/week",
    description:
      "New laboratory-confirmed hospital admissions per 100,000 residents (NHSN). Comparable across states.",
  },
  hosp_admissions: {
    label: "Hospital admissions",
    unit: "admissions/week",
    description: "New laboratory-confirmed hospital admissions, all ages (NHSN).",
  },
  ed_visits_pct: {
    label: "ED visits %",
    unit: "% of ED visits",
    description:
      "Share of all emergency department visits diagnosed with this pathogen (NSSP).",
  },
  test_positivity_pct: {
    label: "Test positivity",
    unit: "% tests positive",
    description:
      "Share of laboratory tests positive, national only (NREVSS clinical labs).",
  },
  cases: {
    label: "Reported cases",
    unit: "cases/week",
    description:
      "Reported COVID-19 cases. CDC stopped collecting these in May 2023 (archived series).",
  },
  deaths: {
    label: "Reported deaths",
    unit: "deaths/week",
    description:
      "Reported COVID-19 deaths by report week. Archived in May 2023, like cases.",
  },
};

/** `${pathogen}__${metric}` — the key for one clinical series. */
export function clinicalKey(pathogen: string, metric: string): string {
  return `${pathogen}__${metric}`;
}

/** One jurisdiction's file: public/aggregates/clinical/<country>-<admin1>.json */
export interface ClinicalJurisdictionFile {
  country: string;
  admin1: string; // 2-letter code, or "ALL" for national
  name: string;
  series: Record<string, [string, number][]>; // clinicalKey → [weekEndingISO, value][]
}

export interface ClinicalLatest {
  admin1: string;
  week: string;
  value: number;
  prev: number | null; // previous week's value, for week-over-week change
}

export interface ClinicalSourceCoverage {
  source_id: string;
  rows: number;
  min_date: string;
  max_date: string;
  n_sites: number; // jurisdictions (same field name as wastewater coverage)
  pathogens: ClinicalPathogen[];
  metrics: ClinicalMetric[];
  provenance_urls: string[];
  units: string[];
  retrieved_at: string;
}

export interface ClinicalIndex {
  generated_at: string;
  jurisdictions: { country: string; admin1: string; name: string; file: string }[];
  /** clinicalKey → sources and date range, for the controls and provenance line. */
  series: Record<
    string,
    { sources: string[]; provenance_urls: string[]; min_week: string; max_week: string }
  >;
  /** clinicalKey → latest week per jurisdiction (states only), for the overview table. */
  latest: Record<string, ClinicalLatest[]>;
  coverage: ClinicalSourceCoverage[];
}
