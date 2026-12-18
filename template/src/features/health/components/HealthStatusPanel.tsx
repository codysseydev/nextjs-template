import { Button } from '@/features/global-ui/Button/Button';
import { ErrorState } from '@/features/global-ui/ErrorState/ErrorState';
import { FetchingIndicator } from '@/features/global-ui/FetchingIndicator/FetchingIndicator';

import type { HealthStatus } from '../types/health.types';
import { describeHealth } from '../utils/healthStatus';

import { HealthDetails } from './HealthDetails';

type HealthStatusPanelProps = {
  health: HealthStatus;
  isFetching: boolean;
  // Set when the last check failed. It is already a user-facing sentence (DATA-047).
  errorMessage: string | null;
  isDetailsOpen: boolean;
  onCheckAgain: () => void;
  onToggleDetails: () => void;
};

const DETAILS_ID = 'health-details';

// The markup of the health view, with no hooks: the entry component feeds it, and a story renders it alone.
export function HealthStatusPanel({
  health,
  isFetching,
  errorMessage,
  isDetailsOpen,
  onCheckAgain,
  onToggleDetails,
}: HealthStatusPanelProps) {
  return (
    <section aria-labelledby="health-heading" className="flex flex-col gap-4">
      <h1 id="health-heading">API health</h1>
      {errorMessage === null ? (
        <p className="wrap-break-word text-body">{describeHealth(health)}</p>
      ) : (
        <ErrorState variant="inline" message={errorMessage} />
      )}
      <FetchingIndicator isFetching={isFetching} label="Checking" />
      <div className="flex flex-wrap gap-3">
        <Button onClick={onCheckAgain}>Check again</Button>
        <Button
          variant="secondary"
          aria-expanded={isDetailsOpen}
          aria-controls={DETAILS_ID}
          onClick={onToggleDetails}
        >
          {isDetailsOpen ? 'Hide details' : 'Show details'}
        </Button>
      </div>
      {isDetailsOpen ? <HealthDetails id={DETAILS_ID} health={health} /> : null}
    </section>
  );
}
