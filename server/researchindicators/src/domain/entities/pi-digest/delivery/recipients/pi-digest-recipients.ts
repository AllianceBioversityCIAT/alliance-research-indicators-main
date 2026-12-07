// @akili-spec changes/pi-activity-digest/pi-digest-schedule

import { PiDigestEnvironmentEnum } from '../enum/pi-digest-delivery.enum';

export interface PiDigestAddressees {
  to: string[];
  cc: string[];
}

export interface PiDigestRecipients {
  /** The Prod recipients, always computed and stored in the log row. */
  intended: PiDigestAddressees;
  /** Where the email really goes: `intended` in Prod or with no test address, the test addresses otherwise. */
  actual: PiDigestAddressees;
}

const normalizeAddress = (address: string): string =>
  address.trim().toLowerCase();

/**
 * To = the PI. CC = the delegates, de-duplicated ignoring case and surrounding
 * spaces, blanks dropped, and the PI's own address removed (R-PDS-006).
 * Outside Prod, when test addresses are configured, the real recipients are
 * replaced by them and CC is emptied; with none configured the email goes to
 * `intended` (the non-Prod mail environment has a mediator). `intended` is
 * always kept for the log (R-PDS-008).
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
  const redirect = !isProd && testAddresses.length > 0;
  const actual: PiDigestAddressees = redirect
    ? { to: [...testAddresses], cc: [] }
    : { to: [...intended.to], cc: [...intended.cc] };

  return { intended, actual };
}
