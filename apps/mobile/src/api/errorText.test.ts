import { DRIVER_NOT_APPROVED, RATE_LIMITED, VALIDATION } from '@depanini/shared';

import { i18n } from '@/i18n';

import { ApiError } from './client';
import { apiErrorText } from './errorText';

describe('apiErrorText', () => {
  beforeEach(async () => {
    await i18n.changeLanguage('fr');
  });

  afterEach(async () => {
    await i18n.changeLanguage('en');
  });

  it.each([
    [429, RATE_LIMITED, 'Trop de requêtes. Patientez un instant puis réessayez.'],
    [403, DRIVER_NOT_APPROVED, 'Vos documents doivent être validés avant de pouvoir travailler.'],
  ])('says a %i %s in the active language', (status, code, text) => {
    expect(apiErrorText(new ApiError('failed', status, [], code), 'fallback')).toBe(text);
  });

  it('says the validation code of a failing field', () => {
    const issue = { path: ['note'], message: 'Note is too long', code: VALIDATION.noteTooLong };
    expect(apiErrorText(new ApiError('failed', 400, [issue]), 'fallback')).toBe(
      'La note est trop longue',
    );
  });

  it('keeps the fallback for any other error, never the English of the API', () => {
    const issue = { path: ['fare'], message: 'Fare must be between 1 and 2 TND' };
    expect(apiErrorText(new ApiError('failed', 400, [issue]), 'fallback')).toBe('fallback');
    expect(apiErrorText(new ApiError('failed', 500, [], 'constructor'), 'fallback')).toBe(
      'fallback',
    );
    expect(apiErrorText(new TypeError('Network request failed'), 'fallback')).toBe('fallback');
  });
});
