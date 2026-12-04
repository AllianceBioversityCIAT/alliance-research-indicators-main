// @akili-spec changes/pi-activity-digest/pi-digest-schedule

import { PiDigestEnvironmentEnum } from '../enum/pi-digest-delivery.enum';

export interface PiDigestAddressees {
  to: string[];
  cc: string[];
}

export interface PiDigestRecipients {
  /** The Prod recipients, always computed and stored in the log row. */
  intended: PiDigestAddressees;
  /** Where the email really goes: `intended` in Prod, the test addresses outside it. */
  actual: PiDigestAddressees;
}

const normalizeAddress = (address: string): string =>
  address.trim().toLowerCase();

/**
 * To = the PI. CC = the delegates, de-duplicated ignoring case and surrounding
 * spaces, blanks dropped, and the PI's own address removed (R-PDS-006).
 * Outside Prod the real recipients are replaced by the test addresses and CC is
 * emptied, while `intended` is kept for the log (R-PDS-008). Only `PROD` ever
 * reaches real people: any other value is redirected.
 */
export function buildRecipients(
  piEmail: string | null | undefined,
  delegateEmails: ReadonlyArray<string | null | undefined>,
  environment: PiDigestEnvironmentEnum,
  testAddresses: readonly string[],
): PiDigestRecipients {
  const piAddress = piEmail?.trim() ?? '';
  const piKey = normalizeAddress(piAddress);

  const seen = new Set<string>();
  const cc: string[] = [];
  for (const candidate of delegateEmails) {
    const address = candidate?.trim() ?? '';
    const key = normalizeAddress(address);
    if (key === '' || key === piKey || seen.has(key)) continue;
    seen.add(key);
    cc.push(address);
  }

  const intended: PiDigestAddressees = {
    to: piAddress === '' ? [] : [piAddress],
    cc,
  };

  const isProd = environment === PiDigestEnvironmentEnum.PROD;
  const actual: PiDigestAddressees = isProd
    ? { to: [...intended.to], cc: [...intended.cc] }
    : { to: [...testAddresses], cc: [] };

  return { intended, actual };
}
