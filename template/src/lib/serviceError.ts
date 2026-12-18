import { getErrorStatus } from '@/lib/errorStatus';

// The wait message for a 429 (DATA-071). A 429 is never retried.
export const RATE_LIMIT_MESSAGE = 'Too many requests. Please wait a moment and try again.';

// Turns a transport failure into an error whose message a user can read (DATA-047). The original error stays
// as `cause`, so retry code still finds the status there.
export function toServiceError(error: unknown): Error {
  return new Error(messageFor(getErrorStatus(error)), { cause: error });
}

function messageFor(status: number | undefined): string {
  if (status === undefined) {
    return 'The server could not be reached. Check your connection and try again.';
  }
  if (status === 429) {
    return RATE_LIMIT_MESSAGE;
  }
  if (status >= 500) {
    return 'The server had a problem. Please try again in a moment.';
  }
  return 'Something went wrong. Please try again.';
}
