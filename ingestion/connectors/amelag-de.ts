import type { Connector } from "./types";
import { canonicalize } from "./types";

// Robert Koch Institute — AMELAG wastewater surveillance (Germany), CC BY 4.0.
// One row per treatment plant × day × virus type in `amelag_einzelstandorte.tsv`
// (about 170 plants in all 16 federal states, 2021-11 → present, usually 2 samples a week).
// Days without a sample are present as rows with viruslast = NA; we drop those.
//
// Value: `viruslast_normalisiert`, gene copies/L normalized for flow (RKI scales each sample
// by its day's inflow relative to the plant's mean inflow, so the unit stays gc/L). Values
// below the limit of quantification are published as ½ LOQ (flag `unter_bg`); we keep them.
//
// Virus types → our vocabulary: SARS-CoV-2, Influenza A, Influenza B as-is; "Influenza A+B"
// (the sum) is skipped. RSV is published either as the sum of separate A and B assays
// ("RSV A+B") or from a combined assay ("RSV A/B"). A plant's RSV series uses "RSV A+B" if
// the plant ever reports it, else "RSV A/B", so one site never switches assay mid-series.
//
// The file has no coordinates; region markers use the federal-state centroids in
// ingestion/lib/centroids.ts.

const TSV =
  "https://raw.githubusercontent.com/robert-koch-institut/Abwassersurveillance_AMELAG/main/amelag_einzelstandorte.tsv";
const PROVENANCE = "https://github.com/robert-koch-institut/Abwassersurveillance_AMELAG";

/** Federal-state code (as in the `bundesland` column) → state name used as admin1. */
export const DE_STATES: Record<string, string> = {
  BB: "Brandenburg",
  BE: "Berlin",
  BW: "Baden-Württemberg",
  BY: "Bayern",
  HB: "Bremen",
  HE: "Hessen",
  HH: "Hamburg",
  MV: "Mecklenburg-Vorpommern",
  NI: "Niedersachsen",
  NW: "Nordrhein-Westfalen",
  RP: "Rheinland-Pfalz",
  SH: "Schleswig-Holstein",
  SL: "Saarland",
  SN: "Sachsen",
  ST: "Sachsen-Anhalt",
  TH: "Thüringen",
};

const sql = (s: string) => `'${s.replace(/'/g, "''")}'`;

/** `tsv` is overridable so tests can run the same SQL on a local fixture. */
export function amelagSelect(retrievedAt: string, tsv = TSV): string {
  const states = Object.entries(DE_STATES)
    .map(([code, name]) => `(${sql(code)}, ${sql(name)})`)
    .join(", ");
  return canonicalize(`
    WITH states AS (SELECT * FROM (VALUES ${states}) AS t(code, name)),
    raw AS (
      SELECT * FROM read_csv('${tsv}', delim = '\t', header = true, all_varchar = true,
                             nullstr = 'NA')
      WHERE viruslast IS NOT NULL AND viruslast_normalisiert IS NOT NULL
    ),
    rsv_choice AS (
      SELECT standort, bool_or(typ = 'RSV A+B') AS has_sum FROM raw
      WHERE typ IN ('RSV A+B', 'RSV A/B') GROUP BY standort
    ),
    picked AS (
      SELECT raw.*,
        CASE raw.typ
          WHEN 'SARS-CoV-2' THEN 'sars_cov_2'
          WHEN 'Influenza A' THEN 'influenza_a'
          WHEN 'Influenza B' THEN 'influenza_b'
          WHEN 'RSV A+B' THEN 'rsv'
          WHEN 'RSV A/B' THEN CASE WHEN r.has_sum THEN NULL ELSE 'rsv' END
        END AS pathogen
      FROM raw LEFT JOIN rsv_choice r USING (standort)
    )
    SELECT
      'amelag_de'                                     AS source_id,
      'amelag_de:' || standort                        AS site_id,
      standort                                        AS site_name,
      'DE'                                            AS country,
      coalesce(s.name, bundesland)                    AS admin1,
      NULL                                            AS admin2,
      NULL                                            AS lat,
      NULL                                            AS lon,
      TRY_CAST(einwohner AS DOUBLE)                   AS population_served,
      pathogen                                        AS pathogen,
      TRY_CAST(datum AS DATE)                         AS sample_date,
      TRY_CAST(viruslast_normalisiert AS DOUBLE)      AS value_raw,
      'gene copies/L, flow-normalized'                AS unit_raw,
      'concentration'                                 AS metric_type,
      true                                            AS flow_normalized,
      false                                           AS pmmov_normalized,
      '${PROVENANCE}'                                 AS provenance_url,
      TIMESTAMP '${retrievedAt}'                      AS retrieved_at
    FROM picked LEFT JOIN states s ON picked.bundesland = s.code
    WHERE pathogen IS NOT NULL
  `);
}

export const amelagDe: Connector = {
  id: "amelag_de",
  selects(retrievedAt: string) {
    return [amelagSelect(retrievedAt)];
  },
};
