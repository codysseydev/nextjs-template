import type { HealthStatus } from '../types/health.types';

// The API is up when it answered, so the report is healthy when its database is reachable too.
export function isHealthy(health: HealthStatus): boolean {
  return health.database_reachable;
}

// One sentence for the report, built as one string so it reaches the HTML as one text node.
export function describeHealth(health: HealthStatus): string {
  const database = isHealthy(health) ? 'reachable' : 'unreachable';
  return `${health.app} on ${health.environment}: database ${database}`;
}
