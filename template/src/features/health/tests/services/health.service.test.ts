// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vite-plus/test';

import { at } from '@/lib/testing/at';

import { healthService } from '../../services/health.service';
import type { HealthResponse } from '../../types/health.types';

const getMock = vi.hoisted(() => vi.fn());

vi.mock('@/lib/apiClient', () => ({ apiClient: { get: getMock } }));

// A recorded response of the Health slice (`StatusResource`), with the null-free fields it sends.
const response: HealthResponse = {
  data: { app: 'Orders API', environment: 'testing', database_reachable: true },
};

beforeEach(() => {
  getMock.mockReset();
});

describe('healthService.fetchHealth', () => {
  it('reads the health path and unwraps the report', async () => {
    getMock.mockResolvedValue(response);
    const signal = new AbortController().signal;

    const health = await healthService.fetchHealth({ signal });

    expect(health).toEqual(response.data);
    expect(at(getMock.mock.calls, 0)).toEqual(['/api/health/status', { signal }]);
  });

  it('throws a user-facing error and keeps the cause when the API fails', async () => {
    const failure = Object.assign(new Error('failed'), { status: 503 });
    getMock.mockRejectedValue(failure);

    const thrown = await healthService.fetchHealth().catch((error: unknown) => error);

    expect(thrown).toMatchObject({
      message: 'The server had a problem. Please try again in a moment.',
      cause: failure,
    });
  });
});
