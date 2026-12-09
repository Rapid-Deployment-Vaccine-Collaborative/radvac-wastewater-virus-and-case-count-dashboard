"use client";

import { useEffect, useMemo, useRef } from "react";
import type uPlot from "uplot";
import "uplot/dist/uPlot.min.css";
import { fmtCount } from "../lib/format";
import type { SeasonalEntry } from "../lib/aggregates";
import type { TrendYMode } from "./TrendChart";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
// Days per month in a non-leap year; only used to label the hover readout.
const MONTH_DAYS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

/** x is months since Jan 1 (0 = Jan 1, 12 = end of Dec 31) → "Mar 14". */
function fmtMonthDay(x: number | null): string {
  if (x == null || !Number.isFinite(x)) return "";
  const m = Math.min(11, Math.max(0, Math.floor(x)));
  const day = Math.min(MONTH_DAYS[m], Math.floor((x - m) * MONTH_DAYS[m]) + 1);
  return `${MONTHS[m]} ${day}`;
}

/**
 * Each month's name sits on the tick for its first day. The final tick (12) is the end of
 * Dec 31: it gets a gridline but no label, which would collide with "Dec".
 */
function monthTick(s: number): string {
  return MONTHS[s] ?? "";
}

/** Older years cool (blue) → newer years warm (red), so seasonality reads at a glance. */
function colorForYear(idx: number, total: number): string {
  const hue = total <= 1 ? 210 : 210 - (210 * idx) / (total - 1);
  return `hsl(${Math.round(hue)}, 75%, 58%)`;
}

/** Activity is a 0–100 score (whole numbers); source units use compact counts (12.5M). */
function fmtVal(v: number | null, mode: TrendYMode): string {
  if (v == null || !Number.isFinite(v)) return "";
  return mode === "activity" ? v.toFixed(0) : fmtCount(v);
}

export default function SeasonalChart({
  entry,
  logScale,
  mode = "units",
}: {
  entry: SeasonalEntry;
  logScale: boolean;
  /** "activity" = mean within-site percentile (0–100); "units" = median in source units. */
  mode?: TrendYMode;
}) {
  // Log scale only makes sense for concentrations, not a 0–100 rank.
  const useLog = logScale && mode === "units";
  const valueIdx = mode === "activity" ? 3 : 1;
  const ref = useRef<HTMLDivElement>(null);

  // Each year has its own weekly points at fractional-month x positions. Build a shared x
  // axis from the union of all positions (same month/day → same x, so years align) and fill
  // each year's column.
  const { data, years } = useMemo(() => {
    const ys = Object.keys(entry.years).sort();
    const perYear = ys.map((y) => {
      const pts = entry.years[y]; // sorted by x
      // Stored x is 1-based (1 = Jan 1); shift so the axis runs 0 (Jan 1) → 12 (Dec 31).
      return pts.map((p) => [Number((p[0] - 1).toFixed(4)), p[valueIdx] ?? null] as [number, number | null]);
    });
    const xset = new Set<number>();
    for (const pairs of perYear) for (const [x] of pairs) xset.add(x);
    const xs = [...xset].sort((a, b) => a - b);
    const xIndex = new Map(xs.map((x, i) => [x, i]));
    const cols = perYear.map((pairs) => {
      const arr = new Array<number | null>(xs.length).fill(null);
      for (const [x, v] of pairs) arr[xIndex.get(x)!] = v;
      return arr;
    });
    return { data: [xs, ...cols] as uPlot.AlignedData, years: ys };
  }, [entry, valueIdx]);

  useEffect(() => {
    if (!ref.current) return;
    const el = ref.current;
    let plot: uPlot | null = null;
    let ro: ResizeObserver | null = null;
    let cancelled = false;

    const opts: uPlot.Options = {
      width: el.clientWidth || 640,
      height: 360,
      scales: {
        x: { time: false, range: [0, 12] },
        y:
          mode === "activity"
            ? { range: [0, 100] }
            : useLog
              ? { distr: 3 }
              : { range: (_u, _min, max) => [0, max > 0 ? max * 1.05 : 1] },
      },
      legend: { show: true },
      axes: [
        {
          stroke: "#94a3c4",
          grid: { stroke: "#26315044" },
          ticks: { stroke: "#26315044" },
          splits: () => Array.from({ length: 13 }, (_, i) => i),
          values: (_u, splits) => splits.map(monthTick),
        },
        {
          stroke: "#94a3c4",
          grid: { stroke: "#26315044" },
          ticks: { stroke: "#26315044" },
          values: (_u, splits) => splits.map((s) => fmtVal(s, mode)),
          size: 60,
          label: mode === "activity" ? "Within-site activity (0–100)" : undefined,
          labelSize: mode === "activity" ? 18 : undefined,
        },
      ],
      series: [
        { label: "Date", value: (_u: uPlot, v: number | null) => fmtMonthDay(v) },
        ...years.map((y, i) => ({
          label: y,
          stroke: colorForYear(i, years.length),
          width: 1.5,
          spanGaps: true,
          points: { show: false },
          value: (_u: uPlot, v: number | null) => fmtVal(v, mode),
        })),
      ],
    };

    (async () => {
      const UPlot = (await import("uplot")).default;
      if (cancelled || !el.isConnected) return;
      plot = new UPlot(opts, data, el);
      ro = new ResizeObserver(() =>
        plot?.setSize({ width: el.clientWidth, height: 360 }),
      );
      ro.observe(el);
    })();

    return () => {
      cancelled = true;
      ro?.disconnect();
      plot?.destroy();
    };
  }, [data, years, useLog, mode]);

  return <div ref={ref} style={{ width: "100%" }} />;
}
