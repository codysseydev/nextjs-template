// The first error on the `cause` chain that matches. The depth limit stops a cause that points back at itself.
export function findInCauseChain<Found extends Error>(
  error: unknown,
  matches: (candidate: Error) => candidate is Found,
): Found | undefined {
  let current: unknown = error;
  for (let depth = 0; depth < 5 && current instanceof Error; depth += 1) {
    if (matches(current)) {
      return current;
    }
    current = current.cause;
  }
  return undefined;
}

// By shape and not by class: the browser client, the server fetches and tests each throw their own error.
function hasStatus(error: Error): error is Error & { status: number } {
  return 'status' in error && typeof error.status === 'number' && error.status > 0;
}

// Finds the HTTP status on an error or on its `cause` chain. A service that wraps the HTTP failure keeps the cause,
// so retry and message code never read `error.message` for a status (DATA-026).
export function getErrorStatus(error: unknown): number | undefined {
  return findInCauseChain(error, hasStatus)?.status;
}
