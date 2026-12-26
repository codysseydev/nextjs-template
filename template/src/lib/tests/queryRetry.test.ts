// @vitest-environment node
import { describe, expect, it } from 'vite-plus/test';

import { ApiClientError } from '@/lib/apiClientError';
import { shouldRetryQuery } from '@/lib/queryRetry';
import { toServiceError } from '@/lib/serviceError';
import { UpstreamApiError } from '@/lib/upstreamApiError';

describe('shouldRetryQuery', () => {
  it.each([400, 401, 404, 422, 429])('never retries a %i', (status) => {
    expect(shouldRetryQuery(0, new ApiClientError('failed', { status }))).toBe(false);
  });

  it('retries a 5xx up to three times', () => {
    const outage = new ApiClientError('failed', { status: 503 });

    expect(shouldRetryQuery(0, outage)).toBe(true);
    expect(shouldRetryQuery(2, outage)).toBe(true);
    expect(shouldRetryQuery(3, outage)).toBe(false);
  });

  it('retries a failure with no response', () => {
    expect(shouldRetryQuery(0, new ApiClientError('offline', { status: 0 }))).toBe(true);
    expect(shouldRetryQuery(0, new TypeError('Failed to fetch'))).toBe(true);
  });

  it('finds the status on the cause of a service error', () => {
    const wrapped = toServiceError(new ApiClientError('failed', { status: 404 }));

    expect(shouldRetryQuery(0, wrapped)).toBe(false);
  });

  it('reads the status of an upstream error too', () => {
    expect(shouldRetryQuery(0, new UpstreamApiError('missing', { status: 404 }))).toBe(false);
  });
});
