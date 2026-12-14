"use client";

import { type CSSProperties, useEffect, useMemo, useRef, useState } from "react";
import type uPlot from "uplot";
import "uplot/dist/uPlot.min.css";
import { fmtCount } from "../lib/format";
import { TIME_PRESETS, resolveTimeWindow, timeWindowFrom } from "../lib/time-window";

export type TrendYMode = "activity" | "units";

export interface TrendSeries {
  label: string;
  color: string;
  data: [string, number][]; // [weekISO, value]
  show?: boolean; // initial visibility; toggle via the legend checkbox
  id?: string; // reported to onVisibilityChange (e.g. a country code)
  unit?: string; // source unit, used for the y axis in "units" mode
}

const AXIS = { stroke: "#94a3c4", ticks: { stroke: "#26315044" } };
const GRID = { stroke: "#26315044" };
/** Axis labels drop the parenthetical detail, e.g. "(flow-population normalized)". */
const shortUnit = (unit: string) => unit.replace(/\s*\(.*\)\s*$/, "");

/** Align multiple [date,value] series onto a shared x axis (union of dates). */
function align(series: TrendSeries[]): uPlot.AlignedData {
  const dates = new Set<string>();
  for (const s of series) for (const [d] of s.data) dates.add(d);
  const xs = [...dates].sort();
  const xIndex = new Map(xs.map((d, i) => [d, i]));
  const xNum = xs.map((d) => Date.parse(d) / 1000);
  const ys = series.map((s) => {
    const arr = new Array<number | null>(xs.length).fill(null);
    for (const [d, v] of s.data) arr[xIndex.get(d)!] = v;
    return arr;
  });
  return [xNum, ...ys] as uPlot.AlignedData;
}

export default function TrendChart({
  series,
  mode = "activity",
  xLabel = "Week",
  onVisibilityChange,
  time: timeProp,
  onTimeChange,
  presets = true,
}: {
  series: TrendSeries[];
  mode?: TrendYMode;
  /** Legend label for the date, e.g. "Week starting" — says which day of the week it is. */
  xLabel?: string;
  /** Called after a legend toggle: ids of the shown series, and of every series with an id. */
  onVisibilityChange?: (shownIds: string[], allIds: string[]) => void;
  /** Visible time window (see lib/time-window); uncontrolled when omitted. */
  time?: string;
  onTimeChange?: (time: string) => void;
  /** Show the 6M / 1Y / 2Y / All buttons above the slider. */
  presets?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const plotRef = useRef<uPlot | null>(null);
  // Legend toggles by label, so switching y-axis mode keeps the user's selection.
  const visibility = useRef(new Map<string, boolean>());
  // In units mode the axes depend on which series are shown, so a toggle rebuilds the plot.
  const [visVersion, setVisVersion] = useState(0);
  const onVisibilityRef = useRef(onVisibilityChange);
  onVisibilityRef.current = onVisibilityChange;

  const data = useMemo(() => align(series), [series]);

  // Time window: controlled by the page when it passes `time`, otherwise local.
  const [localTime, setLocalTime] = useState("");
  const time = timeProp ?? localTime;
  const setTime = (t: string) => (onTimeChange ? onTimeChange(t) : setLocalTime(t));
  const setTimeRef = useRef(setTime);
  setTimeRef.current = setTime;
  const xs = data[0] as number[];
  const [winMin, winMax] = xs.length ? resolveTimeWindow(time, xs) : [0, 0];
  const windowRef = useRef<[number, number]>([winMin, winMax]);
  windowRef.current = [winMin, winMax];
  const applyWindow = (plot: uPlot | null) => {
    if (!plot || !xs.length) return;
    const [min, max] = windowRef.current;
    if (plot.scales.x.min !== min || plot.scales.x.max !== max) plot.setScale("x", { min, max });
  };
  // Rebuild when the mode or set/labels/units of series changes (not on every data tick),
  // and on legend toggles in units mode.
  const rebuildKey = [
    mode,
    mode === "units" ? visVersion : 0,
    ...series.map((s) => `${s.label}:${s.unit ?? ""}`),
  ].join("|");

  useEffect(() => {
    if (!ref.current) return;
    const el = ref.current;
    let plot: uPlot | null = null;
    let ro: ResizeObserver | null = null;
    let cancelled = false;

    const isShown = (s: TrendSeries) => visibility.current.get(s.label) ?? s.show ?? true;
    // Activity: one shared 0–100 axis. Units: one scale per physical unit (US and NZ share
    // copies/person/day), with an axis — left, then right — only for units of shown series.
    const unitOf = (s: TrendSeries) => shortUnit(s.unit ?? "");
    const units =
      mode === "units" ? [...new Set(series.map(unitOf))] : [];
    const scaleOf = (s: TrendSeries) =>
      mode === "units" ? `u${units.indexOf(unitOf(s))}` : "y";
    const axisUnits = units.filter((unit) =>
      series.some((s) => isShown(s) && unitOf(s) === unit),
    );
    const scales: uPlot.Scales =
      mode === "units"
        ? Object.fromEntries(
            units.map((_, i) => [
              `u${i}`,
              {
                range: (_u: uPlot, _min: number, max: number) =>
                  [0, max > 0 ? max * 1.05 : 1] as uPlot.Range.MinMax,
              },
            ]),
          )
        : { y: { range: [0, 100] } };
    const yAxes: uPlot.Axis[] =
      mode === "units"
        ? axisUnits.map((unit, i) => ({
            ...AXIS,
            scale: `u${units.indexOf(unit)}`,
            side: i % 2 ? 1 : 3,
            grid: i ? { show: false } : GRID,
            label: unit,
            values: (_u, splits) => splits.map((v) => fmtCount(v)),
            size: 60,
          }))
        : [{ ...AXIS, grid: GRID, label: "Within-site activity (0–100)" }];

    const opts: uPlot.Options = {
      width: el.clientWidth || 600,
      height: 320,
      scales,
      // Dates are calendar days stored as UTC midnight: show them in UTC, otherwise viewers
      // west of Greenwich see the previous evening (e.g. week of Nov 30 as "Nov 29 7:00pm").
      tzDate: (ts) => {
        const d = new Date(ts * 1000);
        return new Date(d.getTime() + d.getTimezoneOffset() * 60_000);
      },
      legend: {
        show: true,
        // Filled marker = checked box; CSS draws the check mark and empties it when off.
        markers: { fill: (_u, i) => series[i - 1]?.color ?? "transparent" },
      },
      axes: [{ ...AXIS, grid: GRID }, ...yAxes],
      hooks: {
        // Drag-to-zoom on the plot moves the slider too.
        setSelect: [
          (u) => {
            if (u.select.width < 2) return;
            const x = u.data[0] as number[];
            const min = u.posToVal(u.select.left, "x");
            const max = u.posToVal(u.select.left + u.select.width, "x");
            setTimeRef.current(timeWindowFrom(min, max, x));
          },
        ],
        ready: [
          (u) => {
            // Double-click resets to all data.
            u.over.addEventListener("dblclick", () => setTimeRef.current(""));
          },
        ],
        setSeries: [
          (u) => {
            u.series.forEach((s, i) => {
              if (i > 0) visibility.current.set(String(s.label), !!s.show);
            });
            if (series.some((s) => s.id))
              onVisibilityRef.current?.(
                series.filter((s, i) => s.id && u.series[i + 1]?.show).map((s) => s.id!),
                series.filter((s) => s.id).map((s) => s.id!),
              );
            if (mode === "units") setVisVersion((v) => v + 1);
          },
        ],
      },
      series: [
        {
          label: xLabel,
          value: (_u: uPlot, v: number | null) =>
            v == null ? "--" : new Date(v * 1000).toISOString().slice(0, 10),
        },
        ...series.map((s) => ({
          label: s.label,
          stroke: s.color,
          width: 2,
          show: isShown(s),
          scale: scaleOf(s),
          points: { show: false },
          ...(mode === "units" && {
            value: (_u: uPlot, v: number | null) => fmtCount(v),
          }),
        })),
      ],
    };

    (async () => {
      const UPlot = (await import("uplot")).default;
      if (cancelled || !el.isConnected) return;
      plot = new UPlot(opts, data, el);
      plotRef.current = plot;
      applyWindow(plot);
      ro = new ResizeObserver(() => {
        plot?.setSize({ width: el.clientWidth, height: 320 });
      });
      ro.observe(el);
    })();

    return () => {
      cancelled = true;
      ro?.disconnect();
      plot?.destroy();
      plotRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rebuildKey]);

  // Update data in place when values change without a full rebuild.
  useEffect(() => {
    plotRef.current?.setData(data);
    applyWindow(plotRef.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data]);

  // Move the plot to the window whenever it changes.
  useEffect(() => {
    applyWindow(plotRef.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [winMin, winMax]);

  // Slider handles snap to the data's dates (weeks).
  const n = xs.length;
  let lo = 0;
  while (lo < n - 1 && xs[lo] < winMin) lo++;
  let hi = n - 1;
  while (hi > lo && xs[hi] > winMax) hi--;
  const fmt = (s: number | undefined) => (s == null ? "" : new Date(s * 1000).toISOString().slice(0, 10));
  const setIdx = (a: number, b: number) => setTime(timeWindowFrom(xs[a], xs[b], xs));

  return (
    <div className="trend-chart-wrap">
      {n > 1 && (
        <div className="time-window" role="group" aria-label="Time range">
          {presets && TIME_PRESETS.map((p) => (
            <button key={p.id || "all"} className={`chip ${time === p.id ? "active" : ""}`}
              aria-pressed={time === p.id} onClick={() => setTime(p.id)}>
              {p.label}
            </button>
          ))}
          <div className="range-slider" style={{
            "--lo": `${(lo / (n - 1)) * 100}%`, "--hi": `${(hi / (n - 1)) * 100}%`,
          } as CSSProperties}>
            <input type="range" min={0} max={n - 1} value={lo} aria-label="Start date"
              onChange={(e) => setIdx(Math.min(+e.target.value, hi - 1), hi)} />
            <input type="range" min={0} max={n - 1} value={hi} aria-label="End date"
              onChange={(e) => setIdx(lo, Math.max(+e.target.value, lo + 1))} />
          </div>
          <span className="time-window-label">
            {fmt(xs[lo])} → {fmt(xs[hi])}
          </span>
        </div>
      )}
      <div ref={ref} className="trend-chart" style={{ width: "100%" }} />
    </div>
  );
}
