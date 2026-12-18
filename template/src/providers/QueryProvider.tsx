'use client';

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useState } from 'react';
import type { ReactNode } from 'react';

import { GC_MEDIUM, STALE_MEDIUM } from '@/constants/queryTimings';
import { shouldRetryQuery } from '@/lib/queryRetry';

type QueryProviderProps = { children: ReactNode };

// The one query client of the app and its defaults (DATA-026, DATA-033). A query hook repeats a default only to
// change it, from a named constant. Mutations are not retried by default: a mutation hook opts in (DATA-027).
export function QueryProvider({ children }: QueryProviderProps) {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: { staleTime: STALE_MEDIUM, gcTime: GC_MEDIUM, retry: shouldRetryQuery },
        },
      }),
  );
  return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
}
