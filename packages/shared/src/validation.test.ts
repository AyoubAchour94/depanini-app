import { describe, expect, it } from 'vitest';

import { customerProfileInputSchema } from './account';
import {
  englishValidationMessage,
  isValidationKey,
  VALIDATION,
  VALIDATION_MESSAGES_EN,
  validationParams,
} from './validation';

describe('validation messages', () => {
  it('has an English text for every key', () => {
    for (const key of Object.values(VALIDATION)) {
      expect(VALIDATION_MESSAGES_EN[key]).toMatch(/\w/);
      expect(key).toMatch(/^validation\.\w+\.\w+$/);
    }
  });

  it('puts the key, not a sentence, in the issues of a schema', () => {
    const result = customerProfileInputSchema.safeParse({ fullName: '', phone: '12' });
    expect(result.error?.issues.map((issue) => issue.message).sort()).toEqual(
      [VALIDATION.nameRequired, VALIDATION.phoneInvalid].sort(),
    );
  });

  it('turns a key into its English sentence', () => {
    expect(englishValidationMessage(VALIDATION.nameRequired)).toBe('Enter your name');
    expect(englishValidationMessage('Invalid input')).toBe('Invalid input');
  });

  it('fills the placeholders of a message', () => {
    expect(validationParams(VALIDATION.tagsMax)).toEqual({ max: 5 });
    expect(englishValidationMessage(VALIDATION.tagsMax)).toBe('Pick at most 5 tags');
  });

  it('knows its keys', () => {
    expect(isValidationKey(VALIDATION.noteTooLong)).toBe(true);
    expect(isValidationKey('constructor')).toBe(false);
  });
});
