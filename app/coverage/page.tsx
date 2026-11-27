"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import {
  CLINICAL_SOURCES,
  SOURCES,
  pathogenLabel,
  type SourceManifest,
} from "@shared/sources";
import HeaderLogo from "../components/HeaderLogo";
import { loadClinicalIndex, loadCoverage, type SourceCoverage } from "../lib/aggregates";

/** host + last path segment, e.g. "data.cdc.gov/j9g8-acpt". */
function datasetLabel(u: string): string {
  try {
    const { host, pathname } = new URL(u);
    const seg = pathname.split("/").filter(Boolean).pop();
    return seg ? `${host}/${seg}` : host;
  } catch {
    return u;
  }
}

type CoverageRow = Pick<
  SourceCoverage,
  "min_date" | "max_date" | "retrieved_at" | "provenance_urls" | "rows" | "n_sites"
>;

function SourceTable({ sources, cov, unitLabel }: {
  sources: SourceManifest[];
  cov: Record<string, CoverageRow>;
  unitLabel: string;
}) {
  return (
    <table className="coverage">
      <thead>
        <tr>
          <th>Source</th>
          <th>Coverage</th>
          <th>Pathogens</th>
          <th>History (ingested)</th>
          <th>Rows / {unitLabel}</th>
          <th>License</th>
        </tr>
      </thead>
      <tbody>
        {sources.map((s) => {
          const c = cov[s.id];
          return (
            <tr key={s.id}>
              <td>
                <a href={s.homepage} target="_blank" rel="noreferrer">
                  {s.name}
                </a>
                <div className="muted" style={{ fontSize: 12 }}>
                  Tier {s.tier} · {s.access}
                  {!s.implemented && (
                    <>
                      {" "}
                      · <span className="badge planned">planned</span>
                    </>
                  )}
                </div>
              </td>
              <td>{s.region_label}</td>
              <td>
                {s.pathogens.map((p) => (
                  <span key={p} className="badge">
                    {pathogenLabel(p)}
                  </span>
                ))}
              </td>
              <td>
                {c ? (
                  <>
                    {c.min_date} → {c.max_date}
                    <div className="muted" style={{ fontSize: 11 }}>
                      retrieved {c.retrieved_at?.slice(0, 10)}
                    </div>
                    {c.provenance_urls?.length ? (
                      <div style={{ fontSize: 11, marginTop: 2 }}>
                        {c.provenance_urls.map((u) => (
                          <div key={u}>
                            <a href={u} target="_blank" rel="noreferrer">
                              {datasetLabel(u)}
                            </a>
                          </div>
                        ))}
                      </div>
                    ) : null}
                  </>
                ) : (
                  <span className="muted">expected from {s.earliest}</span>
                )}
              </td>
              <td>
                {c ? (
                  <>
                    {c.rows.toLocaleString()} / {c.n_sites.toLocaleString()}
                  </>
                ) : (
                  <span className="muted">—</span>
                )}
              </td>
              <td style={{ fontSize: 12 }}>{s.license}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

export default function CoveragePage() {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [cov, setCov] = useState<Record<string, SourceCoverage>>({});
  const [clinicalCov, setClinicalCov] = useState<Record<string, CoverageRow>>({});
  const [clinicalError, setClinicalError] = useState<string | null>(null);

  useEffect(() => {
    loadCoverage()
      .then((rows) =>
        setCov(Object.fromEntries(rows.map((r) => [r.source_id, r]))),
      )
      .catch((e) => setError(String(e)))
      .finally(() => setLoading(false));
    loadClinicalIndex()
      .then((idx) =>
        setClinicalCov(Object.fromEntries(idx.coverage.map((r) => [r.source_id, r]))),
      )
      .catch((e) => setClinicalError(String(e)));
  }, []);

  return (
    <>
      <header className="app-header">
        <HeaderLogo />
        <h1>Data Sources & Coverage</h1>
        <span className="sub">Provenance, history span, and licensing</span>
        <nav>
          <Link href="/">Wastewater</Link>
          <Link href="/clinical">Clinical data</Link>
        </nav>
      </header>

      <div className="content">
        <p className="muted">
          Every value links back to its public source. Absolute concentrations
          are not comparable across labs, so the dashboard&apos;s default metric
          is each site&apos;s percentile within its own history. Sources marked{" "}
          <span className="badge planned">planned</span> are mapped but not yet
          ingested.
        </p>

        <h2 className="section-title" style={{ marginTop: 20 }}>Wastewater</h2>
        {loading && <p role="status">Loading source coverage…</p>}
        {error && <p role="alert">Could not load source coverage: {error}</p>}
        {!loading && !error && (
          <SourceTable sources={SOURCES} cov={cov} unitLabel="sites" />
        )}

        <h2 className="section-title" style={{ marginTop: 28 }}>
          Clinical surveillance (CDC / HHS)
        </h2>
        <p className="muted">
          Healthcare-based indicators shown on the{" "}
          <Link href="/clinical">clinical page</Link>, reported weekly per
          jurisdiction rather than per site.
        </p>
        {clinicalError ? (
          <p role="alert">Could not load clinical coverage: {clinicalError}</p>
        ) : (
          <SourceTable sources={CLINICAL_SOURCES} cov={clinicalCov} unitLabel="jurisdictions" />
        )}

        <p className="muted" style={{ marginTop: 20, fontSize: 12 }}>
          Roadmap sources (RIVM NL, RKI DE, Obépine FR, Eawag CH, Queensland AU,
          plus EU4S and historical archives Biobot / Ontario / UK) are tracked in
          the project plan and will appear here as their connectors land.
        </p>
      </div>
    </>
  );
}
