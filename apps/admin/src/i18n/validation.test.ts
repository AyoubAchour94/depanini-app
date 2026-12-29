import { VALIDATION, VALIDATION_MESSAGES_EN } from '@depanini/shared';
import { afterEach, describe, expect, it } from 'vitest';

import { i18n, validationText } from '.';
import { LANGUAGE_CODES } from './languages';

describe('shared validation messages', () => {
  afterEach(async () => {
    await i18n.changeLanguage('en');
  });

  it.each(LANGUAGE_CODES)('has a text for every shared key in %s', (language) => {
    for (const key of Object.values(VALIDATION)) {
      const path = key.slice('validation.'.length);
      const text = i18n.getResource(language, 'validation', path) as unknown;
      expect(text, `${language}: ${key}`).toEqual(expect.any(String));
      expect(text, `${language}: ${key}`).not.toBe('');
    }
  });

  it('says the English sentence of the shared map in English', () => {
    for (const key of Object.values(VALIDATION)) {
      const english = VALIDATION_MESSAGES_EN[key].replace('{max}', '5');
      expect(validationText(i18n.t, key)).toBe(english);
    }
  });

  it('says a key in the active language, and keeps any other message', async () => {
    await i18n.changeLanguage('fr');
    expect(validationText(i18n.t, VALIDATION.reasonRequired)).toBe('Indiquez un motif');
    expect(validationText(i18n.t, 'Invalid input')).toBe('Invalid input');
  });
});
