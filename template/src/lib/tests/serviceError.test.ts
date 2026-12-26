// @vitest-environment node
import { describe, expect, expectTypeOf, it } from 'vite-plus/test';

import { ApiClientError } from '@/lib/apiClientError';
import {
  getServiceErrorCode,
  RATE_LIMIT_MESSAGE,
  ServiceError,
  toServiceError,
} from '@/lib/serviceError';

const CODE_MESSAGES = {
  order_locked: 'This order is locked.',
  order_closed: 'This order is closed.',
};

describe('toServiceError', () => {
  it('keeps the original error as the cause', () => {
    const original = new ApiClientError('failed', { status: 500 });

    expect(toServiceError(original).cause).toBe(original);
  });

  it('maps a 429 to the wait message', () => {
    expect(toServiceError(new ApiClientError('failed', { status: 429 })).message).toBe(
      RATE_LIMIT_MESSAGE,
    );
  });

  it('maps a 5xx to a server problem message', () => {
    expect(toServiceError(new ApiClientError('failed', { status: 502 })).message).toBe(
      'The server had a problem. Please try again in a moment.',
    );
  });

  it('maps a failure with no response to a connection message', () => {
    expect(toServiceError(new ApiClientError('offline', { status: 0 })).message).toBe(
      'The server could not be reached. Check your connection and try again.',
    );
    expect(toServiceError(new TypeError('Failed to fetch')).message).toBe(
      'The server could not be reached. Check your connection and try again.',
    );
  });

  it('maps any other status to the generic message', () => {
    expect(toServiceError(new ApiClientError('failed', { status: 403 })).message).toBe(
      'Something went wrong. Please try again.',
    );
  });

  it('is a ServiceError with no code when the caller lists none', () => {
    const failure = new ApiClientError('failed', { status: 409, body: { code: 'order_locked' } });

    const mapped = toServiceError(failure);

    expect(mapped).toBeInstanceOf(ServiceError);
    expect(mapped).toMatchObject({ name: 'ServiceError', code: undefined });
  });

  it.each([409, 500])('gives the message of a listed code on a %i', (status) => {
    const failure = new ApiClientError('failed', { status, body: { code: 'order_locked' } });

    expect(toServiceError(failure, CODE_MESSAGES)).toMatchObject({
      message: 'This order is locked.',
      code: 'order_locked',
      cause: failure,
    });
  });

  it.each([
    ['an unlisted code', 'order_archived'],
    ['a code named like an object member', 'constructor'],
    ['no code', undefined],
  ])('keeps the status message for %s', (_name, code) => {
    const failure = new ApiClientError('failed', { status: 409, body: { code } });

    expect(toServiceError(failure, CODE_MESSAGES)).toMatchObject({
      message: 'Something went wrong. Please try again.',
      code: undefined,
    });
  });

  it('finds the code inside a cause chain', () => {
    const failure = new ApiClientError('failed', { status: 409, body: { code: 'order_locked' } });
    const wrapped = new Error('wrapped', { cause: failure });

    expect(toServiceError(wrapped, CODE_MESSAGES)).toMatchObject({
      message: 'This order is locked.',
      code: 'order_locked',
    });
  });

  it('keeps the wait message on a 429 with a listed code', () => {
    const failure = new ApiClientError('failed', { status: 429, body: { code: 'order_locked' } });

    expect(toServiceError(failure, CODE_MESSAGES)).toMatchObject({
      message: RATE_LIMIT_MESSAGE,
      code: 'order_locked',
    });
  });

  it('gives the connection message for a network failure when codes are listed', () => {
    const failure = new ApiClientError('offline', { status: 0 });

    expect(toServiceError(failure, CODE_MESSAGES)).toMatchObject({
      message: 'The server could not be reached. Check your connection and try again.',
      code: undefined,
    });
  });
});

describe('getServiceErrorCode', () => {
  it('returns the listed code of a caught error, typed', () => {
    const failure = new ApiClientError('failed', { status: 409, body: { code: 'order_locked' } });
    const caught: unknown = toServiceError(failure, CODE_MESSAGES);

    const code = getServiceErrorCode(caught, CODE_MESSAGES);

    expect(code).toBe('order_locked');
    expectTypeOf(code).toEqualTypeOf<'order_locked' | 'order_closed' | undefined>();
  });

  it.each([
    ['a service error with no code', new ServiceError('failed', { cause: undefined })],
    ['a code the caller does not list', new ServiceError('failed', { cause: 1, code: 'other' })],
    [
      'an error that no service mapped',
      new ApiClientError('failed', { status: 409, body: { code: 'order_locked' } }),
    ],
    ['a plain object', { code: 'order_locked' }],
    ['a string', 'order_locked'],
    ['null', null],
    ['undefined', undefined],
  ])('returns undefined for %s', (_name, caught) => {
    expect(getServiceErrorCode(caught, CODE_MESSAGES)).toBeUndefined();
  });
});
