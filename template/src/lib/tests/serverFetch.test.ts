// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test';

import { serverFetchJson } from '@/lib/serverFetch';
import { at } from '@/lib/testing/at';
import { isNotFoundError, UpstreamApiError } from '@/lib/upstreamApiError';

// `server-only` throws outside a Next.js build, so the test replaces it.
vi.mock('server-only', () => ({}));

const fetchMock = vi.hoisted(() => vi.fn<typeof fetch>());

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('serverFetchJson', () => {
  it('returns the parsed body and sends no cookies', async () => {
    fetchMock.mockResolvedValue(new Response('{"data":{"ok":true}}'));

    const body = await serverFetchJson<{ data: { ok: boolean } }>('/api/things', {
      params: { page: 1 },
    });

    expect(body).toEqual({ data: { ok: true } });
    const [url, init] = at(fetchMock.mock.calls, 0);
    expect(url).toBe('http://localhost:8000/api/things?page=1');
    expect(init?.credentials).toBeUndefined();
    expect(init?.cache).toBe('no-store');
  });

  it('throws an UpstreamApiError with the status of a failed response', async () => {
    fetchMock.mockResolvedValue(new Response('{}', { status: 503 }));

    const failure = await serverFetchJson('/api/things').catch((error: unknown) => error);

    expect(failure).toBeInstanceOf(UpstreamApiError);
    expect(failure).toMatchObject({ status: 503 });
    expect(isNotFoundError(failure)).toBe(false);
  });

  it('recognises a 404 through isNotFoundError', async () => {
    fetchMock.mockResolvedValue(new Response('{}', { status: 404 }));

    const failure = await serverFetchJson('/api/things').catch((error: unknown) => error);

    expect(isNotFoundError(failure)).toBe(true);
  });

  it('throws with status 0 when no response arrives', async () => {
    fetchMock.mockRejectedValue(new TypeError('fetch failed'));

    await expect(serverFetchJson('/api/things')).rejects.toMatchObject({ status: 0 });
  });

  it('throws when the body is not JSON', async () => {
    fetchMock.mockResolvedValue(new Response('<html>'));

    await expect(serverFetchJson('/api/things')).rejects.toBeInstanceOf(UpstreamApiError);
  });
});
