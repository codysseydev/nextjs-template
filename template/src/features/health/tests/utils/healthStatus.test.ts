// @vitest-environment node
import { describe, expect, it } from 'vite-plus/test';

import type { HealthStatus } from '../../types/health.types';
import { describeHealth, isHealthy } from '../../utils/healthStatus';

const reachable: HealthStatus = {
  app: 'Orders API',
  environment: 'production',
  database_reachable: true,
};
const unreachable: HealthStatus = { ...reachable, database_reachable: false };

describe('isHealthy', () => {
  it('is true when the database is reachable', () => {
    expect(isHealthy(reachable)).toBe(true);
  });

  it('is false when the database is unreachable', () => {
    expect(isHealthy(unreachable)).toBe(false);
  });
});

describe('describeHealth', () => {
  it('names the app, the environment and a reachable database', () => {
    expect(describeHealth(reachable)).toBe('Orders API on production: database reachable');
  });

  it('names an unreachable database', () => {
    expect(describeHealth(unreachable)).toBe('Orders API on production: database unreachable');
  });
});
