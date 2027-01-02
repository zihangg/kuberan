/** The browser's IANA time zone (e.g. "Asia/Kuala_Lumpur"), or "" if unknown. */
export function browserTimeZone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone ?? "";
}

/**
 * The zone to save for a user who has none yet, or null when there is nothing
 * to do. A saved zone is never replaced, so travelling or a second device does
 * not change it. `undefined` means an API without the field.
 */
export function timeZoneToSave(
  saved: string | undefined,
  browserZone: string
): string | null {
  return saved === "" && browserZone !== "" ? browserZone : null;
}

/**
 * Every zone to offer, sorted. The extra zones are kept even when the browser
 * does not list them (it omits "UTC" and some aliases).
 */
export function timeZoneOptions(...extra: string[]): string[] {
  const zones = new Set([
    ...Intl.supportedValuesOf("timeZone"),
    "UTC",
    ...extra.filter(Boolean),
  ]);
  return [...zones].sort();
}

/** "America/New_York" as "America/New York". */
export function timeZoneLabel(zone: string): string {
  return zone.replaceAll("_", " ");
}
