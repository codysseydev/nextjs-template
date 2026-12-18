// How old a server seed counts as when it reaches the client query (DATA-012). `fresh` is for data that is the same
// for every visitor: the client trusts it until `staleTime` passes and does not refetch on mount.
const SEED_AGE_MS = { fresh: 0 } as const;

type SeedKind = keyof typeof SEED_AGE_MS;

// The value for `initialDataUpdatedAt`. `now` is an argument so the clock is not a hidden dependency (DESIGN-010).
export function seedUpdatedAt(kind: SeedKind, now: number = Date.now()): number {
  return now - SEED_AGE_MS[kind];
}
