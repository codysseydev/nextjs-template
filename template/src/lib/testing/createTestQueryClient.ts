import { QueryClient } from '@tanstack/react-query';

// The query client for tests (TYPES-034): no retry, so an error state shows at once, and no garbage collection timer.
export function createTestQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false } },
  });
}
