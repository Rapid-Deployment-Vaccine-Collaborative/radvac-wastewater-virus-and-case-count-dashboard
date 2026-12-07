"use client";

import { useEffect, useMemo, useState } from "react";
import { PATHOGEN_LABELS, type Pathogen } from "@shared/schema";
import {
  loadSeasonal,
  type Seasonal,
  type SourceCoverage,
} from "../lib/aggregates";
import SeasonalChart from "./SeasonalChart";
import type { TrendYMode } from "./TrendChart";
import Provenance from "./Provenance";

const COUNTRY_NAMES: Record<string, string> = {
  US: "United States",
  CA: "Canada",
  NZ: "New Zealand",
  NL: "Netherlands",
  FR: "France",
  DE: "Germany",
  BE: "Belgium",
  CH: "Switzerland",
  LI: "Liechtenstein",
  DK: "Denmark",
  AU: "Australia",
};

export default function SeasonalPanel({
  pathogen, country, onCountryChange, mode, onModeChange,
  logScale, onLogScaleChange, smoothWeeks, onSmoothWeeksChange, coverage, updatedAt,
}: {
  pathogen: Pathogen;
  country: string;
  onCountryChange: (country: string) => void;
  mode: TrendYMode; // shared with the Trends view's y-axis toggle
  onModeChange: (mode: TrendYMode) => void;
  logScale: boolean;
  onLogScaleChange: (log: boolean) => void;
  smoothWeeks: number;
  onSmoothWeeksChange: (weeks: number) => void;
  coverage: Record<string, SourceCoverage>;
  updatedAt?: string;
}) {
  const [seasonal, setSeasonal] = useState<Seasonal>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    loadSeasonal().then(setSeasonal).catch((e) => setError(String(e))).finally(() => setLoading(false));
  }, []);

  const countries = useMemo(() => Object.keys(seasonal).sort(), [seasonal]);
  const entry = seasonal[country]?.[pathogen];

  if (loading) return <p className="muted" role="status">Loading seasonal data…</p>;
  if (error) return <p className="muted" role="alert">Could not load seasonal data: {error}</p>;

  return (
    <>

        <div className="controls">
          {countries.map((c) => (
            <button
              key={c}
              className={`chip ${c === country ? "active" : ""}`}
              onClick={() => onCountryChange(c)}
            >
              {COUNTRY_NAMES[c] ?? c}
            </button>
          ))}
        </div>
        <div className="controls" role="group" aria-label="Seasonal y-axis">
          {(["activity", "units"] as const).map((option) => (
            <button key={option} className={`chip ${mode === option ? "active" : ""}`}
              aria-pressed={mode === option} onClick={() => onModeChange(option)}>
              {option === "activity" ? "Within-site activity" : "Source units"}
            </button>
          ))}
        </div>
        <div className="controls">
          <label
            className="chip"
            style={{
              display: "flex",
              alignItems: "center",
              gap: 8,
              cursor: "default",
            }}
          >
            smoothing: {smoothWeeks <= 1 ? "none" : `${smoothWeeks} wk`}
            <input
              type="range"
              min={1}
              max={15}
              step={2}
              value={smoothWeeks}
              onChange={(e) => onSmoothWeeksChange(Number(e.target.value))}
              style={{ accentColor: "var(--accent)" }}
            />
          </label>
          {mode === "units" && (
            <button
              className={`chip ${logScale ? "active" : ""}`}
              onClick={() => onLogScaleChange(!logScale)}
            >
              {logScale ? "log scale" : "linear scale"}
            </button>
          )}
        </div>

        <h2 className="section-title">
          {COUNTRY_NAMES[country] ?? country} — {PATHOGEN_LABELS[pathogen]} by month
        </h2>

        {entry ? (
          <>
            <SeasonalChart
              entry={entry}
              logScale={logScale}
              smoothWeeks={smoothWeeks}
              mode={mode}
            />
            <p className="muted" style={{ marginTop: 10, fontSize: 12 }}>
              {mode === "activity" ? (
                <>
                  Y-axis: each site&apos;s percentile within its own history (0–100), averaged
                  across reporting sites each week. Early years have fewer sites.
                </>
              ) : (
                <>
                  Y-axis: weekly median across reporting sites ({entry.unit}). Each site
                  contributes once per week, which removes the day-of-week sampling artifact
                  that makes a raw per-day median oscillate. Comparable within a country over
                  time. Early years have fewer sites.
                </>
              )}{" "}
              <a href={mode === "activity" ? "/units#within-site-activity" : "/units#source-units"}>
                Read more about units here
              </a>
            </p>
            <Provenance
              updatedAt={updatedAt}
              sources={entry.sources}
              coverage={coverage}
            />
          </>
        ) : (
          <p className="muted">No seasonal data for this country and pathogen. Select another country or pathogen.</p>
        )}

    </>
  );
}
