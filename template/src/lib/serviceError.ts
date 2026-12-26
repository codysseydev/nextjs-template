import { getErrorStatus } from '@/lib/errorStatus';

import { getApiErrorBody } from './apiClientError';

// The wait message for a 429 (DATA-071). A 429 is never retried.
export const RATE_LIMIT_MESSAGE = 'Too many requests. Please wait a moment and try again.';

// An error whose message is safe to show. `code` is set only for an API code the service listed.
export class ServiceError extends Error {
  readonly code: string | undefined;

  constructor(message: string, options: { cause: unknown; code?: string }) {
    super(message, { cause: options.cause });
    this.name = 'ServiceError';
    this.code = options.code;
  }
}

// `hasOwn`, so an API code such as `constructor` is not found on the prototype and taken as listed.
function isListedCode<Code extends string>(
  code: string | undefined,
  codeMessages: Readonly<Record<Code, string>>,
): code is Code {
  return code !== undefined && Object.hasOwn(codeMessages, code);
}

// Turns a transport failure into an error whose message a user can read (DATA-047). The original error stays
// as `cause`, so retry code still finds the status there.
export function toServiceError<Code extends string>(
  error: unknown,
  codeMessages?: Readonly<Record<Code, string>>,
): ServiceError {
  const status = getErrorStatus(error);
  const { code } = getApiErrorBody(error);
  if (codeMessages === undefined || !isListedCode(code, codeMessages)) {
    return new ServiceError(messageFor(status), { cause: error });
  }
  // A 429 keeps the wait message: whatever the code says, the user has to wait (DATA-071).
  const message = status === 429 ? RATE_LIMIT_MESSAGE : codeMessages[code];
  return new ServiceError(message, { cause: error, code });
}

// The listed code of a caught error, typed, for a caller that acts on one code.
export function getServiceErrorCode<Code extends string>(
  error: unknown,
  codeMessages: Readonly<Record<Code, string>>,
): Code | undefined {
  if (error instanceof ServiceError && isListedCode(error.code, codeMessages)) {
    return error.code;
  }
  return undefined;
}

function messageFor(status: number | undefined): string {
  if (status === undefined) {
    return 'The server could not be reached. Check your connection and try again.';
  }
  if (status === 429) {
    return RATE_LIMIT_MESSAGE;
  }
  if (status >= 500) {
    return 'The server had a problem. Please try again in a moment.';
  }
  return 'Something went wrong. Please try again.';
}
