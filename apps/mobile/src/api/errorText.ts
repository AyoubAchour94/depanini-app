import { DRIVER_NOT_APPROVED, isValidationKey, RATE_LIMITED } from '@depanini/shared';

import { translate, validationText } from '@/i18n';

import { ApiError } from './client';

/** The API's fixed error codes, to the key of their message. */
const CODE_KEYS = new Map([
  [RATE_LIMITED, 'common:errors.rateLimited'],
  [DRIVER_NOT_APPROVED, 'common:errors.driverNotApproved'],
]);

/**
 * What to say about a failed call, in the active language: the message of the
 * API's error code (or of a failing field's code) when it has one, else
 * `fallback`. The API's own texts are English and are never shown.
 */
export function apiErrorText(error: unknown, fallback: string): string {
  if (!(error instanceof ApiError)) return fallback;
  const key = error.code && CODE_KEYS.get(error.code);
  if (key) return translate(key);
  const field = error.issues.find((issue) => issue.code && isValidationKey(issue.code));
  return field?.code ? validationText(translate, field.code) : fallback;
}
