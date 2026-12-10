// Source registry. Drives the ingestion matrix AND the live coverage page.
// Keep this in sync with the connectors in ingestion/connectors/.

import { PATHOGEN_LABELS, type Pathogen } from "./schema";
import { CLINICAL_PATHOGEN_LABELS, type ClinicalPathogen } from "./clinical";

export type AccessKind = "socrata" | "ckan" | "csv" | "github" | "api" | "dashboard";
export type Tier = "A" | "B" | "C" | "D";

export interface SourceManifest {
  id: string; // matches Measurement.source_id and the connector filename
  /** Wastewater (default) or clinical (CDC/HHS healthcare surveillance, /clinical page). */
  kind?: "wastewater" | "clinical";
  name: string;
  country: string; // ISO alpha-2, ISO 3166-2 for a sub-national series shown on its own (e.g. "US-CO"), or "EU"/"GLOBAL"
  region_label: string; // human description of coverage
  pathogens: (Pathogen | ClinicalPathogen)[]; // what we currently ingest from this source
  earliest: string; // earliest data date we expect (YYYY-MM or YYYY-MM-DD)
  access: AccessKind;
  license: string;
  homepage: string;
  tier: Tier;
  /** False until a connector exists; the Sources page lists only implemented sources. */
  implemented: boolean;
  /**
   * Set (with implemented: false) when a source was evaluated and cannot be ingested.
   * Kept as a record of why; not shown on the Sources page.
   */
  not_ingested?: string;
}

export const SOURCES: SourceManifest[] = [
  {
    id: "cdc_nwss",
    name: "CDC National Wastewater Surveillance System (NWSS)",
    country: "US",
    region_label: "United States — 1,500+ sites, all states & territories",
    pathogens: ["sars_cov_2", "influenza_a", "mpox", "measles"],
    earliest: "2020-01",
    access: "socrata",
    license: "Public domain (U.S. Government)",
    homepage: "https://www.cdc.gov/nwss/",
    tier: "A",
    implemented: true,
  },
  {
    id: "canada_phac",
    name: "Canada Health Infobase — National Wastewater Monitoring",
    country: "CA",
    region_label: "Canada — national network",
    pathogens: ["sars_cov_2", "influenza_a", "influenza_b", "rsv"],
    earliest: "2020-10",
    access: "csv",
    license: "Open Government Licence — Canada",
    homepage: "https://health-infobase.canada.ca/wastewater/",
    tier: "A",
    implemented: true,
  },
  {
    id: "esr_nz",
    name: "ESR — New Zealand Wastewater Surveillance",
    country: "NZ",
    region_label: "New Zealand — national",
    pathogens: ["sars_cov_2"],
    earliest: "2021-07",
    access: "github",
    license: "Open (ESR)",
    homepage: "https://github.com/ESR-NZ/covid_in_wastewater",
    tier: "A",
    implemented: true,
  },
  {
    id: "rivm_nl",
    name: "RIVM — Dutch National Sewage Surveillance",
    country: "NL",
    region_label:
      "Netherlands — 317 treatment plants in all 12 provinces (about 40% sampled weekly since July 2025)",
    pathogens: ["sars_cov_2"],
    earliest: "2020-03",
    access: "csv",
    license: "CC BY 4.0 (RIVM); plant locations CC0 (Rijkswaterstaat / PDOK)",
    homepage: "https://www.rivm.nl/en/wastewater-research",
    tier: "A",
    implemented: true,
  },
  {
    id: "sumeau_fr",
    name: "Santé publique France — SUM'Eau Wastewater Surveillance",
    country: "FR",
    region_label:
      "France — 54 treatment plants in all 13 metropolitan regions, weekly (values smoothed by SpF)",
    pathogens: ["sars_cov_2"],
    earliest: "2022-08",
    access: "api",
    license: "Licence Ouverte 2.0 (Etalab)",
    homepage: "https://odisse.santepubliquefrance.fr/explore/dataset/sum-eau-indicateurs/information/",
    tier: "A",
    implemented: true,
  },
  {
    id: "amelag_de",
    name: "Robert Koch Institute — AMELAG Wastewater Surveillance",
    country: "DE",
    region_label:
      "Germany — about 170 treatment plants in all 16 federal states, ~2 samples a week",
    pathogens: ["sars_cov_2", "influenza_a", "influenza_b", "rsv"],
    earliest: "2021-11",
    access: "github",
    license: "CC BY 4.0",
    homepage: "https://github.com/robert-koch-institut/Abwassersurveillance_AMELAG",
    tier: "A",
    implemented: true,
  },
  {
    id: "sciensano_be",
    name: "Sciensano — National Wastewater-Based Epidemiological Surveillance",
    country: "BE",
    region_label:
      "Belgium — about 45 treatment plants in Flanders, Wallonia and Brussels, weekly (flu and RSV at 30 plants since 2024)",
    pathogens: ["sars_cov_2", "influenza_a", "influenza_b", "rsv"],
    earliest: "2020-06",
    access: "api",
    license: "CC BY-NC-SA 4.0 (non-commercial)",
    homepage: "https://www.geo.be/catalog/details/002a8732-18f7-4537-8572-9efcbefb2a96",
    tier: "A",
    implemented: true,
  },
  {
    id: "bag_ch",
    name: "Swiss Federal Office of Public Health (BAG) with Eawag, plus Basel-Stadt cantonal lab",
    country: "CH",
    region_label:
      "Switzerland — 10 treatment plants (one per canton) plus Liechtenstein's, most days; plus ARA Basel from the Basel-Stadt cantonal lab",
    pathogens: ["sars_cov_2", "influenza_a", "influenza_b", "rsv"],
    earliest: "2021-07",
    access: "csv",
    license: "BAG: open use with attribution (opendata.swiss); Basel-Stadt: CC BY 4.0",
    homepage: "https://opendata.swiss/en/dataset/covid19-abteilung-uebertragbare-krankheiten",
    tier: "A",
    implemented: true,
  },
  {
    id: "ssi_dk",
    name: "Statens Serum Institut — National Wastewater Surveillance",
    country: "DK",
    region_label:
      "Denmark — 29 treatment plants, published only as 5 regional averages (SARS-CoV-2) and a national average (influenza A), weekly",
    pathogens: ["sars_cov_2", "influenza_a"],
    earliest: "2022-01",
    access: "csv",
    license: "Open data, attribution to Statens Serum Institut",
    homepage:
      "https://en.ssi.dk/surveillance-and-preparedness/surveillance-in-denmark/national-wastewater-surveillance-of-sars-cov-2-and-influenza-a",
    tier: "B",
    implemented: true,
  },
  {
    id: "slu_se",
    name: "SLU (Swedish University of Agricultural Sciences) — Virus surveillance in wastewater (SEEC)",
    country: "SE",
    region_label: "Sweden — ~19 treatment plants, weekly samples (Mondays)",
    pathogens: ["sars_cov_2", "influenza_a", "influenza_b", "rsv"],
    earliest: "2023-09",
    access: "csv",
    license: "CC BY 4.0",
    homepage: "https://www.pathogens.se/dashboards/slu-wastewater/",
    tier: "A",
    implemented: true,
  },
  {
    id: "cdphe_co",
    name: "Colorado Department of Public Health and Environment (CDPHE) — Wastewater Surveillance",
    country: "US-CO",
    region_label:
      "Colorado — ~22 sentinel utilities, updated twice weekly; shown as its own line (CDC NWSS already counts these plants in the US line)",
    pathogens: ["sars_cov_2", "influenza_a", "influenza_b", "rsv"],
    earliest: "2024-09",
    access: "api",
    license: "No restrictions on use or dissemination (CDPHE Open Data)",
    homepage: "https://cdphe.colorado.gov/dcphr/wastewater",
    tier: "A",
    implemented: true,
  },
  {
    id: "phs_scot",
    name: "Public Health Scotland (PHS) — COVID-19 wastewater surveillance (with SEPA)",
    country: "GB-SCT",
    region_label: "Scotland — ~110 treatment works, weekly averages, SARS-CoV-2 only",
    pathogens: ["sars_cov_2"],
    earliest: "2020-05",
    access: "ckan",
    license: "UK Open Government Licence v3.0",
    homepage:
      "https://www.opendata.nhs.scot/dataset/viral-respiratory-diseases-including-influenza-and-covid-19-data-in-scotland",
    tier: "A",
    implemented: true,
  },
  {
    id: "qld_au",
    name: "Queensland Health — Wastewater Surveillance",
    country: "AU",
    region_label: "Australia — Queensland, 2020-07 → 2022-09 (program closed)",
    pathogens: ["sars_cov_2"],
    earliest: "2020-07",
    access: "ckan",
    license: "CC BY 4.0",
    homepage:
      "https://www.data.qld.gov.au/dataset/queensland-wastewater-surveillance-for-sars-cov-2",
    tier: "A",
    implemented: false,
    not_ingested:
      "Publishes only detect / non-detect per sample, with no concentration to rank within a site's history. The program closed on 30 September 2022.",
  },
];

/** Clinical (healthcare-based) surveillance — see ingestion/clinical/connectors.ts. */
export const CLINICAL_SOURCES: SourceManifest[] = [
  {
    id: "cdc_nhsn_hrd",
    kind: "clinical",
    name: "CDC NHSN — Weekly Hospital Respiratory Data",
    country: "US",
    region_label: "United States — national + states & territories (hospital admissions)",
    pathogens: ["sars_cov_2", "influenza", "rsv"],
    earliest: "2020-08",
    access: "socrata",
    license: "Public domain (U.S. Government)",
    homepage: "https://www.cdc.gov/nhsn/psc/hospital-respiratory-reporting.html",
    tier: "A",
    implemented: true,
  },
  {
    id: "cdc_nssp_ed",
    kind: "clinical",
    name: "CDC NSSP — Emergency Department Visits",
    country: "US",
    region_label: "United States — national + states (% of ED visits); county map by health service area, several states unpublished",
    pathogens: ["sars_cov_2", "influenza", "rsv"],
    earliest: "2022-10",
    access: "socrata",
    license: "Public domain (U.S. Government)",
    homepage: "https://www.cdc.gov/nssp/",
    tier: "A",
    implemented: true,
  },
  {
    id: "cdc_nrevss",
    kind: "clinical",
    name: "CDC NREVSS — Respiratory Test Positivity",
    country: "US",
    region_label: "United States — national (% of lab tests positive)",
    pathogens: ["sars_cov_2", "influenza", "rsv"],
    earliest: "2022-10",
    access: "socrata",
    license: "Public domain (U.S. Government)",
    homepage: "https://www.cdc.gov/nrevss/",
    tier: "A",
    implemented: true,
  },
  {
    id: "cdc_covid_cases",
    kind: "clinical",
    name: "CDC — Weekly COVID-19 Cases and Deaths by State (archived)",
    country: "US",
    region_label: "United States — states; collection ended May 2023",
    pathogens: ["sars_cov_2"],
    earliest: "2020-01",
    access: "socrata",
    license: "Public domain (U.S. Government)",
    homepage: "https://data.cdc.gov/d/pwn4-m3yp",
    tier: "B",
    implemented: true,
  },
];

export const ALL_SOURCES: SourceManifest[] = [...SOURCES, ...CLINICAL_SOURCES];

export const SOURCE_BY_ID: Record<string, SourceManifest> = Object.fromEntries(
  ALL_SOURCES.map((s) => [s.id, s]),
);

/** Display label for a pathogen from either vocabulary. */
export function pathogenLabel(p: Pathogen | ClinicalPathogen): string {
  return (
    (PATHOGEN_LABELS as Record<string, string>)[p] ??
    (CLINICAL_PATHOGEN_LABELS as Record<string, string>)[p] ??
    p
  );
}
