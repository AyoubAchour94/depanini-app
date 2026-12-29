import { BadRequestException, type PipeTransform } from '@nestjs/common';
import { englishValidationMessage, isValidationKey } from '@depanini/shared';
import type { z } from 'zod';

/**
 * The `issues` of a 400: each names its field by `path` and says what is wrong in English
 * (`message`). An issue from a shared schema also has its stable message key as `code`,
 * which clients translate.
 */
export function validationIssues(issues: readonly z.core.$ZodIssue[]) {
  return issues.map(({ path, message }) => ({
    path,
    message: englishValidationMessage(message),
    ...(isValidationKey(message) ? { code: message } : {}),
  }));
}

/**
 * Validates a request body (or other argument) against a zod schema from
 * `@depanini/shared` and hands the handler the parsed, normalized value:
 * `@Body(new ZodValidationPipe(schema))`.
 *
 * Invalid input is a 400 whose `issues` name each failing field by `path`.
 */
export class ZodValidationPipe<T extends z.ZodType> implements PipeTransform<unknown, z.output<T>> {
  constructor(private readonly schema: T) {}

  transform(value: unknown): z.output<T> {
    const result = this.schema.safeParse(value);
    if (!result.success) {
      throw new BadRequestException({
        statusCode: 400,
        message: 'Validation failed',
        issues: validationIssues(result.error.issues),
      });
    }
    return result.data;
  }
}
