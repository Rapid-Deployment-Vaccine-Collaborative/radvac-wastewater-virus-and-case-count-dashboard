"use client";

// Choropleth for the clinical page. Default: states colored by the selected metric
// (comparable metrics only). Optional: counties colored by CDC's NSSP ED activity level,
// which is computed per health service area and missing for whole states.

import { useEffect, useMemo, useRef, useState } from "react";
import type { ExpressionSpecification, Map as MlMap, MapMouseEvent, Popup } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { feature } from "topojson-client";
import type { GeometryCollection, Topology } from "topojson-specification";
import {
  CLINICAL_METRIC_INFO,
  CLINICAL_PATHOGEN_LABELS,
  ED_LEVELS,
  ED_LEVEL_LIMITED,
  STATE_CODE_BY_FIPS,
  STATE_MAP_METRICS,
  clinicalKey,
  type ClinicalCountyMap,
  type ClinicalMetric,
  type ClinicalPathogen,
  type ClinicalStateMap,
  type StateMapMetric,
} from "@shared/clinical";
import {
  loadClinicalCountyMap,
  loadClinicalStateMap,
  loadUsGeometry,
} from "../lib/aggregates";
import {
  MAP_COLORS,
  MAP_LIMITED,
  MAP_NO_DATA,
  classLabels,
  classOf,
  pctChange,
} from "../lib/clinical";
import { fmtCount } from "../lib/format";
import { BASEMAP_STYLE } from "./MapView";

export type MapMode = "state" | "county";
const NO_DATA = -1;
const LIMITED = -2;
const FIPS_BY_STATE = Object.fromEntries(
  Object.entries(STATE_CODE_BY_FIPS).map(([fips, code]) => [code, fips]),
);

const FILL_COLOR = [
  "match",
  ["coalesce", ["feature-state", "cls"], NO_DATA],
  ...MAP_COLORS.flatMap((c, i) => [i, c]),
  LIMITED,
  MAP_LIMITED,
  MAP_NO_DATA,
] as unknown as ExpressionSpecification;

/** TopoJSON object → GeoJSON with the FIPS id copied into properties (for promoteId). */
function toFeatures(topo: Topology, object: string): GeoJSON.FeatureCollection {
  const fc = feature(topo, topo.objects[object] as GeometryCollection) as GeoJSON.FeatureCollection;
  for (const f of fc.features) f.properties = { ...f.properties, fips: String(f.id) };
  return fc;
}

/** Popup body built from text nodes (no HTML injection from data). */
function popupNode(lines: string[]): HTMLElement {
  const el = document.createElement("div");
  lines.forEach((line, i) => {
    const row = document.createElement("div");
    row.textContent = line;
    if (i === 0) row.style.fontWeight = "600";
    el.appendChild(row);
  });
  return el;
}

const levelClass = (code: string | undefined) =>
  code && code >= "1" && code <= "5" ? Number(code) - 1 : code === ED_LEVEL_LIMITED ? LIMITED : NO_DATA;

export default function ClinicalMap({
  pathogen,
  metric,
  selected,
  onSelect,
  mode,
  onModeChange,
}: {
  pathogen: ClinicalPathogen;
  metric: ClinicalMetric;
  selected: string; // state code or "ALL"
  onSelect: (admin1: string) => void;
  mode: MapMode;
  onModeChange: (mode: MapMode) => void;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MlMap | null>(null);
  const popupRef = useRef<Popup | null>(null);
  const stateIds = useRef<string[]>([]);
  const countyFeatures = useRef<{ fips: string; name: string }[]>([]);
  const countiesRequested = useRef(false);

  const [weekBack, setWeekBack] = useState(0); // 0 = latest week
  const [ready, setReady] = useState(false);
  const [countiesReady, setCountiesReady] = useState(false);
  const [stateMap, setStateMap] = useState<ClinicalStateMap | null>(null);
  const [countyMap, setCountyMap] = useState<ClinicalCountyMap | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Raw counts and national-only metrics can't be compared across states.
  const mapMetric: StateMapMetric = (STATE_MAP_METRICS as readonly string[]).includes(metric)
    ? (metric as StateMapMetric)
    : "hosp_admissions_per100k";
  const series = stateMap?.series[clinicalKey(pathogen, mapMetric)];
  const weeks = (mode === "county" ? countyMap?.weeks : series?.weeks) ?? [];
  const w = Math.max(0, weeks.length - 1 - weekBack);

  // Latest render inputs, for the map's click handler (registered once).
  const current = useRef({ mode, w, series, stateMap, countyMap, pathogen, mapMetric, onSelect });
  current.current = { mode, w, series, stateMap, countyMap, pathogen, mapMetric, onSelect };

  // Create the map, with state boundaries, once.
  useEffect(() => {
    let cancelled = false;
    let ro: ResizeObserver | null = null;
    (async () => {
      try {
        const [maplibregl, states, data] = await Promise.all([
          import("maplibre-gl").then((m) => m.default),
          loadUsGeometry("states"),
          loadClinicalStateMap(),
        ]);
        if (cancelled || !containerRef.current) return;
        setStateMap(data);
        const statesFc = toFeatures(states, "states");
        stateIds.current = statesFc.features.map((f) => String(f.id));

        const map = new maplibregl.Map({
          container: containerRef.current,
          style: BASEMAP_STYLE,
          bounds: [[-125, 24], [-66, 50]],
          fitBoundsOptions: { padding: 30 },
          attributionControl: { compact: true },
        });
        mapRef.current = map;
        ro = new ResizeObserver(() => map.resize());
        ro.observe(containerRef.current);

        map.on("load", () => {
          map.addSource("states", { type: "geojson", data: statesFc, promoteId: "fips" });
          map.addLayer({
            id: "states-fill", type: "fill", source: "states",
            paint: { "fill-color": FILL_COLOR, "fill-opacity": 0.8 },
          });
          map.addLayer({
            id: "states-outline", type: "line", source: "states",
            paint: { "line-color": "#0b1020", "line-width": 0.8 },
          });
          map.addLayer({
            id: "states-selected", type: "line", source: "states",
            filter: ["==", ["get", "fips"], ""],
            paint: { "line-color": "#ffffff", "line-width": 2.5 },
          });

          map.on("click", (e: MapMouseEvent) => {
            const c = current.current;
            const layer = c.mode === "county" ? "counties-fill" : "states-fill";
            if (!map.getLayer(layer)) return;
            const f = map.queryRenderedFeatures(e.point, { layers: [layer] })[0];
            if (!f) return;
            const fips = String(f.properties?.fips);
            const name = String(f.properties?.name ?? fips);
            const stateCode = STATE_CODE_BY_FIPS[fips.slice(0, 2)];
            let lines: string[];
            if (c.mode === "county" && c.countyMap) {
              const cm = c.countyMap;
              const h = cm.counties[fips];
              const code = h == null ? undefined : cm.data[c.pathogen]?.level[c.w]?.[h];
              const cls = levelClass(code);
              const pct = h == null ? null : cm.data[c.pathogen]?.pct[c.w]?.[h];
              lines = [
                `${name} County, ${stateCode ?? ""}`,
                `${CLINICAL_PATHOGEN_LABELS[c.pathogen]} ED activity: ${
                  cls >= 0 ? ED_LEVELS[cls] : cls === LIMITED ? "Limited data" : "No data"
                }`,
                ...(pct != null ? [`${pct}% of ED visits`] : []),
                ...(h != null ? [`Health service area: ${cm.hsas[h].name}`] : []),
                `Week ending ${cm.weeks[c.w]}`,
              ];
            } else {
              const idx = c.stateMap?.states.indexOf(stateCode) ?? -1;
              const v = idx >= 0 ? c.series?.values[c.w]?.[idx] : null;
              const prev = idx >= 0 && c.w > 0 ? c.series?.values[c.w - 1]?.[idx] ?? null : null;
              const chg = v == null ? null : pctChange(v, prev);
              lines = [
                name,
                v == null
                  ? "No data this week"
                  : `${fmtCount(v)} ${CLINICAL_METRIC_INFO[c.mapMetric].unit}${
                      chg == null ? "" : ` (${chg > 0 ? "+" : ""}${chg.toFixed(0)}% vs prior week)`
                    }`,
                `Week ending ${c.series?.weeks[c.w] ?? "—"}`,
              ];
            }
            popupRef.current?.remove();
            popupRef.current = new maplibregl.Popup({ maxWidth: "280px" })
              .setLngLat(e.lngLat)
              .setDOMContent(popupNode(lines))
              .addTo(map);
            if (stateCode) c.onSelect(stateCode);
          });
          for (const layer of ["states-fill", "counties-fill"]) {
            map.on("mouseenter", layer, () => (map.getCanvas().style.cursor = "pointer"));
            map.on("mouseleave", layer, () => (map.getCanvas().style.cursor = ""));
          }
          setReady(true);
        });
      } catch (e) {
        if (cancelled) return;
        setError(
          /webgl/i.test(String(e) + JSON.stringify(e))
            ? "this browser has WebGL turned off, which the map needs. The chart and table still work."
            : String(e),
        );
      }
    })();
    return () => {
      cancelled = true;
      ro?.disconnect();
      popupRef.current?.remove();
      mapRef.current?.remove();
      mapRef.current = null;
    };
  }, []);

  // County data + boundaries load the first time the county view is opened.
  useEffect(() => {
    if (mode !== "county" || !ready || countiesRequested.current) return;
    countiesRequested.current = true;
    Promise.all([loadUsGeometry("counties"), loadClinicalCountyMap()])
      .then(([topo, data]) => {
        const map = mapRef.current;
        if (!map) return;
        const fc = toFeatures(topo, "counties");
        countyFeatures.current = fc.features.map((f) => ({
          fips: String(f.id),
          name: String(f.properties?.name ?? f.id),
        }));
        map.addSource("counties", { type: "geojson", data: fc, promoteId: "fips" });
        map.addLayer(
          { id: "counties-fill", type: "fill", source: "counties",
            paint: { "fill-color": FILL_COLOR, "fill-opacity": 0.85 } },
          "states-outline",
        );
        map.addLayer(
          { id: "counties-line", type: "line", source: "counties",
            paint: { "line-color": "#0b1020", "line-width": 0.2, "line-opacity": 0.6 } },
          "states-outline",
        );
        setCountyMap(data);
        setCountiesReady(true);
      })
      .catch((e) => {
        countiesRequested.current = false;
        setError(String(e));
      });
  }, [mode, ready]);

  // Show the layers for the current mode.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    const vis = (layer: string, on: boolean) =>
      map.getLayer(layer) && map.setLayoutProperty(layer, "visibility", on ? "visible" : "none");
    vis("states-fill", mode === "state");
    vis("counties-fill", mode === "county");
    vis("counties-line", mode === "county");
    map.setPaintProperty("states-outline", "line-width", mode === "county" ? 1.4 : 0.8);
    popupRef.current?.remove();
  }, [mode, ready, countiesReady]);

  // Recolor via feature state (geometry is never rebuilt on week/pathogen changes).
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    if (mode === "state") {
      const byCode = new Map<string, number | null>();
      stateMap?.states.forEach((code, i) => byCode.set(code, series?.values[w]?.[i] ?? null));
      for (const fips of stateIds.current) {
        const v = byCode.get(STATE_CODE_BY_FIPS[fips]);
        map.setFeatureState(
          { source: "states", id: fips },
          { cls: v == null || !series ? NO_DATA : classOf(v, series.breaks) },
        );
      }
    } else if (countiesReady && countyMap) {
      const levels = countyMap.data[pathogen]?.level[w] ?? "";
      for (const { fips } of countyFeatures.current) {
        const h = countyMap.counties[fips];
        map.setFeatureState(
          { source: "counties", id: fips },
          { cls: h == null ? NO_DATA : levelClass(levels[h]) },
        );
      }
    }
  }, [ready, countiesReady, mode, stateMap, countyMap, series, pathogen, w]);

  // Outline the state charted on the right.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    map.setFilter("states-selected", ["==", ["get", "fips"], FIPS_BY_STATE[selected] ?? ""]);
  }, [selected, ready]);

  const labels = useMemo(
    () => (series ? classLabels(series.breaks, (v) => fmtCount(v)) : []),
    [series],
  );

  return (
    <>
      <div ref={containerRef} style={{ position: "absolute", inset: 0 }} />

      <div className="map-controls">
        <div className="controls" role="group" aria-label="Map detail" style={{ margin: 0 }}>
          <button className={`chip ${mode === "state" ? "active" : ""}`}
            aria-pressed={mode === "state"} onClick={() => onModeChange("state")}>
            States
          </button>
          <button className={`chip ${mode === "county" ? "active" : ""}`}
            aria-pressed={mode === "county"} onClick={() => onModeChange("county")}
            title="CDC NSSP emergency department activity by health service area. Several states publish no county data.">
            County-level (sparse data)
          </button>
        </div>
        {weeks.length > 0 && (
          <label className="week-slider">
            <span>Week ending {weeks[w]}</span>
            <input type="range" min={0} max={weeks.length - 1} value={w}
              aria-label="Week"
              onChange={(e) => setWeekBack(weeks.length - 1 - Number(e.target.value))} />
          </label>
        )}
      </div>

      <div className="legend clinical-legend">
        {error ? (
          <div role="alert">Could not load the map: {error}</div>
        ) : mode === "state" ? (
          <>
            <div>
              {CLINICAL_PATHOGEN_LABELS[pathogen]} — {CLINICAL_METRIC_INFO[mapMetric].label}
            </div>
            {labels.map((label, i) => (
              <div key={label} className="swatch-row">
                <span className="swatch" style={{ background: MAP_COLORS[i] }} />
                {label}
              </div>
            ))}
            <div className="swatch-row">
              <span className="swatch" style={{ background: MAP_NO_DATA }} /> No data
            </div>
            <div className="legend-note">
              Classes are fixed over the past year.
              {mapMetric !== metric && " The selected metric isn't comparable across states, so the map shows admissions per 100k."}
            </div>
          </>
        ) : !countyMap ? (
          <div role="status">Loading county data…</div>
        ) : (
          <>
            <div>{CLINICAL_PATHOGEN_LABELS[pathogen]} — CDC ED activity level</div>
            {ED_LEVELS.map((level, i) => (
              <div key={level} className="swatch-row">
                <span className="swatch" style={{ background: MAP_COLORS[i] }} />
                {level}
              </div>
            ))}
            <div className="swatch-row">
              <span className="swatch" style={{ background: MAP_LIMITED }} /> Limited data
            </div>
            <div className="swatch-row">
              <span className="swatch" style={{ background: MAP_NO_DATA }} /> No data
            </div>
            <div className="legend-note">
              Values are per health service area, shared by its counties.
              {countyMap.no_county_data.length > 0 &&
                ` No county data: ${countyMap.no_county_data.join(", ")}.`}
            </div>
          </>
        )}
      </div>
    </>
  );
}
