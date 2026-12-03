// @akili-spec institutional-performance/institutional-indicators
import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';

/**
 * Domain errors of the KPI write path. `GlobalExceptions` copies
 * `response.message` into the envelope's `errors`, so every helper builds
 * `{ message: { description, field?, ... } }` (as the strategy-framework
 * helpers do).
 */

export interface KpiFieldError {
  field: string;
  rule: string;
  message: string;
}

/** `400` carrying EVERY field error of the request (design 5.1 step 3). */
export const invalidFields = (errors: readonly KpiFieldError[]) =>
  new BadRequestException({
    message: {
      description: `${errors.length} field(s) are not valid`,
      field: errors[0]?.field,
      errors,
    },
  });

export const conflict = (
  description: string,
  extra: Record<string, unknown> = {},
) => new ConflictException({ message: { description, ...extra } });

/** `409` of the reporting-year lock (R-KRY-004): a write into a year before the reporting year. */
export const yearReadOnly = (year: number, reportingYear: number) =>
  conflict(
    `${year} is read-only: years before the reporting year (${reportingYear}) cannot be changed.`,
    { rule: 'year_read_only', year, reportingYear },
  );

export const notFound = (description: string, field?: string) =>
  new NotFoundException({
    message: field !== undefined ? { description, field } : { description },
  });
