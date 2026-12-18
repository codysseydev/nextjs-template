// Named stale and garbage-collection times (DATA-033). Add a name here when a query first needs it.

// A query that must not show old data for long, such as a live status.
export const STALE_SHORT = 10_000;
// The QueryProvider defaults: 60 s stale, 5 min before an unused query is dropped.
export const STALE_MEDIUM = 60_000;
export const GC_MEDIUM = 300_000;
