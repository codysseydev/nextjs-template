// The digest Next.js attaches to a server error, or null. In production the digest replaces the message, so it is
// what a user can quote and the server logs can be searched for (DATA-052). `error` is `unknown` in Next.js 16.
export function getErrorDigest(error: unknown): string | null {
  if (error instanceof Error && 'digest' in error && typeof error.digest === 'string') {
    return error.digest;
  }
  return null;
}
