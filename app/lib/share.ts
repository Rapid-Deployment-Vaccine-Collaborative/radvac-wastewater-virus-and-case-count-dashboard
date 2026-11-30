// URL encoding of each page's view state, so a copied link reopens the same chart.
// Defaults are omitted to keep links short; unknown or invalid values fall back to defaults.

import { PATHOGENS, type Pathogen } from "@shared/schema";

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
  smoothWeeks: number;
}

export const WASTEWATER_DEFAULTS: WastewaterView = {
  view: "trends",
  pathogen: "sars_cov_2",
  yMode: "activity",
  selection: null,
  seasonalCountry: "US",
  logScale: false,
  smoothWeeks: 1,
};

export function wastewaterQuery(v: WastewaterView): string {
  const d = WASTEWATER_DEFAULTS;
  const qs = new URLSearchParams();
  if (v.view !== d.view) qs.set("view", v.view);
  qs.set("pathogen", v.pathogen);
  if (v.yMode !== d.yMode) qs.set("y", v.yMode);
  if (v.selection) qs.set("region", `${v.selection.country}:${v.selection.admin1}`);
  if (v.seasonalCountry !== d.seasonalCountry) qs.set("country", v.seasonalCountry);
  if (v.logScale) qs.set("log", "1");
  if (v.smoothWeeks !== d.smoothWeeks) qs.set("smooth", String(v.smoothWeeks));
  // Colons are valid in a query string; keep region=US:CA readable.
  return qs.toString().replace(/%3A/gi, ":");
}

export function parseWastewaterQuery(params: SearchParams): WastewaterView {
  const d = WASTEWATER_DEFAULTS;
  const pathogen = one(params.pathogen);
  const region = one(params.region);
  const sep = region?.indexOf(":") ?? -1;
  const country = one(params.country)?.toUpperCase();
  const smooth = Number(one(params.smooth));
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
    seasonalCountry: country && /^[A-Z]{2}$/.test(country) ? country : d.seasonalCountry,
    logScale: one(params.log) === "1",
    // The smoothing slider takes odd values 1–15.
    smoothWeeks:
      Number.isInteger(smooth) && smooth >= 1 && smooth <= 15 && smooth % 2 === 1
        ? smooth
        : d.smoothWeeks,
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
