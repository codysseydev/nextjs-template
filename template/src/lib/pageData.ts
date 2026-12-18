import { notFound } from 'next/navigation';

import { isNotFoundError } from '@/lib/upstreamApiError';

// The fetch-or-404 step of a server page (DATA-002, STRUCT-029): a 404 from the API is a 404 page,
// every other failure is rethrown so the route error boundary shows it.
export async function loadOrNotFound<T>(fetcher: () => Promise<T>): Promise<T> {
  try {
    return await fetcher();
  } catch (error) {
    if (isNotFoundError(error)) {
      notFound();
    }
    throw error;
  }
}
