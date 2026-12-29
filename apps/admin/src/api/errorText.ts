import type { TFunction } from 'i18next';

import { ApiError } from './client';

/**
 * What to tell the admin about a failed call, in the active language. The API's own
 * texts are English, so the screen goes by the status instead.
 */
export function apiErrorText(t: TFunction, error: Error): string {
  // `fetch` throws a TypeError when the API can't be reached (so does a timeout).
  if (error instanceof TypeError) return t('common:errors.network');
  if (!(error instanceof ApiError)) return t('common:errors.failed');
  const { status } = error;
  if (status === 400) return t('common:errors.invalid');
  if (status === 403) return t('common:errors.forbidden');
  if (status === 404) return t('common:errors.notFound');
  if (status === 409) return t('common:errors.conflict');
  if (status === 429) return t('common:errors.tooManyRequests');
  if (status >= 500) return t('common:errors.server');
  return t('common:errors.failed');
}
