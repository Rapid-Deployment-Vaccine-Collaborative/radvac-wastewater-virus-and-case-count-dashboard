import type { Connector } from "./types";
import { canonicalize } from "./types";

// Santé publique France — SUM'Eau national wastewater surveillance (Odissé open data,
// Licence Ouverte 2.0 / Etalab). SARS-CoV-2 only, 54 treatment plants (STEU) in
// metropolitan France, one value per plant per week, 2022-08 → present.
//
// The value is the ratio of SARS-CoV-2 RNA (E gene, cg/L) to ammonium nitrogen (mg N/L),
// which normalizes for dilution, then smoothed by SpF with a hierarchical GAM. Smoothing
// means SpF revises recent weeks on each release; we re-read the whole file every run.
// Weeks are keyed by their first day (Monday), like our weekly aggregation.
//
// The indicators file is wide: one column per plant, named with a slug of the plant's
// name. The stations file carries name, population and coordinates. SpF publishes no
// region per plant and the SANDRE codes do not reliably embed the commune, so regions come
// from the table below (checked against geo.api.gouv.fr reverse geocoding, 2026-12-07).

const API = "https://odisse.santepubliquefrance.fr/api/explore/v2.1/catalog/datasets";
const INDICATORS = `${API}/sum-eau-indicateurs/exports/csv?delimiter=%3B`;
const STATIONS = `${API}/sumeau_stations/records?limit=100`;
const PROVENANCE = "https://odisse.santepubliquefrance.fr/explore/dataset/sum-eau-indicateurs/information/";

const ARA = "Auvergne-Rhône-Alpes";
const BFC = "Bourgogne-Franche-Comté";
const BRE = "Bretagne";
const CVL = "Centre-Val de Loire";
const COR = "Corse";
const GES = "Grand Est";
const HDF = "Hauts-de-France";
const IDF = "Île-de-France";
const NOR = "Normandie";
const NAQ = "Nouvelle-Aquitaine";
const OCC = "Occitanie";
const PDL = "Pays de la Loire";
const PAC = "Provence-Alpes-Côte d'Azur";

/** Plant column slug → region. A new plant without an entry is kept, with no region. */
export const FR_REGION_BY_PLANT: Record<string, string> = {
  amiens: HDF,
  angers_la_baumette: PDL,
  anglet_pont_de_l_aveugle_no2: NAQ,
  aquavara: CVL, // Bourges
  auxerre_appoigny: BFC,
  bastia_sud: COR,
  besancon_port_douvot: BFC,
  bonneuil_en_france: IDF,
  bordeaux_louis_fargue_2: NAQ,
  cannes: PAC,
  cap_sicie_amphitria: PAC, // Toulon
  carcassonne_nouvelle: OCC,
  carre_de_reunion: IDF, // Versailles
  chalon_sur_saone_port_barois: BFC,
  clermont_ferrand: ARA,
  cran_gevrier_siloe: ARA, // Annecy
  dijon: BFC,
  evry_centre_caece: IDF,
  grande_synthe: HDF,
  grenoble_aquapole: ARA,
  la_baule_escoublac_guerande_livery: PDL,
  la_rochelle: NAQ,
  lagny_sur_marne_st_thibault_des_vignes: IDF,
  le_havre: NOR,
  lens_loison_sous_lens: HDF,
  lescar: NAQ, // Pau
  lille_marquette_lez_lille: HDF,
  limoges: NAQ,
  lmm_le_mans_la_chauviniere: PDL,
  lyon_saint_fons: ARA,
  maera_ex_cereirede: OCC, // Montpellier
  marseille: PAC,
  maxeville: GES, // Nancy
  metz: GES,
  mondeville: NOR, // Caen
  nantes_1_tougas: PDL,
  nice_haliotis: PAC,
  nimes: OCC,
  orleans_la_chapelle_saint_mesmin: CVL,
  paris_marne_aval: IDF,
  paris_seine_amont: IDF,
  paris_seine_centre: IDF,
  poitiers_la_folie: NAQ,
  reims: GES,
  rennes: BRE,
  roubaix_wattrelos: HDF,
  rouen: NOR,
  saint_brieuc_le_legue: BRE,
  saint_etienne_furania: ARA,
  sausheim: GES, // Mulhouse
  steu_de_brest_zone_portuaire: BRE,
  strasbourg_la_wantzenau: GES,
  toulouse_ginestous: OCC,
  tours_la_riche_la_grange_david: CVL,
  valenciennes: HDF,
};

/**
 * Odissé's column slug for a plant name: accents stripped, lower case, every run of other
 * characters → "_". The two files spell some names differently ("TOURS, LA RICHE…" vs
 * "TOURS- LA RICHE…"), but their slugs agree.
 */
export function plantSlug(name: string): string {
  return name
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_|_$/g, "");
}

export interface FrPlant {
  slug: string;
  name: string;
  population: number | null;
  lat: number;
  lon: number;
}

interface StationRecord {
  nom?: unknown;
  population?: unknown;
  centroide?: { lat?: unknown; lon?: unknown } | null;
}

/** Stations with a usable name and a position in metropolitan France (incl. Corsica). */
export function parseStations(records: StationRecord[]): FrPlant[] {
  const plants: FrPlant[] = [];
  for (const r of records) {
    const name = String(r.nom ?? "").trim();
    const lat = Number(r.centroide?.lat);
    const lon = Number(r.centroide?.lon);
    if (!name || !(lat > 41 && lat < 51.5 && lon > -5.5 && lon < 10)) continue;
    const pop = Number(r.population);
    plants.push({ slug: plantSlug(name), name, population: pop > 0 ? pop : null, lat, lon });
  }
  return plants;
}

async function fetchStations(): Promise<FrPlant[]> {
  const res = await fetch(STATIONS, { signal: AbortSignal.timeout(120_000) });
  if (!res.ok) throw new Error(`SUM'Eau stations: HTTP ${res.status} from ${STATIONS}`);
  const body = (await res.json()) as { results?: StationRecord[] };
  const plants = parseStations(body.results ?? []);
  if (!plants.length) throw new Error(`SUM'Eau stations returned no usable plants: ${STATIONS}`);
  const unmapped = plants.filter((p) => !FR_REGION_BY_PLANT[p.slug]).map((p) => p.name);
  if (unmapped.length) console.warn(`  sumeau_fr: no region for ${unmapped.join(", ")}`);
  return plants;
}

const sqlStr = (s: string | null) => (s == null ? "NULL" : `'${s.replace(/'/g, "''")}'`);

/** `csv` is overridable so tests can run the same SQL on a local fixture. */
export function sumeauSelect(retrievedAt: string, plants: FrPlant[], csv = INDICATORS): string {
  const bySlug = new Map(plants.map((p) => [p.slug, p]));
  const slugs = [...new Set([...Object.keys(FR_REGION_BY_PLANT), ...bySlug.keys()])].sort();
  const values = slugs
    .map((slug) => {
      const p = bySlug.get(slug);
      return `(${sqlStr(slug)}, ${sqlStr(p?.name ?? null)}, ${sqlStr(FR_REGION_BY_PLANT[slug] ?? null)}, ${
        p?.lat ?? "NULL"}, ${p?.lon ?? "NULL"}, ${p?.population ?? "NULL"})`;
    })
    .join(",\n        ");
  return canonicalize(`
    WITH p AS (
      SELECT * FROM (VALUES
        ${values}
      ) AS t(slug, name, region, lat, lon, population)
    ),
    -- Every column except the week keys and SpF's own national/regional aggregates is a plant.
    long AS (
      UNPIVOT (
        SELECT COLUMNS(c -> c <> 'semaine' AND NOT regexp_matches(c, '^(national|region)_'))
        FROM read_csv('${csv}', delim = ';', header = true, all_varchar = true)
      )
      ON COLUMNS(* EXCLUDE (date_complet))
      INTO NAME slug VALUE v
    )
    SELECT
      'sumeau_fr'                                   AS source_id,
      'sumeau_fr:' || long.slug                     AS site_id,
      coalesce(p.name, long.slug)                   AS site_name,
      'FR'                                          AS country,
      p.region                                      AS admin1,
      NULL                                          AS admin2,
      p.lat                                         AS lat,
      p.lon                                         AS lon,
      p.population                                  AS population_served,
      'sars_cov_2'                                  AS pathogen,
      TRY_CAST(long.date_complet AS DATE)           AS sample_date,
      TRY_CAST(nullif(trim(long.v), '') AS DOUBLE)  AS value_raw,
      'SARS-CoV-2 RNA (cg/L) per mg N/L ammonium, smoothed' AS unit_raw,
      'concentration'                               AS metric_type,
      false                                         AS flow_normalized,
      false                                         AS pmmov_normalized,
      '${PROVENANCE}'                               AS provenance_url,
      TIMESTAMP '${retrievedAt}'                    AS retrieved_at
    FROM long LEFT JOIN p ON long.slug = p.slug
  `);
}

export const sumeauFr: Connector = {
  id: "sumeau_fr",
  async selects(retrievedAt: string) {
    return [sumeauSelect(retrievedAt, await fetchStations())];
  },
};
