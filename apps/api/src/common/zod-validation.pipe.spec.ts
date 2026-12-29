import { BadRequestException } from '@nestjs/common';
import { customerProfileInputSchema, VALIDATION } from '@depanini/shared';
import { describe, expect, it } from 'vitest';

import { ZodValidationPipe } from './zod-validation.pipe.js';

describe('ZodValidationPipe', () => {
  const pipe = new ZodValidationPipe(customerProfileInputSchema);

  it('answers in English and adds the message key as code', () => {
    let error: unknown;
    try {
      pipe.transform({ fullName: '', phone: '12' });
    } catch (caught) {
      error = caught;
    }
    expect(error).toBeInstanceOf(BadRequestException);
    expect((error as BadRequestException).getResponse()).toEqual({
      statusCode: 400,
      message: 'Validation failed',
      issues: [
        { path: ['fullName'], message: 'Enter your name', code: VALIDATION.nameRequired },
        {
          path: ['phone'],
          message: 'Enter a Tunisian number: +216 followed by 8 digits',
          code: VALIDATION.phoneInvalid,
        },
      ],
    });
  });

  it('keeps a message that is not a shared key, without a code', () => {
    let error: unknown;
    try {
      pipe.transform({ fullName: 5, phone: '+21622333444' });
    } catch (caught) {
      error = caught;
    }
    const { issues } = (error as BadRequestException).getResponse() as {
      issues: { code?: string }[];
    };
    expect(issues).toHaveLength(1);
    expect(issues[0]).not.toHaveProperty('code');
  });
});
