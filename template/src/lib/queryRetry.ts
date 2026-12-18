import { getErrorStatus } from '@/lib/errorStatus';

const MAX_QUERY_RETRIES = 3;

// The default retry of every query (DATA-026): never after a 4xx (a 429 included), up to three times otherwise.
// TanStack Query's default `retryDelay` is already exponential.
export function shouldRetryQuery(failureCount: number, error: unknown): boolean {
  const status = getErrorStatus(error);
  if (status !== undefined && status >= 400 && status < 500) {
    return false;
  }
  return failureCount < MAX_QUERY_RETRIES;
}
