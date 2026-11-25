// @akili-spec changes/pi-activity-digest/pi-digest-aggregation

export type PiDigestFrequency = 'weekly' | 'biweekly';

export interface PiDigestPeriodBounds {
  start: Date;
  end: Date;
}

const MS_PER_DAY = 24 * 60 * 60 * 1000;

/**
 * Half-open period `[start, end)` ending at `now`.
 * Weekly is 7 days; biweekly is 14. `now` is the caller's instant.
 */
export function defaultPeriod(
  frequency: PiDigestFrequency,
  now: Date,
): PiDigestPeriodBounds {
  const days = frequency === 'weekly' ? 7 : 14;
  return {
    start: new Date(now.getTime() - days * MS_PER_DAY),
    end: now,
  };
}

/**
 * Rejects only: one bound given, an invalid date, or `start >= end`.
 * Both absent is the default-period case and is accepted.
 */
export function validatePeriod(start?: string, end?: string): void {
  const hasStart = start != null && start !== '';
  const hasEnd = end != null && end !== '';
  if (hasStart !== hasEnd) {
    throw new Error('Period requires both start and end, or neither');
  }
  if (!hasStart || !hasEnd) return;

  const startDate = new Date(start);
  const endDate = new Date(end);
  if (Number.isNaN(startDate.getTime()) || Number.isNaN(endDate.getTime())) {
    throw new Error('Invalid period date');
  }
  if (startDate.getTime() >= endDate.getTime()) {
    throw new Error('Period start must be before end');
  }
}
