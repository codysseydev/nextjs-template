import { getApiErrorBody } from './apiClientError';
import { getErrorStatus } from './errorStatus';
import { ServiceError, toServiceError } from './serviceError';

export type ApiFormError<Field extends string> = {
  message: string;
  fieldErrors: readonly { field: Field; message: string }[];
};

const FIELD_ERRORS_MESSAGE = 'Please check the highlighted fields and try again.';

// What a form shows for a failed submit (DATA-037). `fields` maps each API field name to its form field name.
export function parseApiFormError<Field extends string>(
  error: unknown,
  fields: Readonly<Record<string, Field>>,
): ApiFormError<Field> {
  // A service already mapped its error. Mapping it again would lose the message of its code.
  const serviceError = error instanceof ServiceError ? error : toServiceError(error);
  const fieldErrors = readFieldErrors(error, fields);
  const hasOnlyFieldErrors = serviceError.code === undefined && fieldErrors.length > 0;
  return {
    message: hasOnlyFieldErrors ? FIELD_ERRORS_MESSAGE : serviceError.message,
    fieldErrors,
  };
}

function readFieldErrors<Field extends string>(
  error: unknown,
  fields: Readonly<Record<string, Field>>,
): ApiFormError<Field>['fieldErrors'] {
  // Only a 409 or a 422 answers for what the user typed (DATA-036).
  const status = getErrorStatus(error);
  if (status !== 409 && status !== 422) {
    return [];
  }
  const { errors } = getApiErrorBody(error);
  return Object.entries(fields).flatMap(([apiName, field]) => {
    const message = errors?.[apiName]?.[0];
    return message === undefined ? [] : [{ field, message }];
  });
}
