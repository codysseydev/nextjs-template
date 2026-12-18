// The fetch option of every server fetch for a page (CF-011). `no-store` skips Next.js's data cache, so the edge
// cache is the only cache. A prerendered page sets `export const revalidate = 86400` (one day) as its default.
export const EDGE_CACHED_ROUTE = { cache: 'no-store' } as const satisfies RequestInit;
