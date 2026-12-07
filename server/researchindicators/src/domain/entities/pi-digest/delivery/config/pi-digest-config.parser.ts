// @akili-spec changes/pi-activity-digest/pi-digest-schedule

import { PiDigestFrequency } from '../../period/pi-digest-period';

export type PiDigestSendDay =
  | 'MONDAY'
  | 'TUESDAY'
  | 'WEDNESDAY'
  | 'THURSDAY'
  | 'FRIDAY';

export type PiDigestConfigKey =
  | 'ENABLED'
  | 'FREQUENCY'
  | 'SEND_DAY'
  | 'SEND_TIME';

/** One raw `app_config` read, as `EnvAppConfigUtil.PI_DIGEST_*()` returns it. */
export interface PiDigestRawRead {
  value: string | null;
  found: boolean;
}

export interface PiDigestRawConfig {
  enabled: PiDigestRawRead;
  frequency: PiDigestRawRead;
  sendDay: PiDigestRawRead;
  sendTime: PiDigestRawRead;
  testToEmail: PiDigestRawRead;
  /** `EnvAppConfigUtil.DATE_FORMAT_TIMEZONE()`. */
  timezone: string | null;
}

export interface PiDigestConfig {
  frequency: PiDigestFrequency;
  sendDay: PiDigestSendDay;
  /** `HH:mm`, quarter hours only. */
  sendTime: string;
  /** Validated IANA zone, or `UTC` when the read zone was missing/invalid. */
  timezone: string;
  /** True when the zone was missing or invalid and `UTC` was used. */
  timezoneFallback: boolean;
  testAddresses: string[];
}

export interface PiDigestConfigError {
  key: PiDigestConfigKey;
  /** The rejected value as read (trimmed), or `null` when the row is missing. */
  value: string | null;
}

export type PiDigestConfigResult =
  | { ok: true; config: PiDigestConfig }
  /** `enabled` is `false`: not running, and nothing to log. */
  | { ok: false; disabled: true; errors: [] }
  | { ok: false; disabled: false; errors: PiDigestConfigError[] };

export const PI_DIGEST_FALLBACK_TIMEZONE = 'UTC';

const SEND_DAYS: readonly PiDigestSendDay[] = [
  'MONDAY',
  'TUESDAY',
  'WEDNESDAY',
  'THURSDAY',
  'FRIDAY',
];

const SEND_TIME_PATTERN = /^([01]\d|2[0-3]):(00|15|30|45)$/;

/** Trim, then lower-case: the one normalization rule of R-PDS-001. */
function normalize(read: PiDigestRawRead): string | null {
  if (!read.found || read.value == null) return null;
  return read.value.trim();
}

function isValidTimezone(zone: string | null): zone is string {
  if (zone == null || zone.trim() === '') return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: zone });
    return true;
  } catch {
    return false;
  }
}

/**
 * Turns the raw reads into a validated config. Pure: no logging, no I/O; the
 * scheduler's reader owns the log lines (R-PDS-001, design §5.1).
 *
 * - `enabled` is `true` / `false` only (trim + case-insensitive). `false`
 *   reports `disabled` with no errors; missing or invalid is an error naming
 *   the key and the value, and nothing else is validated.
 * - When `enabled` is `true`, every other key is validated and each failure
 *   reported. There is never a guessed value.
 * - The timezone falls back to `UTC` (flagged) when missing or invalid.
 */
export function parsePiDigestConfig(
  raw: PiDigestRawConfig,
): PiDigestConfigResult {
  const enabled = normalize(raw.enabled);
  const enabledLower = enabled?.toLowerCase() ?? null;

  if (enabledLower === 'false') {
    return { ok: false, disabled: true, errors: [] };
  }
  if (enabledLower !== 'true') {
    return {
      ok: false,
      disabled: false,
      errors: [{ key: 'ENABLED', value: enabled }],
    };
  }

  const errors: PiDigestConfigError[] = [];

  const frequencyRaw = normalize(raw.frequency);
  const frequencyLower = frequencyRaw?.toLowerCase() ?? null;
  const frequency: PiDigestFrequency | null =
    frequencyLower === 'weekly' || frequencyLower === 'biweekly'
      ? frequencyLower
      : null;
  if (!frequency) errors.push({ key: 'FREQUENCY', value: frequencyRaw });

  const dayRaw = normalize(raw.sendDay);
  const dayUpper = dayRaw?.toUpperCase() ?? null;
  const sendDay = SEND_DAYS.find((d) => d === dayUpper) ?? null;
  if (!sendDay) errors.push({ key: 'SEND_DAY', value: dayRaw });

  const timeRaw = normalize(raw.sendTime);
  const sendTime =
    timeRaw != null && SEND_TIME_PATTERN.test(timeRaw) ? timeRaw : null;
  if (!sendTime) errors.push({ key: 'SEND_TIME', value: timeRaw });

  if (errors.length > 0) return { ok: false, disabled: false, errors };

  const zoneCandidate = raw.timezone?.trim() ?? null;
  const zoneValid = isValidTimezone(zoneCandidate);

  return {
    ok: true,
    config: {
      frequency,
      sendDay,
      sendTime,
      timezone: zoneValid ? zoneCandidate : PI_DIGEST_FALLBACK_TIMEZONE,
      timezoneFallback: !zoneValid,
      testAddresses: splitTestAddresses(normalize(raw.testToEmail)),
    },
  };
}

export type PiDigestManualConfigResult =
  | { ok: true; frequency: PiDigestFrequency; testAddresses: string[] }
  | { ok: false; error: PiDigestConfigError };

/**
 * The config the manual send (R-PDS-012) needs: `FREQUENCY` and the test
 * addresses. Same normalization as `parsePiDigestConfig`, but `ENABLED`,
 * `SEND_DAY` and `SEND_TIME` are never read (DD-17). Pure.
 */
export function parsePiDigestManualConfig(
  raw: Pick<PiDigestRawConfig, 'frequency' | 'testToEmail'>,
): PiDigestManualConfigResult {
  const frequencyRaw = normalize(raw.frequency);
  const frequencyLower = frequencyRaw?.toLowerCase() ?? null;
  if (frequencyLower !== 'weekly' && frequencyLower !== 'biweekly') {
    return { ok: false, error: { key: 'FREQUENCY', value: frequencyRaw } };
  }
  return {
    ok: true,
    frequency: frequencyLower,
    testAddresses: splitTestAddresses(normalize(raw.testToEmail)),
  };
}

/** Comma-separated, each part trimmed, blanks dropped. No format validation. */
export function splitTestAddresses(value: string | null): string[] {
  if (value == null) return [];
  return value
    .split(',')
    .map((part) => part.trim())
    .filter((part) => part !== '');
}
