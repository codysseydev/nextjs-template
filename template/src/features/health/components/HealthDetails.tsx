import type { HealthStatus } from '../types/health.types';

type HealthDetailsProps = {
  id: string;
  health: HealthStatus;
};

// The raw fields of the report, shown on request.
export function HealthDetails({ id, health }: HealthDetailsProps) {
  return (
    <dl
      id={id}
      className="grid grid-cols-[max-content_1fr] gap-x-4 gap-y-1 rounded-surface border border-subtle bg-surface p-4"
    >
      <dt className="text-muted">App</dt>
      <dd className="wrap-break-word text-body">{health.app}</dd>
      <dt className="text-muted">Environment</dt>
      <dd className="wrap-break-word text-body">{health.environment}</dd>
      <dt className="text-muted">Database</dt>
      <dd className="text-body">{health.database_reachable ? 'Reachable' : 'Unreachable'}</dd>
    </dl>
  );
}
