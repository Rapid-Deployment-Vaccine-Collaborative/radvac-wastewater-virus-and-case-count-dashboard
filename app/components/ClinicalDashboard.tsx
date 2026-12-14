"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  CLINICAL_METRICS,
  CLINICAL_METRIC_INFO,
  CLINICAL_PATHOGENS,
  CLINICAL_PATHOGEN_LABELS,
  WASTEWATER_PATHOGEN_FOR,
  clinicalKey,
  type ClinicalIndex,
  type ClinicalJurisdictionFile,
  type ClinicalMetric,
  type ClinicalPathogen,
} from "@shared/clinical";
import { PATHOGEN_LABELS } from "@shared/schema";
import {
  loadClinicalIndex,
  loadClinicalJurisdiction,
  loadTrends,
  trendKey,
  type Trends,
} from "../lib/aggregates";
import {
  clip,
  mondayWeeksToSaturday,
  pctChange,
  rangeStart,
  type ClinicalRange,
} from "../lib/clinical";
import { fmtCount } from "../lib/format";
import ClinicalMap, { type MapMode } from "./ClinicalMap";
import ResizablePanels from "./ResizablePanels";
import ShareButton from "./ShareButton";
import { clinicalQuery } from "../lib/share";
import TrendChart, { type TrendSeries } from "./TrendChart";
import Provenance from "./Provenance";

const COLORS = { clinical: "#5b8cff", national: "#94a3c4", wastewater: "#fbbf24" };
const WASTEWATER_UNIT = "wastewater activity (0–100)";
// Rates and percentages are comparable across jurisdictions; raw counts are not.
const COMPARABLE: ReadonlySet<ClinicalMetric> = new Set([
  "hosp_admissions_per100k",
  "ed_visits_pct",
  "test_positivity_pct",
]);
const RANGES: { id: ClinicalRange; label: string }[] = [
  { id: "1y", label: "1 year" },
  { id: "3y", label: "3 years" },
  { id: "all", label: "All" },
];

export interface ClinicalInitial {
  pathogen?: string;
  metric?: string;
  state?: string;
  map?: string;
  range?: string;
  overlay?: string;
}

const isPathogen = (p?: string): p is ClinicalPathogen =>
  (CLINICAL_PATHOGENS as readonly string[]).includes(p ?? "");
const isMetric = (m?: string): m is ClinicalMetric =>
  (CLINICAL_METRICS as readonly string[]).includes(m ?? "");

/** Caveats that apply to a metric's history, shown under the chart. */
function caveats(metric: ClinicalMetric, pathogen: ClinicalPathogen): string[] {
  const out: string[] = [];
  if (metric.startsWith("hosp_admissions")) {
    out.push(
      "Hospital reporting to NHSN was voluntary from May to October 2024, so that window undercounts.",
    );
    if (pathogen === "rsv") out.push("RSV admissions are reported from October 2023.");
  }
  if (metric === "cases" || metric === "deaths")
    out.push(
      "CDC stopped collecting COVID-19 case reports in May 2023; use admissions or ED visits for current activity.",
    );
  return out;
}

export default function ClinicalDashboard({ initial = {} }: { initial?: ClinicalInitial }) {
  const [index, setIndex] = useState<ClinicalIndex | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [files, setFiles] = useState<Record<string, ClinicalJurisdictionFile>>({});
  const requested = useRef(new Set<string>());
  const [fileError, setFileError] = useState<string | null>(null);
  const [trends, setTrends] = useState<Trends | null>(null);
  const [trendsError, setTrendsError] = useState<string | null>(null);

  const [pathogen, setPathogen] = useState<ClinicalPathogen>(
    isPathogen(initial.pathogen) ? initial.pathogen : "sars_cov_2",
  );
  const [metric, setMetric] = useState<ClinicalMetric>(
    isMetric(initial.metric) ? initial.metric : "hosp_admissions_per100k",
  );
  const [admin1, setAdmin1] = useState((initial.state ?? "ALL").toUpperCase());
  const [range, setRange] = useState<ClinicalRange>(
    RANGES.some((r) => r.id === initial.range) ? (initial.range as ClinicalRange) : "3y",
  );
  const [mapMode, setMapMode] = useState<MapMode>(initial.map === "county" ? "county" : "state");
  const [overlay, setOverlay] = useState(initial.overlay === "1"); // wastewater overlay is opt-in

  useEffect(() => {
    loadClinicalIndex()
      .then(setIndex)
      .catch((e) => setError(String(e)));
  }, []);

  // Wastewater trends are only fetched while the overlay is on.
  useEffect(() => {
    if (!overlay || trends) return;
    loadTrends().then(setTrends).catch((e) => setTrendsError(String(e)));
  }, [overlay, trends]);

  const jurisdiction = index?.jurisdictions.find((j) => j.admin1 === admin1);
  const national = index?.jurisdictions.find((j) => j.admin1 === "ALL");

  // Fall back to national if the requested state is unknown.
  useEffect(() => {
    if (index && !jurisdiction) setAdmin1("ALL");
  }, [index, jurisdiction]);

  // Load the national file and the selected jurisdiction's file (cached by file name).
  useEffect(() => {
    for (const j of [national, jurisdiction]) {
      if (!j || requested.current.has(j.file)) continue;
      requested.current.add(j.file);
      loadClinicalJurisdiction(j.file)
        .then((f) => setFiles((prev) => ({ ...prev, [j.file]: f })))
        .catch((e) => setFileError(String(e)));
    }
  }, [national, jurisdiction]);

  // Keep the URL in sync with the view so it can be shared or bookmarked.
  const query = clinicalQuery({ pathogen, metric, state: admin1, map: mapMode, range, overlay });
  useEffect(() => {
    window.history.replaceState(null, "", `?${query}`);
  }, [query]);

  const file = jurisdiction ? files[jurisdiction.file] : undefined;
  const nationalFile = national ? files[national.file] : undefined;
  const key = clinicalKey(pathogen, metric);

  const metricAvailable = (m: ClinicalMetric) => !!index?.series[clinicalKey(pathogen, m)];
  const metricInJurisdiction = (m: ClinicalMetric) =>
    !file || !!file.series[clinicalKey(pathogen, m)];

  // Switching pathogen can leave an unavailable metric (e.g. cases are COVID-only).
  useEffect(() => {
    if (index && !index.series[key]) setMetric("hosp_admissions_per100k");
  }, [index, key]);

  const info = CLINICAL_METRIC_INFO[metric];
  const name = jurisdiction?.name ?? admin1;
  const clinicalData = file?.series[key];
  const wwPathogen = WASTEWATER_PATHOGEN_FOR[pathogen];
  const wwData = trends?.[trendKey("US", admin1, wwPathogen)];

  const series: TrendSeries[] = useMemo(() => {
    if (!clinicalData) return [];
    const from = rangeStart(clinicalData[clinicalData.length - 1]?.[0], range);
    const out: TrendSeries[] = [
      { label: `${name} — ${info.label}`, color: COLORS.clinical, unit: info.unit, data: clip(clinicalData, from) },
    ];
    const nat = nationalFile?.series[key];
    if (admin1 !== "ALL" && nat && COMPARABLE.has(metric))
      out.push({ label: "United States", color: COLORS.national, unit: info.unit, data: clip(nat, from) });
    if (overlay && wwData?.length)
      out.push({
        label: `Wastewater — ${PATHOGEN_LABELS[wwPathogen]}`,
        color: COLORS.wastewater,
        unit: WASTEWATER_UNIT,
        data: clip(mondayWeeksToSaturday(wwData), from),
      });
    return out;
  }, [clinicalData, nationalFile, wwData, overlay, range, name, info, key, metric, admin1, wwPathogen]);

  const latest = useMemo(
    () =>
      [...(index?.latest[key] ?? [])].sort((a, b) => b.value - a.value),
    [index, key],
  );
  const nameOf = (code: string) =>
    index?.jurisdictions.find((j) => j.admin1 === code)?.name ?? code;

  if (error)
    return (
      <div className="content">
        <p className="muted" role="alert">Could not load clinical data: {error}</p>
        <p className="muted">
          Run the clinical ingestion first: <code>npm run ingest:clinical</code>
        </p>
      </div>
    );
  if (!index)
    return <p className="content muted" role="status">Loading clinical surveillance data…</p>;

  const meta = index.series[key];
  const sources = [
    ...(meta?.sources ?? []),
    ...(overlay && wwData?.length ? ["cdc_nwss"] : []),
  ];

  return (
    <ResizablePanels left={
      <div className="panel map-panel">
        <ClinicalMap pathogen={pathogen} metric={metric} selected={admin1} onSelect={setAdmin1}
          mode={mapMode} onModeChange={setMapMode} />
      </div>
    } right={
    <div className="panel">
      <div className="controls" role="group" aria-label="Pathogen">
        {CLINICAL_PATHOGENS.map((p) => (
          <button key={p} className={`chip ${p === pathogen ? "active" : ""}`}
            aria-pressed={p === pathogen} onClick={() => setPathogen(p)}>
            {CLINICAL_PATHOGEN_LABELS[p]}
          </button>
        ))}
        <label className="select-label">
          <span className="muted">Jurisdiction</span>
          <select value={admin1} onChange={(e) => setAdmin1(e.target.value)}>
            {index.jurisdictions.map((j) => (
              <option key={j.admin1} value={j.admin1}>{j.name}</option>
            ))}
          </select>
        </label>
        <ShareButton query={query} />
      </div>

      <div className="controls" role="group" aria-label="Metric">
        {CLINICAL_METRICS.filter(metricAvailable).map((m) => {
          const here = metricInJurisdiction(m);
          return (
            <button key={m} className={`chip ${m === metric ? "active" : ""}`}
              aria-pressed={m === metric} disabled={!here}
              title={here ? CLINICAL_METRIC_INFO[m].description : "Not published for this jurisdiction"}
              onClick={() => setMetric(m)}>
              {CLINICAL_METRIC_INFO[m].label}
            </button>
          );
        })}
      </div>

      <h2 className="section-title">
        {name} — {CLINICAL_PATHOGEN_LABELS[pathogen]} — {info.label}
      </h2>

      <div className="controls" role="group" aria-label="Time range and overlay">
        {RANGES.map((r) => (
          <button key={r.id} className={`chip ${range === r.id ? "active" : ""}`}
            aria-pressed={range === r.id} onClick={() => setRange(r.id)}>
            {r.label}
          </button>
        ))}
        <label className="check-label">
          <input type="checkbox" checked={overlay} onChange={(e) => setOverlay(e.target.checked)} />
          Overlay wastewater
        </label>
      </div>

      <p className="trend-meta">
        {info.description} Weeks end on Saturday (MMWR weeks).
        {overlay && (trendsError
          ? ` Could not load wastewater trends: ${trendsError}`
          : trends && !wwData?.length
            ? ` No ${PATHOGEN_LABELS[wwPathogen]} wastewater data for ${name}.`
            : " Wastewater is each site's percentile within its own history, averaged (right axis).")}
      </p>

      {fileError ? (
        <p className="muted" role="alert">Could not load {name}: {fileError}</p>
      ) : !file ? (
        <p className="muted" role="status">Loading {name}…</p>
      ) : !clinicalData ? (
        <p className="muted">
          {info.label} is not published for {name}
          {metric === "test_positivity_pct" ? " (national only)" : ""}.
        </p>
      ) : (
        <TrendChart series={series} mode="units" xLabel="Week ending (Sat)" presets={false}
          key={range} />
      )}

      {caveats(metric, pathogen).map((c) => (
        <p key={c} className="muted" style={{ fontSize: 12, margin: "6px 0 0" }}>{c}</p>
      ))}

      <Provenance sources={sources} provenanceUrls={meta?.provenance_urls}
        updatedAt={index.generated_at} />

      {latest.length > 0 && (
        <section style={{ marginTop: 24 }}>
          <h2 className="section-title">Latest week by state — {info.label}</h2>
          <p className="trend-meta">
            Select a row or a state on the map to chart it. {COMPARABLE.has(metric)
              ? "Sorted highest first."
              : "Counts scale with population; use admissions per 100k to compare states."}
          </p>
          <div className="table-scroll">
            <table className="coverage clinical-latest">
              <thead>
                <tr>
                  <th>Jurisdiction</th>
                  <th>Week ending</th>
                  <th className="num">{info.unit}</th>
                  <th className="num">vs prior week</th>
                </tr>
              </thead>
              <tbody>
                {latest.map((r) => {
                  const chg = pctChange(r.value, r.prev);
                  return (
                    <tr key={r.admin1} className={r.admin1 === admin1 ? "selected" : ""}>
                      <td>
                        <button className="link-button" onClick={() => setAdmin1(r.admin1)}>
                          {nameOf(r.admin1)}
                        </button>
                      </td>
                      <td>{r.week}</td>
                      <td className="num">{fmtCount(r.value)}</td>
                      <td className={`num ${chg == null ? "muted" : chg > 0 ? "up" : chg < 0 ? "down" : ""}`}>
                        {chg == null ? "—" : `${chg > 0 ? "+" : ""}${chg.toFixed(0)}%`}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
    } />
  );
}
