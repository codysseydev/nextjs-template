// @vitest-environment node
import { describe, expect, it } from 'vite-plus/test';

import { ApiClientError } from '@/lib/apiClient';
import { RATE_LIMIT_MESSAGE, toServiceError } from '@/lib/serviceError';

describe('toServiceError', () => {
  it('keeps the original error as the cause', () => {
    const original = new ApiClientError('failed', { status: 500 });

    expect(toServiceError(original).cause).toBe(original);
  });

  it('maps a 429 to the wait message', () => {
    expect(toServiceError(new ApiClientError('failed', { status: 429 })).message).toBe(
      RATE_LIMIT_MESSAGE,
    );
  });

  it('maps a 5xx to a server problem message', () => {
    expect(toServiceError(new ApiClientError('failed', { status: 502 })).message).toBe(
      'The server had a problem. Please try again in a moment.',
    );
  });

  it('maps a failure with no response to a connection message', () => {
    expect(toServiceError(new ApiClientError('offline', { status: 0 })).message).toBe(
      'The server could not be reached. Check your connection and try again.',
    );
    expect(toServiceError(new TypeError('Failed to fetch')).message).toBe(
      'The server could not be reached. Check your connection and try again.',
    );
  });

  it('maps any other status to the generic message', () => {
    expect(toServiceError(new ApiClientError('failed', { status: 403 })).message).toBe(
      'Something went wrong. Please try again.',
    );
  });
});
