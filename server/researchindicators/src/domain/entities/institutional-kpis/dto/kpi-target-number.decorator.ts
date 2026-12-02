// @akili-spec institutional-performance/institutional-indicators
import { registerDecorator, ValidationOptions } from 'class-validator';

/** `decimal(18,4)` holds 14 integer digits: |x| < 1e14. */
export const KPI_TARGET_LIMIT = 1e14;

/** At most the storage scale: 4 decimals, so the stored text equals what the audit log records. */
const FOUR_DECIMALS = /^-?\d+(\.\d{1,4})?$/;

export const isKpiTargetNumber = (value: unknown): boolean =>
  typeof value === 'number' &&
  Number.isFinite(value) &&
  Math.abs(value) < KPI_TARGET_LIMIT &&
  FOUR_DECIMALS.test(String(value));

/**
 * A target (or unit target) must be a finite JSON number that fits
 * `decimal(18,4)` with at most 4 decimals (whatever the unit's metadata says); a boolean, a string, `NaN` or `Infinity` is a `400` at the
 * edge and never reaches the rules service (T-06 review). The unit's own
 * metadata (min, max, decimals, Yes/No) is checked later by the rules.
 */
export function IsKpiTargetNumber(options?: ValidationOptions) {
  return (target: object, propertyName: string) =>
    registerDecorator({
      name: 'isKpiTargetNumber',
      target: target.constructor,
      propertyName,
      options: {
        message: `${propertyName} must be a finite number below 100000000000000 in absolute value with at most 4 decimals`,
        ...options,
      },
      validator: { validate: isKpiTargetNumber },
    });
}
