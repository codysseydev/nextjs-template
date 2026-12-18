'use client';

import { Button } from '@/features/global-ui/Button/Button';
import { ErrorState } from '@/features/global-ui/ErrorState/ErrorState';
import { getErrorDigest } from '@/lib/errorDigest';

// The route error boundary (DATA-050). It keeps the digest on screen (DATA-052).
export default function RouteError({ error, retry }: { error: unknown; retry: () => void }) {
  const digest = getErrorDigest(error);
  return (
    <section aria-labelledby="route-error-heading" className="flex flex-col gap-4">
      <h1 id="route-error-heading">This page could not load</h1>
      <ErrorState>
        {digest === null ? null : <p className="text-muted">{`Reference: ${digest}`}</p>}
        <div>
          <Button onClick={() => retry()}>Try again</Button>
        </div>
      </ErrorState>
    </section>
  );
}
