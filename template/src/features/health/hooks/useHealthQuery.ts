import { queryOptions, useQuery } from '@tanstack/react-query';

import { STALE_SHORT } from '@/constants/queryTimings';
import { seedUpdatedAt } from '@/lib/archiveSeed';

import { healthService } from '../services/health.service';
import type { HealthStatus } from '../types/health.types';

// The one definition of the health query (DATA-023). The server read is the seed: the client trusts it until
// `STALE_SHORT` passes, so mounting the view does not fetch again (DATA-014).
function healthQueryOptions(seed: HealthStatus) {
  return queryOptions({
    queryKey: ['health', 'status'],
    queryFn: ({ signal }) => healthService.fetchHealth({ signal }),
    staleTime: STALE_SHORT,
    initialData: seed,
    initialDataUpdatedAt: seedUpdatedAt('fresh'),
  });
}

export function useHealthQuery(seed: HealthStatus) {
  return useQuery(healthQueryOptions(seed));
}
