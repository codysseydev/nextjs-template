import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test';

import { apiClient } from '@/lib/apiClient';
import { ApiClientError } from '@/lib/apiClientError';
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

  it('keeps the body of the second CSRF failure', async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse({ code: 'first_failure' }, 419))
      .mockResolvedValueOnce(new Response(null, { status: 204 }))
      .mockResolvedValueOnce(jsonResponse({ code: 'second_failure' }, 419));

    const failure = await apiClient.post('/api/things', {}).catch((error: unknown) => error);

    expect(failure).toMatchObject({ status: 419, body: { code: 'second_failure' } });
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
    expect(failure).toHaveProperty('body', {});
  });

  it.each([401, 409, 422, 429])('keeps the status and body of a %i', async (status) => {
    const sent = {
      message: 'The order is locked.',
      code: 'order_locked',
      errors: { starts_at: ['The start is in the past.'] },
    };
    fetchMock.mockResolvedValue(jsonResponse(sent, status));

    const failure = await apiClient.get('/api/things').catch((error: unknown) => error);

    expect(failure).toBeInstanceOf(ApiClientError);
    expect(failure).toMatchObject({ status, message: `The API answered ${status}.` });
    expect(failure).toHaveProperty('body', sent);
  });

  it.each([
    ['an HTML page', '<html><body>Bad gateway</body></html>'],
    ['empty', ''],
    ['null', 'null'],
    ['a list', '["order_locked"]'],
    ['a string', '"order_locked"'],
  ])('reads no details from a failed response whose body is %s', async (_name, text) => {
    fetchMock.mockResolvedValue(new Response(text, { status: 502 }));

    const failure = await apiClient.get('/api/things').catch((error: unknown) => error);

    expect(failure).toBeInstanceOf(ApiClientError);
    expect(failure).toMatchObject({ status: 502 });
    expect(failure).toHaveProperty('body', {});
  });

  it.each([
    [{ code: 'order_locked', errors: [] }, { code: 'order_locked' }],
    [{ code: 7, message: 'Locked.' }, { message: 'Locked.' }],
    [
      { message: null, errors: { starts_at: ['Required.'] } },
      { errors: { starts_at: ['Required.'] } },
    ],
    [{ code: 'order_locked', errors: { starts_at: 'Required.' } }, { code: 'order_locked' }],
  ])('keeps the well-formed parts of the body %j', async (sent, kept) => {
    fetchMock.mockResolvedValue(jsonResponse(sent, 422));

    const failure = await apiClient.get('/api/things').catch((error: unknown) => error);

    expect(failure).toHaveProperty('body', kept);
  });

  it('keeps the status when the connection drops while the failed body is read', async () => {
    const brokenStream = new ReadableStream({
      start(controller) {
        controller.error(new TypeError('terminated'));
      },
    });
    fetchMock.mockResolvedValue(new Response(brokenStream, { status: 503 }));

    const failure = await apiClient.get('/api/things').catch((error: unknown) => error);

    expect(failure).toBeInstanceOf(ApiClientError);
    expect(failure).toMatchObject({ status: 503 });
    expect(failure).toHaveProperty('body', {});
  });

  it('reads an empty body as null', async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 204 }));

    expect(await apiClient.delete('/api/things/1')).toBeNull();
  });
});
