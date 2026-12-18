'use client';

import { HealthStatusPanel } from './components/HealthStatusPanel';
import { useHealth } from './hooks/useHealth';
import type { HealthStatus } from './types/health.types';

type HealthProps = {
  // The report the server read for this request. It seeds the client query.
  initialHealth: HealthStatus;
};

export function Health({ initialHealth }: HealthProps) {
  const { health, isFetching, errorMessage, isDetailsOpen, onCheckAgain, onToggleDetails } =
    useHealth(initialHealth);

  return (
    <HealthStatusPanel
      health={health}
      isFetching={isFetching}
      errorMessage={errorMessage}
      isDetailsOpen={isDetailsOpen}
      onCheckAgain={onCheckAgain}
      onToggleDetails={onToggleDetails}
    />
  );
}
