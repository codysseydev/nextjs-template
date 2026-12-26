import * as z from 'zod';

import { findInCauseChain } from './errorStatus';

// Each field is read on its own: PHP sends an empty map as `[]`, and that must not lose a valid `code`.
const apiErrorBodySchema = z.object({
  message: z.string().optional().catch(undefined),
  code: z.string().optional().catch(undefined),
  errors: z.record(z.string(), z.array(z.string())).optional().catch(undefined),
});

export type ApiErrorBody = z.infer<typeof apiErrorBodySchema>;

export function parseApiErrorBody(value: unknown): ApiErrorBody {
  const parsed = apiErrorBodySchema.safeParse(value);
  return parsed.success ? parsed.data : {};
}

// The error a failed API call throws. `status` is the HTTP status, or 0 when no response arrived.
export class ApiClientError extends Error {
  readonly status: number;
  // What the API sent with the failure. `body.message` is for logs: no code builds UI text from it (DATA-047).
  readonly body: ApiErrorBody;

  constructor(message: string, options: { status: number; body?: ApiErrorBody; cause?: unknown }) {
    super(message, { cause: options.cause });
    this.name = 'ApiClientError';
    this.status = options.status;
    this.body = options.body ?? {};
  }
}

function isApiClientError(error: Error): error is ApiClientError {
  return error instanceof ApiClientError;
}

export function getApiErrorBody(error: unknown): ApiErrorBody {
  return findInCauseChain(error, isApiClientError)?.body ?? {};
}
