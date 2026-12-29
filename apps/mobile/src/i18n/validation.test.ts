import { VALIDATION, VALIDATION_MESSAGES_EN } from '@depanini/shared';

import { LANGUAGE_CODES } from './languages';
import { resources } from './locales';

import { i18n, translate, validationText } from '.';

describe('shared validation messages', () => {
  afterEach(async () => {
    await i18n.changeLanguage('en');
  });

  it.each(LANGUAGE_CODES)('has a text for every shared key in %s', (language) => {
    for (const key of Object.values(VALIDATION)) {
      const path = key.slice('validation.'.length);
      const text = i18n.getResource(language, 'validation', path) as unknown;
      expect(text).toEqual(expect.any(String));
      expect(text).not.toBe('');
    }
  });

  it('has no text for a key the shared schemas do not use', () => {
    const used = Object.values(VALIDATION).map((key) => key.slice('validation.'.length));
    for (const language of LANGUAGE_CODES) {
      const paths = Object.entries(resources[language].validation).flatMap(([group, texts]) =>
        Object.keys(texts).map((name) => `${group}.${name}`),
      );
      expect(paths.sort()).toEqual(used.sort());
    }
  });

  it('says the English sentence of the shared map in English', () => {
    for (const key of Object.values(VALIDATION)) {
      const english = VALIDATION_MESSAGES_EN[key].replace('{max}', '5');
      expect(validationText(translate, key)).toBe(english);
    }
  });

  it('says a key in the active language, with its values', async () => {
    await i18n.changeLanguage('fr');
    expect(validationText(translate, VALIDATION.nameRequired)).toBe('Indiquez votre nom');
    expect(validationText(translate, VALIDATION.tagsMax)).toBe('Choisissez 5 étiquettes au plus');
    await i18n.changeLanguage('ar');
    expect(validationText(translate, VALIDATION.nameRequired)).toBe('أدخل اسمك');
  });

  it('keeps a message that is not a shared key', () => {
    expect(validationText(translate, 'Invalid input')).toBe('Invalid input');
    expect(validationText(translate, undefined)).toBeUndefined();
  });
});
