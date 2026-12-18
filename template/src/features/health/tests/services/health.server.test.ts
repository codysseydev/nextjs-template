// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vite-plus/test';

import { at } from '@/lib/testing/at';

import { fetchHealthOnServer } from '../../services/health.server';

vi.mock('server-only', () => ({}));

const serverFetchJsonMock = vi.hoisted(() => vi.fn());

vi.mock('@/lib/serverFetch', () => ({ serverFetchJson: serverFetchJsonMock }));

beforeEach(() => {
  serverFetchJsonMock.mockReset();
});

describe('fetchHealthOnServer', () => {
  it('reads the health path and unwraps the report', async () => {
    const report = { app: 'Orders API', environment: 'testing', database_reachable: false };
    serverFetchJsonMock.mockResolvedValue({ data: report });

    expect(await fetchHealthOnServer()).toEqual(report);
    expect(at(serverFetchJsonMock.mock.calls, 0)).toEqual(['/api/health/status']);
  });

  it('lets a failure through for the page to decide', async () => {
    const outage = new Error('down');
    serverFetchJsonMock.mockRejectedValue(outage);

    await expect(fetchHealthOnServer()).rejects.toBe(outage);
  });
});
