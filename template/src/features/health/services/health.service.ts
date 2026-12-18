import { API_ROUTES } from '@/constants/apiRoutes';
import { apiClient } from '@/lib/apiClient';
import { toServiceError } from '@/lib/serviceError';

import type { HealthResponse, HealthStatus } from '../types/health.types';

// Reads the health report from the browser. A failure leaves as an error with a user-facing message (DATA-047).
async function fetchHealth(options: { signal?: AbortSignal } = {}): Promise<HealthStatus> {
  try {
    const response = await apiClient.get<HealthResponse>(API_ROUTES.health.status, options);
    return response.data;
  } catch (error) {
    throw toServiceError(error);
  }
}

export const healthService = { fetchHealth };
