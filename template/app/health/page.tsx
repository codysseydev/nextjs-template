import { Health } from '@/features/health/Health';
import { fetchHealthOnServer } from '@/features/health/services/health.server';
import { ROUTES } from '@/constants/routes';
import { generateStaticPageMetadata } from '@/lib/metadata';
import { loadOrNotFound } from '@/lib/pageData';

// DATA-007: this page shows live backend state, so a prerendered copy would be wrong the moment it is served.
// It is on the per-request page list in docs/ARCHITECTURE.md with that reason (DATA-006).
export const dynamic = 'force-dynamic';

export const metadata = generateStaticPageMetadata({
  title: 'API health',
  description:
    'Shows whether the backend API answers and whether its database is reachable. The report is read from the API on every request.',
  path: ROUTES.health,
  noindex: true,
});

export default async function HealthPage() {
  const health = await loadOrNotFound(fetchHealthOnServer);
  return <Health initialHealth={health} />;
}
