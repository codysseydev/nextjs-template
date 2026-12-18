import 'server-only';

import { EDGE_CACHED_ROUTE } from '@/constants/edgeCache';
import { API_BASE_URL } from '@/lib/env';
import { UpstreamApiError } from '@/lib/upstreamApiError';
import { withQuery } from '@/lib/withQuery';
import type { QueryParams } from '@/lib/withQuery';

const SERVER_FETCH_TIMEOUT_MS = 10_000;

// The server fetch for one listing or document that only the render reads (DATA-011): no retry, one 10 s deadline.
// It sends no cookies: server code never reads member cookies or headers (DATA-064).
export async function serverFetchJson<T>(
  path: string,
  options: { params?: QueryParams } = {},
): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}${withQuery(path, options.params)}`, {
      ...EDGE_CACHED_ROUTE,
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(SERVER_FETCH_TIMEOUT_MS),
    });
  } catch (error) {
    throw new UpstreamApiError('The API could not be reached.', { status: 0, cause: error });
  }
  if (!response.ok) {
    throw new UpstreamApiError(`The API answered ${response.status}.`, { status: response.status });
  }
  try {
    return await response.json();
  } catch (error) {
    throw new UpstreamApiError('The API sent a body that is not JSON.', {
      status: response.status,
      cause: error,
    });
  }
}
