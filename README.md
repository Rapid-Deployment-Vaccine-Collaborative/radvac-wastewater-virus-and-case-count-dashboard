# Global Wastewater Viral Surveillance Dashboard

A public-good dashboard aggregating **wastewater (sewage) viral-concentration data**
for SARS-CoV-2, influenza, and more — from public sources worldwide, with as much
historical depth as each source allows (back to **2020** for the deepest series).

- **Map** of state/region activity, colored by each site's percentile within its own
  history (the only metric that's comparable across labs — absolute concentrations are not).
- **Pathogen switcher** and **trend charts** (national + drill-down per region), with a
  y-axis toggle between within-site activity (0–100) and each source's own units.
- **Clinical page** (`/clinical`) with CDC/HHS hospital admissions, ED visits, test
  positivity and the archived COVID-19 case series for the US and each state, with the
  matching wastewater trend overlaid and a latest-week table across states.
- **Sources page** with provenance, history span, and licensing for every source.

Currently ingesting **1.2M+ measurements** from CDC NWSS (US, 2020-07→, 2,330 sites,
SARS-CoV-2 + influenza A), Canada Health Infobase (2020-10→), ESR New Zealand
(2021-06→), RIVM Netherlands (2020-03→, 317 treatment plants), and Santé publique France SUM'Eau
(2022-08→, 54 treatment plants, weekly), and RKI AMELAG Germany (2021-11→, ~170 treatment plants,
SARS-CoV-2, influenza A/B and RSV), Sciensano Belgium (2020-06→, ~45 treatment plants, SARS-CoV-2,
influenza A/B and RSV), the Swiss BAG/Eawag program (2022-02→, 10 plants plus Liechtenstein's, same four
viruses) with the Basel-Stadt cantonal series, and SSI Denmark (2022-01→, 5 regional SARS-CoV-2
averages plus national influenza A; SSI publishes no per-plant data), and SLU Sweden (2023-09→,
~19 treatment plants, SARS-CoV-2, influenza A/B and RSV, via the Swedish Pathogens Portal), and Public Health
Scotland (2020-05→, ~110 treatment works, SARS-CoV-2 only, weekly, via the NHS Scotland Open Data portal). Colorado's
own CDPHE program (2024-09→, ~22 utilities, updated twice weekly, adds influenza B and RSV) is shown as a
separate "Colorado (CDPHE)" line, off by default, because CDC NWSS already counts those plants in the US line. More connectors (EU4S and
historical archives) are tracked in the project plan.
Queensland Health's dataset was evaluated and is not ingested: it publishes only
detect / non-detect results and the program closed in September 2022.

## Architecture (free-tier-first)

Heavy ingestion runs **off Vercel** so the app fits Vercel's free Hobby tier:

```
GitHub Actions (daily cron)  ──run connectors──▶  normalize (DuckDB)
        │                                                │
        │  commit public/aggregates/*.json               ├─▶ data/lake/**.parquet
        ▼  (triggers Vercel redeploy)                     ▼   (site-level, optional → Cloudflare R2)
Vercel (Next.js)  ──serves──▶  static JSON aggregates (map + trends)
                               DuckDB-WASM → R2 Parquet (site-level drill-down, future)
```

- **Ingestion** — TypeScript + [DuckDB](https://duckdb.org) (`@duckdb/node-api`). Each
  connector is a thin SQL transform reading a source (Socrata / CSV / GitHub) and emitting
  the unified `Measurement` schema. See `ingestion/connectors/`.
- **Aggregates** — `ingestion/lib/writers.ts` computes each site's within-history
  percentile, averages each site's readings before averaging across sites, then writes small JSON (`public/aggregates/`) the dashboard reads directly,
  plus a partitioned Parquet lake (`data/lake/`, optionally synced to R2).
- **Frontend** — Next.js (App Router) + MapLibre GL (OpenStreetMap raster basemap) + uPlot.

## Quick start

Requires **Node 20–22** (see caveat below).

```bash
npm install
npm run ingest:all   # pull all sources → public/aggregates/*.json + data/lake/
npm run dev          # http://localhost:3000
```

Fast iteration on a subset:

```bash
CDC_LIMIT=20000 npm run ingest -- cdc_nwss esr_nz   # cap CDC rows, pick connectors
```

## Clinical surveillance (CDC / HHS)

CDC stopped collecting COVID-19 case reports in May 2023, so the clinical page tracks the
healthcare indicators CDC still publishes weekly (all Socrata on data.cdc.gov, public domain):

| Source | Dataset | Metrics | Geography | History |
|---|---|---|---|---|
| NHSN Hospital Respiratory Data | `ua7e-t2fy` | new admissions, admissions per 100k (COVID-19, flu, RSV) | national + states/territories | 2020-08→ (RSV 2023-10→) |
| NSSP Emergency Departments | `rdmq-nq56` | % of ED visits | national + states | 2022-10→ |
| NREVSS clinical labs | `seuz-s2cv` | % of tests positive | national | 2022-10→ |
| COVID-19 cases & deaths (archived) | `pwn4-m3yp` | weekly cases, deaths | national + states | 2020-01→2023-05 |

```bash
npm run ingest:clinical   # → public/aggregates/clinical/{index,US-*.json}
```

The clinical pipeline (`ingestion/clinical/`, `ingestion/run-clinical.ts`) is separate
from wastewater ingestion: rows are one value per jurisdiction per MMWR week, keyed by
the week-ending Saturday, and publication aborts (keeping the previous files) if any
dataset fails or a row has a non-Saturday week. The archived case series uses Thursday–
Wednesday weeks and is assigned to the MMWR week that holds four of its days; NYC is
folded into NY. The wastewater overlay shifts each Monday-keyed wastewater week to the
Saturday of the same week. NHSN reporting was voluntary from May to October 2024, so
admissions undercount in that window. Per-jurisdiction files keep the page download
small: it loads the index, the national file, and the selected state.

### Clinical map

The left panel of `/clinical` is a state choropleth (`clinical/map.json`): the selected
pathogen's admissions per 100k or % of ED visits, last 52 weeks with a week slider, in five
classes whose thresholds (20/40/60/80th percentiles over the year) stay fixed across weeks.
Raw counts aren't comparable across states, so for those metrics the map shows admissions
per 100k. Boundaries are the `us-atlas` TopoJSON files, copied into `clinical/` at ingest.

**County-level (sparse data)** switches to CDC's NSSP ED activity level (Very Low → Very
High) per county (`clinical/counties.json`, NSSP `rdmq-nq56` sub-state rows). Caveats,
measured in November 2026:

- CDC computes these per health service area (949 HSAs), and every county in an HSA shows
  the same value.
- About 29% of HSA-weeks are blank, and around a dozen states (including CA, FL, PA, OH)
  publish no county data at all. The legend lists them from the data.
- HSA series are about twice as noisy week to week as state series. State-level NSSP, by
  contrast, tracks NHSN admissions closely (median r ≈ 0.94 COVID, 0.91 flu, 0.70 RSV).

The county rows are fetched with `cdc_nssp_ed` (about 500k rows, about a minute). If they
fail validation (non-Saturday weeks, unknown levels, bad FIPS, or counties in one HSA
disagreeing in more than 1% of HSA-weeks), the whole clinical run aborts and keeps the
previous files.

## Deploy to Vercel

1. Push this repo to GitHub.
2. Import it on Vercel (framework auto-detected as Next.js; no env vars required for MVP).
   The committed `public/aggregates/*.json` is all the dashboard needs.
3. Enable the **Ingest** GitHub Action (Actions tab). It refreshes the wastewater and
   clinical aggregates daily and commits them back, which triggers a Vercel redeploy. No Vercel cron needed.

### Optional: Cloudflare R2 (site-level Parquet)

For site-level / full-history drill-downs (DuckDB-WASM), set these as **GitHub repo
secrets** (the ingestion uploads the Parquet lake; 10 GB free, $0 egress). See
`.env.example`:

```
R2_ACCOUNT_ID  R2_ACCESS_KEY_ID  R2_SECRET_ACCESS_KEY  R2_BUCKET  R2_PREFIX
```

Without them, ingestion is a no-op for R2 and the MVP runs entirely on JSON aggregates.

## Adding a connector

1. Create `ingestion/connectors/<source>.ts` exporting a `Connector` whose `selects()`
   returns SQL producing the canonical columns (wrap your inner SELECT in `canonicalize()`).
2. Register it in `ingestion/connectors/index.ts`.
3. Add a manifest entry to `shared/sources.ts` (drives the sources page).
4. `npm run ingest -- <source>` and check the sources page.

Map source units/labels into the controlled vocabularies in `shared/schema.ts`. Absolute
concentrations are kept faithfully in `value_raw`/`unit_raw`; cross-source comparison uses
the within-site percentile computed during aggregation.

## Caveat: local production build on Node 23

`next build` stalls in its compile worker on **Node 23.x** (an odd, non-LTS release
outside Next's supported range), and webpack's persistent cache fails on Dropbox/cloud-
synced folders. `npm run dev` and Vercel builds (Node 20/22, clean FS) are unaffected.
Use Node 20–22 locally (`nvm use`, an `.nvmrc` is provided) to build for production.

## Data sources & licensing

All current sources are public domain or openly licensed (CDC: U.S. public domain;
Canada: Open Government Licence; ESR NZ: open; RIVM NL: CC BY 4.0; SUM'Eau FR: Licence Ouverte 2.0; RKI AMELAG DE: CC BY 4.0; Sciensano BE: CC BY-NC-SA 4.0, non-commercial; BAG CH: open use with attribution; Basel-Stadt: CC BY 4.0; SSI DK: open with attribution; SLU SE: CC BY 4.0; PHS Scotland: OGL v3; CDPHE CO: no restrictions). Every value links back to its source on
the [sources page](/sources). Attribution is preserved per source license.

See the full source inventory and roadmap in the project plan.

## Validation and data safeguards

```bash
npm run typecheck
npm run lint
npm test
npm run build
```

All requested datasets must return rows successfully before ingestion replaces the
published files. A failed or empty dataset aborts the run and retains the existing
lake and aggregates. An explicitly selected subset still replaces the dataset with
that subset; use `ingest:all` for production refreshes.

Map and trend averages give each reporting site equal weight within the displayed
window or week. Seasonal medians and source-unit trends (`trends_units.json`: weekly
median across sites of each site's weekly median) retain fractional concentrations. Gray map markers
have a latest sample more than 90 days old; selecting a marker shows its sample date.
This threshold indicates data freshness, not a health-risk category.
