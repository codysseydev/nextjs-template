// The error the server fetches throw (DATA-011). `status` is the HTTP status, or 0 when no response arrived
// (a network failure or the timeout). Read `status` or call `isNotFoundError`, never `message`.
export class UpstreamApiError extends Error {
  readonly status: number;

  constructor(message: string, options: { status: number; cause?: unknown }) {
    super(message, { cause: options.cause });
    this.name = 'UpstreamApiError';
    this.status = options.status;
  }
}

export function isNotFoundError(error: unknown): boolean {
  return error instanceof UpstreamApiError && error.status === 404;
}
