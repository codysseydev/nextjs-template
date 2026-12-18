// Finds the HTTP status on an error or on its `cause` chain. A service that wraps the HTTP failure keeps the cause,
// so retry and message code never read `error.message` for a status (DATA-026).
export function getErrorStatus(error: unknown): number | undefined {
  let current: unknown = error;
  for (let depth = 0; depth < 5 && current instanceof Error; depth += 1) {
    if ('status' in current && typeof current.status === 'number' && current.status > 0) {
      return current.status;
    }
    current = current.cause;
  }
  return undefined;
}
