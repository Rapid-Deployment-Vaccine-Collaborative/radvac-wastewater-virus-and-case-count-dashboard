import assert from "node:assert/strict";
import { test } from "node:test";
import { resolveTimeWindow, timeWindowFrom } from "../app/lib/time-window";

const sec = (d: string) => Date.parse(`${d}T00:00:00Z`) / 1000;
// Weekly x values, 2024-01-01 → 2026-11-30.
const xs: number[] = [];
for (let t = sec("2024-01-01"); t <= sec("2026-11-30"); t += 7 * 86_400) xs.push(t);
const last = xs[xs.length - 1];

test("presets count back from the latest date; All is the whole range", () => {
  assert.deepEqual(resolveTimeWindow("", xs), [xs[0], last]);
  assert.deepEqual(resolveTimeWindow("1y", xs), [sec("2025-11-30"), last]);
  // A window longer than the data is clamped to its start.
  assert.deepEqual(resolveTimeWindow("2y", [sec("2026-01-05"), last]), [sec("2026-01-05"), last]);
});

test("fixed and open-ended windows resolve and round-trip", () => {
  assert.deepEqual(resolveTimeWindow("2025-01-06..2025-06-30", xs), [sec("2025-01-06"), sec("2025-06-30")]);
  assert.deepEqual(resolveTimeWindow("2025-01-06..", xs), [sec("2025-01-06"), last]);
  assert.equal(timeWindowFrom(sec("2025-01-06"), sec("2025-06-30"), xs), "2025-01-06..2025-06-30");
  assert.equal(timeWindowFrom(sec("2025-01-06"), last, xs), "2025-01-06..");
  assert.equal(timeWindowFrom(xs[0], last, xs), "");
  // Dates outside the data are clamped; junk falls back to all data.
  assert.deepEqual(resolveTimeWindow("2019-01-01..2030-01-01", xs), [xs[0], last]);
  assert.deepEqual(resolveTimeWindow("bogus", xs), [xs[0], last]);
});
