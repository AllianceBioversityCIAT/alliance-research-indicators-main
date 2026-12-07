// @akili-spec changes/pi-activity-digest/pi-digest-schedule

import { formatInTimeZone, fromZonedTime } from 'date-fns-tz';
import { PiDigestFrequency } from '../../period/pi-digest-period';
import type { PiDigestSendDay } from '../config/pi-digest-config.parser';

/** The part of the parsed config the slot arithmetic needs. */
export interface PiDigestSlotConfig {
  sendDay: PiDigestSendDay;
  /** `HH:mm`, quarter hours. */
  sendTime: string;
  /** IANA zone every date and time is evaluated in. */
  timezone: string;
}

/**
 * A tick that fires this much early still counts as on time (design §5.2
 * step 2, F-1): the schedule ticks every 15 minutes, and a timer can wake a few
 * milliseconds before the wall-clock boundary.
 */
export const TICK_TOLERANCE_MS = 1000;

const ISO_WEEKDAY: Record<PiDigestSendDay, number> = {
  MONDAY: 1,
  TUESDAY: 2,
  WEDNESDAY: 3,
  THURSDAY: 4,
  FRIDAY: 5,
};

/** Calendar days before the slot that a run still blocks it (R-PDS-002). */
const CYCLE_GUARD_DAYS: Record<PiDigestFrequency, number> = {
  weekly: 6,
  biweekly: 13,
};

/** `yyyy-MM-dd` of an instant in the zone. Never reads the host `TZ`. */
function localDate(instant: Date, timezone: string): string {
  return formatInTimeZone(instant, timezone, 'yyyy-MM-dd');
}

/** ISO weekday (1 = Monday … 7 = Sunday) of an instant in the zone. */
function localIsoWeekday(instant: Date, timezone: string): number {
  return Number(formatInTimeZone(instant, timezone, 'i'));
}

/** Shifts a `yyyy-MM-dd` by whole calendar days; pure UTC date arithmetic. */
function shiftDate(date: string, days: number): string {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

function slotOn(date: string, time: string, timezone: string): Date {
  return fromZonedTime(`${date}T${time}:00`, timezone);
}

/**
 * The slot instant due at `now`, or `null`.
 *
 * Due iff the zone-local weekday is the send day and `now + 1 s` has reached
 * the send time; the weekday and the date come from that same adjusted
 * instant (F-1). Quarter-hour send times and a 15-minute tick make the late
 * window (the same calendar date) hold by construction (S-1).
 */
export function resolveDueSlot(
  now: Date,
  config: PiDigestSlotConfig,
): Date | null {
  const adjusted = new Date(now.getTime() + TICK_TOLERANCE_MS);
  const { timezone, sendDay, sendTime } = config;

  if (localIsoWeekday(adjusted, timezone) !== ISO_WEEKDAY[sendDay]) {
    return null;
  }

  const slot = slotOn(localDate(adjusted, timezone), sendTime, timezone);
  return adjusted.getTime() >= slot.getTime() ? slot : null;
}

/**
 * Start of the cycle guard window for `slot`: the same local time, 6 (weekly)
 * or 13 (biweekly) calendar dates earlier, as a UTC instant. Calendar days,
 * never a fixed number of hours, so a DST week keeps the local time (F-5).
 */
export function cycleWindowStart(
  slot: Date,
  frequency: PiDigestFrequency,
  timezone: string,
): Date {
  const date = shiftDate(
    localDate(slot, timezone),
    -CYCLE_GUARD_DAYS[frequency],
  );
  const time = formatInTimeZone(slot, timezone, 'HH:mm:ss');
  return fromZonedTime(`${date}T${time}`, timezone);
}

/**
 * The most recent slot at or before `now` for the config, looking back at most
 * a week. Used by the startup warning (design §5.3 step 2).
 */
export function latestPastSlot(
  now: Date,
  config: PiDigestSlotConfig,
): Date | null {
  const { timezone, sendDay, sendTime } = config;
  const today = localDate(now, timezone);

  for (let back = 0; back <= 7; back++) {
    const date = shiftDate(today, -back);
    const noon = fromZonedTime(`${date}T12:00:00`, timezone);
    if (localIsoWeekday(noon, timezone) !== ISO_WEEKDAY[sendDay]) continue;
    const slot = slotOn(date, sendTime, timezone);
    if (slot.getTime() <= now.getTime()) return slot;
  }
  return null;
}

/**
 * True when `slot` is no longer on the same calendar date as `now` in the
 * zone: its late window has closed (R-PDS-002).
 */
export function isOutsideLateWindow(
  slot: Date,
  now: Date,
  timezone: string,
): boolean {
  return localDate(slot, timezone) !== localDate(now, timezone);
}

/**
 * Pure predicate behind the startup "skipped slot" warning: the slot would have
 * run had the server been up. `runsSince` is whether any run of the environment
 * started at or after `cycleWindowStart(slot, ...)` (that includes a run for the
 * slot itself and a biweekly off-week run), and `enabledSince` is the enabled
 * row's `updated_at`. Strict `<`: a slot at the instant of enabling is not missed.
 */
export function wouldHaveRun(
  slot: Date,
  enabledSince: Date,
  runsSince: boolean,
): boolean {
  return !runsSince && enabledSince.getTime() < slot.getTime();
}
