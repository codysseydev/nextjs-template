// @vitest-environment node
import { describe, expect, expectTypeOf, it } from 'vite-plus/test';

import { ApiClientError } from '@/lib/apiClientError';
import type { ApiErrorBody } from '@/lib/apiClientError';
import { parseApiFormError } from '@/lib/parseApiFormError';
import type { ApiFormError } from '@/lib/parseApiFormError';
import { RATE_LIMIT_MESSAGE, toServiceError } from '@/lib/serviceError';

const CHECK_FIELDS = 'Please check the highlighted fields and try again.';
const GENERIC = 'Something went wrong. Please try again.';
const FIELDS = { starts_at: 'startsAt', quantity: 'quantity' } as const;
const CODE_MESSAGES = { order_locked: 'This order is locked.' };

function failureWith(status: number, body: ApiErrorBody = {}) {
  return new ApiClientError('failed', { status, body });
}

describe('parseApiFormError', () => {
  it('gives the first message of each listed field under its form name, in the order of the map', () => {
    const failure = failureWith(422, {
      message: 'The given data was invalid.',
      errors: {
        quantity: ['Choose at least one.', 'Use a whole number.'],
        starts_at: ['The start is in the past.'],
      },
    });

    expect(parseApiFormError(toServiceError(failure), FIELDS)).toEqual({
      message: CHECK_FIELDS,
      fieldErrors: [
        { field: 'startsAt', message: 'The start is in the past.' },
        { field: 'quantity', message: 'Choose at least one.' },
      ],
    });
  });

  it.each([
    ['an empty list', { starts_at: [] }],
    ['only unlisted fields', { 'items.0.name': ['The name is required.'] }],
  ])('gives the service message when the errors hold %s', (_name, errors) => {
    expect(parseApiFormError(failureWith(422, { errors }), FIELDS)).toEqual({
      message: GENERIC,
      fieldErrors: [],
    });
  });

  it('keeps the message of a known code on a 409', () => {
    const failure = toServiceError(failureWith(409, { code: 'order_locked' }), CODE_MESSAGES);

    expect(parseApiFormError(failure, FIELDS)).toEqual({
      message: 'This order is locked.',
      fieldErrors: [],
    });
  });

  it('keeps the message of a known code next to field errors', () => {
    const body = { code: 'order_locked', errors: { quantity: ['Too many.'] } };

    expect(
      parseApiFormError(toServiceError(failureWith(409, body), CODE_MESSAGES), FIELDS),
    ).toEqual({
      message: 'This order is locked.',
      fieldErrors: [{ field: 'quantity', message: 'Too many.' }],
    });
  });

  it('gives the generic message for an unknown code on a 409', () => {
    const failure = toServiceError(failureWith(409, { code: 'order_archived' }), CODE_MESSAGES);

    expect(parseApiFormError(failure, FIELDS)).toEqual({ message: GENERIC, fieldErrors: [] });
  });

  it('gives the field errors of a 409', () => {
    const failure = failureWith(409, { errors: { starts_at: ['That start is taken.'] } });

    expect(parseApiFormError(failure, FIELDS)).toEqual({
      message: CHECK_FIELDS,
      fieldErrors: [{ field: 'startsAt', message: 'That start is taken.' }],
    });
  });

  it.each([
    [429, RATE_LIMIT_MESSAGE],
    [401, GENERIC],
    [500, 'The server had a problem. Please try again in a moment.'],
    [0, 'The server could not be reached. Check your connection and try again.'],
  ])('ignores field errors and never shows the body message on a %i', (status, message) => {
    const failure = failureWith(status, {
      message: 'SQLSTATE[23000]',
      errors: { starts_at: ['The start is in the past.'] },
    });

    expect(parseApiFormError(failure, FIELDS)).toEqual({ message, fieldErrors: [] });
  });

  it('gives the connection message for a failure that is not an API error', () => {
    expect(parseApiFormError(new TypeError('Failed to fetch'), FIELDS)).toEqual({
      message: 'The server could not be reached. Check your connection and try again.',
      fieldErrors: [],
    });
  });

  it('types each field as one of the form names in the map', () => {
    const result = parseApiFormError(failureWith(422), {
      starts_at: 'startsAt',
      ends_at: 'endsAt',
    });

    expectTypeOf(result).toEqualTypeOf<ApiFormError<'startsAt' | 'endsAt'>>();
  });
});
