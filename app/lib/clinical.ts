// Pure helpers for the clinical page (kept separate so they are unit-testable).

const DAY_MS = 86_400_000;

function addDays(iso: string, days: number): string {
  return new Date(Date.parse(`${iso}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
}

/**
 * Wastewater trend weeks are keyed by their Monday (DuckDB date_trunc('week')); clinical
 * series by the MMWR week-ending Saturday. Shift Monday → the Saturday of the same week so
 * both share x values (the weeks overlap on 6 of 7 days).
 */
export function mondayWeeksToSaturday(data: [string, number][]): [string, number][] {
  return data.map(([week, v]) => [addDays(week, 5), v]);
}

export type ClinicalRange = "1y" | "3y" | "all";
export const RANGE_YEARS: Record<ClinicalRange, number | null> = { "1y": 1, "3y": 3, all: null };

/** First week (inclusive) to show for a range, counting back from the latest week. */
export function rangeStart(latestWeek: string | undefined, range: ClinicalRange): string | null {
  const years = RANGE_YEARS[range];
  if (!latestWeek || years == null) return null;
  return addDays(latestWeek, -Math.round(years * 365.25));
}

export function clip(data: [string, number][], from: string | null): [string, number][] {
  return from ? data.filter(([w]) => w >= from) : data;
}

/** Week-over-week % change, or null when there is no usable prior value. */
export function pctChange(value: number, prev: number | null): number | null {
  if (prev == null || prev === 0) return null;
  return ((value - prev) / prev) * 100;
}

// ── Map coloring ──────────────────────────────────────────────────────────────────────

/** Five classes, low → high; same ramp as the wastewater map. */
export const MAP_COLORS = ["#2c7bb6", "#abd9e9", "#ffffbf", "#fdae61", "#d7191c"] as const;
export const MAP_NO_DATA = "#3b4560";
export const MAP_LIMITED = "#6b7590";

/** Class index 0–4: how many of the 4 thresholds the value exceeds. */
export function classOf(value: number, breaks: number[]): number {
  return breaks.filter((b) => value > b).length;
}

/** Legend labels for the five classes, e.g. ["≤ 0.2", "0.2–0.5", …, "> 1.8"]. */
export function classLabels(breaks: number[], fmt: (v: number) => string = String): string[] {
  return [
    `≤ ${fmt(breaks[0])}`,
    ...breaks.slice(1).map((b, i) => `${fmt(breaks[i])}–${fmt(b)}`),
    `> ${fmt(breaks[breaks.length - 1])}`,
  ];
}
