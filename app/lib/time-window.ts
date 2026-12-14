// The time window shown on a trend chart, as a short string that fits in a share link:
//   ""                       → all data
//   "6m" | "1y" | "2y"       → that much before the latest date (so a link stays current)
//   "2025-01-06..2026-03-02" → fixed dates
//   "2025-01-06.."           → from a date to the latest data

export const TIME_PRESETS = [
  { id: "6m", label: "6M", months: 6 },
  { id: "1y", label: "1Y", months: 12 },
  { id: "2y", label: "2Y", months: 24 },
  { id: "", label: "All", months: 0 },
] as const;

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const DAY = 86_400;

export function isTimeWindow(t: string): boolean {
  if (TIME_PRESETS.some((p) => p.id === t)) return true;
  const [from, to, extra] = t.split("..");
  return extra === undefined && to !== undefined && DATE.test(from) &&
    (to === "" || (DATE.test(to) && to >= from));
}

const toSec = (d: string) => Date.parse(`${d}T00:00:00Z`) / 1000;
const toDate = (s: number) => new Date(s * 1000).toISOString().slice(0, 10);

/** [min, max] in epoch seconds for x values `xs` (sorted, epoch seconds, non-empty). */
export function resolveTimeWindow(t: string, xs: ArrayLike<number>): [number, number] {
  const first = xs[0];
  const last = xs[xs.length - 1];
  const preset = TIME_PRESETS.find((p) => p.id === t);
  if (preset) {
    if (!preset.months) return [first, last];
    const d = new Date(last * 1000);
    d.setUTCMonth(d.getUTCMonth() - preset.months);
    return [Math.max(first, d.getTime() / 1000), last];
  }
  if (!isTimeWindow(t)) return [first, last];
  const [from, to] = t.split("..");
  const min = Math.min(Math.max(first, toSec(from)), last);
  const max = to ? Math.max(Math.min(last, toSec(to)), min) : last;
  return [min, max];
}

/** The window string for [min, max]; an end at (or past) the latest data is left open. */
export function timeWindowFrom(min: number, max: number, xs: ArrayLike<number>): string {
  const first = xs[0];
  const last = xs[xs.length - 1];
  const openEnd = max >= last - DAY;
  if (min <= first + DAY && openEnd) return "";
  return `${toDate(Math.max(min, first))}..${openEnd ? "" : toDate(max)}`;
}
