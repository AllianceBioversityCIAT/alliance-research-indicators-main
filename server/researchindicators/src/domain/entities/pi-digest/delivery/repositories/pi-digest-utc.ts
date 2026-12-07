// @akili-spec changes/pi-activity-digest/pi-digest-schedule

/**
 * Explicit DATETIME columns of the digest tables hold UTC (DD-4). They are
 * written as raw UTC strings and read back as raw UTC strings, never as a
 * `Date` that the driver would shift through the process time zone.
 */

/** `YYYY-MM-DD HH:mm:ss.SSS` in UTC. The process `TZ` cannot move it. */
export function toUtcSql(date: Date): string {
  return date.toISOString().replace('T', ' ').replace('Z', '');
}

/** The inverse of {@link toUtcSql}: a UTC string read from a DATETIME(3). */
export function fromUtcSql(value: string): Date {
  return new Date(`${value.slice(0, 23).replace(' ', 'T')}Z`);
}

/** Reads a DATETIME(3) column as a UTC string, whatever the session zone. */
export const utcColumnSql = (expr: string): string =>
  `DATE_FORMAT(${expr}, '%Y-%m-%d %H:%i:%s.%f')`;
