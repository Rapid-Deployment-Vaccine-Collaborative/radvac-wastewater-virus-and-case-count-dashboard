import assert from "node:assert/strict";
import { test } from "node:test";
import { EUROPE_BOUNDS, US_BOUNDS, initialBounds } from "../app/lib/initial-bounds";

test("map starts on Europe for European time zones, US otherwise", () => {
  assert.deepEqual(initialBounds("Europe/Berlin"), EUROPE_BOUNDS);
  assert.deepEqual(initialBounds("Europe/London"), EUROPE_BOUNDS);
  assert.deepEqual(initialBounds("America/New_York"), US_BOUNDS);
  assert.deepEqual(initialBounds("Pacific/Auckland"), US_BOUNDS);
  assert.deepEqual(initialBounds(""), US_BOUNDS);
});
