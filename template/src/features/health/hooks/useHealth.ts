import { useSelector } from '@xstate/store-react';
import { useEffect } from 'react';

import { healthActions, healthStore, selectIsDetailsOpen } from '../store/health.store';
import type { HealthStatus } from '../types/health.types';

import { useHealthQuery } from './useHealthQuery';

// The one source of the health view: query data, store state and handlers (DATA-022).
export function useHealth(initialHealth: HealthStatus) {
  const query = useHealthQuery(initialHealth);
  const isDetailsOpen = useSelector(healthStore, selectIsDetailsOpen);

  // The store lives at module scope, so the next visit must not start from this visit's state (DATA-030).
  useEffect(() => () => healthActions.viewLeft(), []);

  return {
    health: query.data,
    isFetching: query.isFetching,
    errorMessage: query.isError ? query.error.message : null,
    isDetailsOpen,
    onToggleDetails: healthActions.detailsToggled,
    onCheckAgain: () => {
      void query.refetch();
    },
  };
}
