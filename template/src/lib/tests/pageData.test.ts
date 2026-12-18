// @vitest-environment node
import { describe, expect, it, vi } from 'vite-plus/test';

import { loadOrNotFound } from '@/lib/pageData';
import { UpstreamApiError } from '@/lib/upstreamApiError';

const notFoundMock = vi.hoisted(() =>
  vi.fn(() => {
    throw new Error('NEXT_NOT_FOUND');
  }),
);

vi.mock('next/navigation', () => ({ notFound: notFoundMock }));

describe('loadOrNotFound', () => {
  it('returns what the fetcher returns', async () => {
    expect(await loadOrNotFound(() => Promise.resolve('page data'))).toBe('page data');
  });

  it('calls notFound on a 404 from the API', async () => {
    const fetcher = () => Promise.reject(new UpstreamApiError('missing', { status: 404 }));

    await expect(loadOrNotFound(fetcher)).rejects.toThrow('NEXT_NOT_FOUND');
    expect(notFoundMock).toHaveBeenCalledTimes(1);
  });

  it('rethrows every other failure', async () => {
    notFoundMock.mockClear();
    const outage = new UpstreamApiError('down', { status: 503 });

    await expect(loadOrNotFound(() => Promise.reject(outage))).rejects.toBe(outage);
    expect(notFoundMock).not.toHaveBeenCalled();
  });
});
