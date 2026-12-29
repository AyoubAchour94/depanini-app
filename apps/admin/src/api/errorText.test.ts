import { afterEach, describe, expect, it } from 'vitest';

import { i18n } from '../i18n';
import { ApiError, ApiTimeoutError } from './client';
import { apiErrorText } from './errorText';

describe('apiErrorText', () => {
  afterEach(async () => {
    await i18n.changeLanguage('en');
  });

  it.each([
    [new ApiError(429, 'Too many requests'), 'Trop de requêtes'],
    [new ApiError(409, 'This report is already resolved'), 'Cet élément a changé'],
    [new ApiError(503, 'The service is busy'), 'Le serveur a rencontré un problème'],
    [new TypeError('Failed to fetch'), 'Impossible de joindre le serveur'],
    [new ApiTimeoutError(15_000), 'Impossible de joindre le serveur'],
    [new Error('The API sent an unexpected response.'), 'La requête a échoué'],
  ])('says "%s" in the active language', async (error, start) => {
    await i18n.changeLanguage('fr');
    expect(apiErrorText(i18n.t, error)).toContain(start);
  });
});
