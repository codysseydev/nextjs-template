import 'server-only';

import { API_ROUTES } from '@/constants/apiRoutes';
import { serverFetchJson } from '@/lib/serverFetch';

import type { HealthResponse, HealthStatus } from '../types/health.types';

// Reads the health report for a server render. It throws `UpstreamApiError`; the page decides what that means.
export async function fetchHealthOnServer(): Promise<HealthStatus> {
  const response = await serverFetchJson<HealthResponse>(API_ROUTES.health.status);
  return response.data;
}
