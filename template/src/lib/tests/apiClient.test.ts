import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test';

import { apiClient, ApiClientError } from '@/lib/apiClient';
import { at } from '@/lib/testing/at';

const fetchMock = vi.hoisted(() => vi.fn<typeof fetch>());

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status });
}

function clearCookie(name: string) {
  document.cookie = `${name}=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/`;
}

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
  clearCookie('XSRF-TOKEN');
});

describe('apiClient', () => {
  it('sends the request to the base URL with cookies and returns the parsed body', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ data: { ok: true } }));

    const body = await apiClient.get<{ data: { ok: boolean } }>('/api/things', {
      params: { page: 2 },
    });

    expect(body).toEqual({ data: { ok: true } });
    const [url, init] = at(fetchMock.mock.calls, 0);
    expect(url).toBe('http://localhost:8000/api/things?page=2');
    expect(init?.credentials).toBe('include');
    expect(init?.method).toBe('GET');
  });

  it('copies the CSRF cookie into the CSRF header', async () => {
    document.cookie = 'XSRF-TOKEN=token%3D1; path=/';
    fetchMock.mockResolvedValue(jsonResponse({}));

    await apiClient.get('/api/things');

    const headers = new Headers(at(fetchMock.mock.calls, 0)[1]?.headers);
    expect(headers.get('X-XSRF-TOKEN')).toBe('token=1');
  });

  it('sends no CSRF header when the cookie is absent', async () => {
    fetchMock.mockResolvedValue(jsonResponse({}));

    await apiClient.get('/api/things');

    const headers = new Headers(at(fetchMock.mock.calls, 0)[1]?.headers);
    expect(headers.has('X-XSRF-TOKEN')).toBe(false);
  });

  it('sends a JSON body on a write', async () => {
    fetchMock.mockResolvedValue(jsonResponse({}, 201));

    await apiClient.post('/api/things', { name: 'a' });

    const init = at(fetchMock.mock.calls, 0)[1];
    expect(init?.method).toBe('POST');
    expect(init?.body).toBe('{"name":"a"}');
    expect(new Headers(init?.headers).get('Content-Type')).toBe('application/json');
  });

  it('fetches a fresh CSRF cookie once after a CSRF failure and replays the request', async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse({}, 419))
      .mockResolvedValueOnce(new Response(null, { status: 204 }))
      .mockResolvedValueOnce(jsonResponse({ data: 'saved' }));

    const body = await apiClient.post('/api/things', { name: 'a' });

    expect(body).toEqual({ data: 'saved' });
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(at(fetchMock.mock.calls, 1)[0]).toBe('http://localhost:8000/sanctum/csrf-cookie');
    expect(at(fetchMock.mock.calls, 2)[0]).toBe('http://localhost:8000/api/things');
  });

  it('rejects when the replay fails with a CSRF failure too', async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse({}, 419))
      .mockResolvedValueOnce(new Response(null, { status: 204 }))
      .mockResolvedValueOnce(jsonResponse({}, 419));

    await expect(apiClient.post('/api/things', {})).rejects.toMatchObject({ status: 419 });
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('throws an ApiClientError with the status of a failed response', async () => {
    fetchMock.mockResolvedValue(jsonResponse({}, 404));

    const failure = await apiClient.get('/api/things').catch((error: unknown) => error);

    expect(failure).toBeInstanceOf(ApiClientError);
    expect(failure).toMatchObject({ status: 404 });
  });

  it('throws with status 0 and the cause when no response arrives', async () => {
    const networkFailure = new TypeError('Failed to fetch');
    fetchMock.mockRejectedValue(networkFailure);

    const failure = await apiClient.get('/api/things').catch((error: unknown) => error);

    expect(failure).toMatchObject({ status: 0, cause: networkFailure });
  });

  it('reads an empty body as null', async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 204 }));

    expect(await apiClient.delete('/api/things/1')).toBeNull();
  });
});
