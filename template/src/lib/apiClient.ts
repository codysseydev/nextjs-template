import { API_ROUTES } from '@/constants/apiRoutes';
import { CSRF_COOKIE_NAME, CSRF_FAILURE_STATUS, CSRF_HEADER_NAME } from '@/constants/csrf';
import { API_BASE_URL } from '@/lib/env';
import { getCookie } from '@/lib/getCookie';
import { withQuery } from '@/lib/withQuery';
import type { QueryParams } from '@/lib/withQuery';

import { ApiClientError, parseApiErrorBody } from './apiClientError';
import type { ApiErrorBody } from './apiClientError';

type RequestOptions = {
  params?: QueryParams;
  signal?: AbortSignal;
};

// An empty body (a 204) reads as `null`, so a call that ignores the body gets a value and not a parse error.
async function readBody<T>(response: Response): Promise<T> {
  const text = await response.text();
  try {
    return JSON.parse(text === '' ? 'null' : text);
  } catch (error) {
    throw new ApiClientError('The API sent a body that is not JSON.', {
      status: response.status,
      cause: error,
    });
  }
}

async function readErrorBody(response: Response): Promise<ApiErrorBody> {
  try {
    return parseApiErrorBody(await response.json());
  } catch {
    // Safe to ignore: an empty body, an HTML page or a dropped connection. The status still reaches the caller.
    return {};
  }
}

async function send<T>(
  method: string,
  path: string,
  body: unknown,
  options: RequestOptions,
  hasReplayed: boolean,
): Promise<T> {
  const headers = new Headers({ Accept: 'application/json' });
  if (body !== undefined) {
    headers.set('Content-Type', 'application/json');
  }
  // The CSRF cookie is not a session credential: script reads it on purpose (ACCESS-009).
  const csrfToken = getCookie(CSRF_COOKIE_NAME);
  if (csrfToken !== null) {
    headers.set(CSRF_HEADER_NAME, csrfToken);
  }

  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}${withQuery(path, options.params)}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      // The session lives in the API's HttpOnly cookie, so every request carries cookies.
      credentials: 'include',
      signal: options.signal,
    });
  } catch (error) {
    throw new ApiClientError('The API could not be reached.', { status: 0, cause: error });
  }

  // After a CSRF failure: fetch a fresh CSRF cookie once and replay. The flag makes a second failure reject.
  if (response.status === CSRF_FAILURE_STATUS && !hasReplayed) {
    await fetch(`${API_BASE_URL}${API_ROUTES.csrfCookie}`, {
      credentials: 'include',
      signal: options.signal,
    });
    return send<T>(method, path, body, options, true);
  }
  if (!response.ok) {
    throw new ApiClientError(`The API answered ${response.status}.`, {
      status: response.status,
      body: await readErrorBody(response),
    });
  }
  return readBody<T>(response);
}

// The one browser client of the API (DATA-039): base URL from the env module, cookies on every request.
// Only `*.service.ts` files import it. The caller names the response type: `apiClient.get<OrderResponse>(...)`.
export const apiClient = {
  get: <T>(path: string, options: RequestOptions = {}): Promise<T> =>
    send<T>('GET', path, undefined, options, false),
  post: <T = null>(path: string, body?: unknown, options: RequestOptions = {}): Promise<T> =>
    send<T>('POST', path, body, options, false),
  put: <T = null>(path: string, body?: unknown, options: RequestOptions = {}): Promise<T> =>
    send<T>('PUT', path, body, options, false),
  patch: <T = null>(path: string, body?: unknown, options: RequestOptions = {}): Promise<T> =>
    send<T>('PATCH', path, body, options, false),
  delete: <T = null>(path: string, options: RequestOptions = {}): Promise<T> =>
    send<T>('DELETE', path, undefined, options, false),
};
