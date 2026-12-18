'use client';

import { PAGE_CONTAINER } from '@/constants/layout';
import { Button } from '@/features/global-ui/Button/Button';
import { ErrorState } from '@/features/global-ui/ErrorState/ErrorState';
import { getErrorDigest } from '@/lib/errorDigest';

import './globals.css';

// Replaces the root layout when the layout itself fails (DATA-050), so it renders its own document and no `<main>`.
export default function GlobalError({ error, retry }: { error: unknown; retry: () => void }) {
  const digest = getErrorDigest(error);
  return (
    <html lang="en">
      <body className="min-h-dvh">
        <div className={`flex flex-col gap-4 ${PAGE_CONTAINER}`}>
          <h1>The app could not load</h1>
          <ErrorState>
            {digest === null ? null : <p className="text-muted">{`Reference: ${digest}`}</p>}
            <div>
              <Button onClick={() => retry()}>Try again</Button>
            </div>
          </ErrorState>
        </div>
      </body>
    </html>
  );
}
