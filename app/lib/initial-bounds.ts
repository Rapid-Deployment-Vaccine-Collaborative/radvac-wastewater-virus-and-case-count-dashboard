export type Bounds = [[number, number], [number, number]];
export const US_BOUNDS: Bounds = [[-125, 24], [-66, 50]];
// France, Benelux, Germany, Switzerland and Denmark: the European countries with data.
export const EUROPE_BOUNDS: Bounds = [[-5, 42], [16, 58]];

/** Start on Europe for viewers whose browser time zone is European, else the US. */
export function initialBounds(timeZone?: string): Bounds {
  let tz = timeZone;
  if (tz === undefined) {
    try {
      tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    } catch {
      tz = "";
    }
  }
  return tz?.startsWith("Europe/") ? EUROPE_BOUNDS : US_BOUNDS;
}
