import assert from "node:assert/strict";
import { test } from "node:test";
import {
  WASTEWATER_DEFAULTS,
  clinicalQuery,
  parseWastewaterQuery,
  wastewaterQuery,
} from "../app/lib/share";

const parse = (qs: string) => parseWastewaterQuery(Object.fromEntries(new URLSearchParams(qs)));

test("wastewater view round-trips through the URL", () => {
  const view = {
    view: "seasonal" as const,
    pathogen: "influenza_a" as const,
    yMode: "units" as const,
    selection: { country: "NZ", admin1: "Hawke's Bay" },
    seasonalCountry: "CA",
    logScale: true,
    countries: ["DK", "NZ", "US"],
    time: "2025-01-06..2026-03-02",
  };
  assert.deepEqual(parse(wastewaterQuery(view)), view);
  assert.match(wastewaterQuery(view), /region=NZ:Hawke%27s\+Bay/);
});

test("default wastewater view is a short link", () => {
  assert.equal(wastewaterQuery(WASTEWATER_DEFAULTS), "pathogen=sars_cov_2");
  assert.deepEqual(parse(""), WASTEWATER_DEFAULTS);
});

test("invalid wastewater params fall back to defaults", () => {
  assert.deepEqual(
    parse("view=bogus&pathogen=ebola&y=log&region=:CA&country=usa&smooth=4&log=yes"),
    WASTEWATER_DEFAULTS,
  );
  // admin1 may itself contain a colon; only the first one separates country.
  assert.deepEqual(parse("region=us:A:B").selection, { country: "US", admin1: "A:B" });
  // Sub-national series shown as their own "country" (ISO 3166-2) round-trip too.
  assert.equal(parse("country=US-CO").seasonalCountry, "US-CO");
  assert.deepEqual(parse("region=US-CO:Boulder").selection, { country: "US-CO", admin1: "Boulder" });
});

test("clinical query omits defaults and includes range and overlay", () => {
  const base = { pathogen: "influenza", metric: "ed_visits_pct", state: "CA" };
  assert.equal(
    clinicalQuery({ ...base, map: "state", range: "3y", overlay: false }),
    "pathogen=influenza&metric=ed_visits_pct&state=CA",
  );
  assert.equal(
    clinicalQuery({ ...base, map: "county", range: "all", overlay: true }),
    "pathogen=influenza&metric=ed_visits_pct&state=CA&map=county&range=all&overlay=1",
  );
});

test("trend countries ticked in the legend round-trip through the URL", () => {
  const view = { ...WASTEWATER_DEFAULTS, countries: ["US-CO", "SE", "US"] };
  const qs = wastewaterQuery(view);
  assert.equal(qs, "pathogen=sars_cov_2&countries=SE,US,US-CO");
  assert.deepEqual(parse(qs).countries, ["SE", "US", "US-CO"]);
  // Default (US only) is omitted; unticking everything is kept as an empty list.
  assert.doesNotMatch(wastewaterQuery(WASTEWATER_DEFAULTS), /countries/);
  assert.equal(wastewaterQuery({ ...WASTEWATER_DEFAULTS, countries: [] }), "pathogen=sars_cov_2&countries=");
  assert.deepEqual(parse("countries=").countries, []);
  // Lower case is accepted; junk and duplicates are dropped.
  assert.deepEqual(parse("countries=se,bogus!,SE,nl").countries, ["NL", "SE"]);
});

test("trend time window: presets, fixed and open-ended ranges, junk rejected", () => {
  assert.equal(parse("time=1y").time, "1y");
  assert.equal(parse("time=2025-01-06..").time, "2025-01-06..");
  assert.equal(wastewaterQuery({ ...WASTEWATER_DEFAULTS, time: "6m" }), "pathogen=sars_cov_2&time=6m");
  for (const bad of ["5y", "2025-01-06", "2026-03-02..2025-01-06", "x..y", "2025-01-06..2026-03-02..x"])
    assert.equal(parse(`time=${bad}`).time, "", bad);
});
