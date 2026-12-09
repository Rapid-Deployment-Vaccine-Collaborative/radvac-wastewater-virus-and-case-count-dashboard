// Types + loaders for the pre-built JSON aggregates served from /public/aggregates.
// These are produced by the ingestion pipeline (ingestion/lib/writers.ts).

import type { Pathogen } from "@shared/schema";
import type { Topology } from "topojson-specification";
import type {
  ClinicalCountyMap,
  ClinicalIndex,
  ClinicalJurisdictionFile,
  ClinicalStateMap,
} from "@shared/clinical";

export interface RegionMarker {
  country: string;
  admin1: string;
  pathogen: Pathogen;
  value: number; // mean within-site percentile (0-100) in the region's latest week
  value_28d: number; // same, averaged over the last 28 days (context)
  week: string; // Monday starting that latest week
  n_sites_week: number; // sites that reported in that week
  n_sites: number; // sites reporting in the last 28 days (marker size)
  latest_date: string;
  lat: number;
  lon: number;
  sources: string[]; // contributing source_ids (provenance)
}

/** key = `${country}__${admin1|ALL}__${pathogen}` → [weekISO, value][] */
export type Trends = Record<string, [string, number][]>;

/** Trends in each source's own units: weekly median across sites of per-site weekly medians. */
export interface TrendsUnits {
  units: Record<string, string>; // `${country}__${pathogen}` → unit
  series: Trends; // same keys as Trends
}

export interface SourceCoverage {
  source_id: string;
  rows: number;
  min_date: string;
  max_date: string;
  n_sites: number;
  pathogens: Pathogen[];
  provenance_urls: string[]; // exact dataset URLs the rows were fetched from
  units: string[]; // raw units as published
  retrieved_at: string;
}

export interface Meta {
  total_rows: number;
  pathogens: Pathogen[];
  countries: string[];
  generated_at: string;
}

/** seasonal[country][pathogen] = weekly (per-site) national median, one array per year. */
export interface SeasonalEntry {
  unit: string;
  sources: string[]; // contributing source_ids (provenance)
  provenance_urls: string[]; // exact dataset URLs
  // [fractionalMonth(1-13), median value (source units), n_sites, mean within-site activity 0-100]
  years: Record<string, [number, number, number, number][]>;
}
export type Seasonal = Record<string, Record<string, SeasonalEntry>>;

async function getJson<T>(name: string): Promise<T> {
  const res = await fetch(`/aggregates/${name}`, { cache: "no-store" });
  if (!res.ok) throw new Error(`failed to load ${name}: ${res.status}`);
  return res.json() as Promise<T>;
}

export const loadRegions = () => getJson<RegionMarker[]>("regions.json");
export const loadTrends = () => getJson<Trends>("trends.json");
export const loadTrendsUnits = () => getJson<TrendsUnits>("trends_units.json");
export const loadCoverage =() => getJson<SourceCoverage[]>("coverage.json");
export const loadMeta = () => getJson<Meta>("meta.json");
export const loadSeasonal = () => getJson<Seasonal>("seasonal.json");

export function trendKey(
  country: string,
  admin1: string,
  pathogen: string,
): string {
  return `${country}__${admin1}__${pathogen}`;
}

// Clinical (CDC/HHS) surveillance — index plus one file per jurisdiction, under clinical/.
export const loadClinicalIndex = () => getJson<ClinicalIndex>("clinical/index.json");
export const loadClinicalJurisdiction = (file: string) =>
  getJson<ClinicalJurisdictionFile>(`clinical/${file}`);
export const loadClinicalStateMap = () => getJson<ClinicalStateMap>("clinical/map.json");
export const loadClinicalCountyMap = () => getJson<ClinicalCountyMap>("clinical/counties.json");
/** us-atlas boundaries; they rarely change, so normal HTTP caching applies. */
export async function loadUsGeometry(which: "states" | "counties"): Promise<Topology> {
  const res = await fetch(`/aggregates/clinical/us-${which}.topo.json`);
  if (!res.ok) throw new Error(`failed to load ${which} boundaries: ${res.status}`);
  return res.json() as Promise<Topology>;
}
