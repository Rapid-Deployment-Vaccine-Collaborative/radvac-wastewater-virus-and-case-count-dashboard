// URL encoding of each page's view state, so a copied link reopens the same chart.
// Defaults are omitted to keep links short; unknown or invalid values fall back to defaults.

import { PATHOGENS, type Pathogen } from "@shared/schema";
import { isTimeWindow } from "./time-window";

export type SearchParams = Record<string, string | string[] | undefined>;

const one = (v: string | string[] | undefined): string | undefined =>
  Array.isArray(v) ? v[0] : v;

// ── Wastewater page (/) ───────────────────────────────────────────────────────────────

export interface WastewaterView {
  view: "trends" | "seasonal";
  pathogen: Pathogen;
  yMode: "activity" | "units";
  /** Region whose trend is charted; null = national trends. */
  selection: { country: string; admin1: string } | null;
  seasonalCountry: string;
  logScale: boolean;
  /** Countries ticked in the national trends legend (sorted). */
  countries: string[];
  /** Trends chart time window (see time-window.ts); "" = all data. */
  time: string;
}

export const WASTEWATER_DEFAULTS: WastewaterView = {
  view: "trends",
  pathogen: "sars_cov_2",
  yMode: "activity",
  selection: null,
  seasonalCountry: "US",
  logScale: false,
  countries: ["US"],
  time: "",
};

const COUNTRY_CODE = /^[A-Z]{2}(-[A-Z0-9]{1,3})?$/;
const sameList = (a: string[], b: string[]) => a.join(",") === b.join(",");

export function wastewaterQuery(v: WastewaterView): string {
  const d = WASTEWATER_DEFAULTS;
  const qs = new URLSearchParams();
  if (v.view !== d.view) qs.set("view", v.view);
  qs.set("pathogen", v.pathogen);
  if (v.yMode !== d.yMode) qs.set("y", v.yMode);
  if (v.selection) qs.set("region", `${v.selection.country}:${v.selection.admin1}`);
  if (v.seasonalCountry !== d.seasonalCountry) qs.set("country", v.seasonalCountry);
  if (v.logScale) qs.set("log", "1");
  const countries = [...v.countries].sort();
  if (!sameList(countries, d.countries)) qs.set("countries", countries.join(","));
  if (v.time) qs.set("time", v.time);
  // Colons and commas are valid in a query string; keep region=US:CA, countries=SE,US readable.
  return qs.toString().replace(/%3A/gi, ":").replace(/%2C/gi, ",");
}

export function parseWastewaterQuery(params: SearchParams): WastewaterView {
  const d = WASTEWATER_DEFAULTS;
  const pathogen = one(params.pathogen);
  const region = one(params.region);
  const sep = region?.indexOf(":") ?? -1;
  const country = one(params.country)?.toUpperCase();
  // Present but empty (countries=) means every country was unticked.
  const countries = one(params.countries);
  const time = one(params.time) ?? "";
  return {
    view: one(params.view) === "seasonal" ? "seasonal" : d.view,
    pathogen: (PATHOGENS as readonly string[]).includes(pathogen ?? "")
      ? (pathogen as Pathogen)
      : d.pathogen,
    yMode: one(params.y) === "units" ? "units" : d.yMode,
    selection:
      region && sep > 0 && sep < region.length - 1
        ? { country: region.slice(0, sep).toUpperCase(), admin1: region.slice(sep + 1) }
        : null,
    seasonalCountry: country && COUNTRY_CODE.test(country) ? country : d.seasonalCountry,
    logScale: one(params.log) === "1",
    time: isTimeWindow(time) ? time : d.time,
    countries:
      countries === undefined
        ? d.countries
        : [...new Set(countries.toUpperCase().split(",").filter((c) => COUNTRY_CODE.test(c)))].sort(),
  };
}

// ── Clinical page (/clinical) ─────────────────────────────────────────────────────────

export interface ClinicalView {
  pathogen: string;
  metric: string;
  state: string;
  map: "state" | "county";
  range: "1y" | "3y" | "all";
  overlay: boolean;
}

export function clinicalQuery(v: ClinicalView): string {
  const qs = new URLSearchParams({ pathogen: v.pathogen, metric: v.metric, state: v.state });
  if (v.map === "county") qs.set("map", "county");
  if (v.range !== "3y") qs.set("range", v.range);
  if (v.overlay) qs.set("overlay", "1");
  return qs.toString();
}

/** Absolute link to the current page with the given query. */
export function shareUrl(query: string): string {
  const { origin, pathname } = window.location;
  return `${origin}${pathname}${query ? `?${query}` : ""}`;
}
