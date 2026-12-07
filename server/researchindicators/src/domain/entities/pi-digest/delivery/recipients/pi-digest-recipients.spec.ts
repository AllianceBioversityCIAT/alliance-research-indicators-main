// @akili-spec changes/pi-activity-digest/pi-digest-schedule

import { PiDigestEnvironmentEnum } from '../enum/pi-digest-delivery.enum';
import { buildRecipients } from './pi-digest-recipients';

const PROD = PiDigestEnvironmentEnum.PROD;
const TEST = PiDigestEnvironmentEnum.TEST;

describe('buildRecipients', () => {
  describe('Prod', () => {
    it('To is the PI and CC the delegates; actual equals intended', () => {
      const result = buildRecipients(
        'pi@example.org',
        ['d1@example.org', 'd2@example.org'],
        PROD,
        ['qa@example.org'],
      );
      expect(result.intended).toEqual({
        to: ['pi@example.org'],
        cc: ['d1@example.org', 'd2@example.org'],
      });
      expect(result.actual).toEqual(result.intended);
    });

    it('ignores the test address', () => {
      const result = buildRecipients(
        'pi@example.org',
        ['d@example.org'],
        PROD,
        ['qa@example.org'],
      );
      expect(result.actual.to).toEqual(['pi@example.org']);
      expect(result.actual.cc).toEqual(['d@example.org']);
    });

    it('actual does not alias intended (mutating one leaves the other)', () => {
      const result = buildRecipients(
        'pi@example.org',
        ['d@example.org'],
        PROD,
        [],
      );
      result.actual.cc.push('x@example.org');
      expect(result.intended.cc).toEqual(['d@example.org']);
    });
  });

  describe('CC rules', () => {
    it('a delegate on two projects appears once', () => {
      const result = buildRecipients(
        'pi@example.org',
        ['d@example.org', 'd@example.org'],
        PROD,
        [],
      );
      expect(result.intended.cc).toEqual(['d@example.org']);
    });

    it('de-duplicates ignoring case and surrounding spaces, keeping the first spelling trimmed', () => {
      const result = buildRecipients(
        'pi@example.org',
        ['Dee@Example.org', ' dee@example.org ', 'DEE@EXAMPLE.ORG'],
        PROD,
        [],
      );
      expect(result.intended.cc).toEqual(['Dee@Example.org']);
    });

    it('removes the PI from CC, ignoring case and spaces', () => {
      const result = buildRecipients(
        'pi@example.org',
        ['d@example.org', ' PI@Example.org '],
        PROD,
        [],
      );
      expect(result.intended.cc).toEqual(['d@example.org']);
    });

    it('drops blank, whitespace-only, null and undefined delegates', () => {
      const result = buildRecipients(
        'pi@example.org',
        ['', '   ', null, undefined, 'd@example.org'],
        PROD,
        [],
      );
      expect(result.intended.cc).toEqual(['d@example.org']);
    });

    it('no delegates gives an empty CC', () => {
      const result = buildRecipients('pi@example.org', [], PROD, []);
      expect(result.intended).toEqual({ to: ['pi@example.org'], cc: [] });
      expect(result.actual).toEqual({ to: ['pi@example.org'], cc: [] });
    });

    it('trims the PI address in To', () => {
      const result = buildRecipients(' pi@example.org ', [], PROD, []);
      expect(result.intended.to).toEqual(['pi@example.org']);
    });

    it('a blank PI email gives an empty To and keeps the delegates in intended CC', () => {
      const result = buildRecipients('  ', ['d@example.org'], PROD, []);
      expect(result.intended).toEqual({ to: [], cc: ['d@example.org'] });
    });
  });

  describe('outside Prod (TEST)', () => {
    it('redirects To to the test addresses, empties CC, keeps intended', () => {
      const result = buildRecipients(
        'pi@example.org',
        ['d1@example.org', 'd2@example.org'],
        TEST,
        ['qa@example.org'],
      );
      expect(result.actual).toEqual({ to: ['qa@example.org'], cc: [] });
      expect(result.intended).toEqual({
        to: ['pi@example.org'],
        cc: ['d1@example.org', 'd2@example.org'],
      });
    });

    it('supports several test addresses', () => {
      const result = buildRecipients('pi@example.org', [], TEST, [
        'qa@example.org',
        'dev@example.org',
      ]);
      expect(result.actual.to).toEqual(['qa@example.org', 'dev@example.org']);
    });

    it('an empty test address list gives actual = a copy of intended', () => {
      const result = buildRecipients(
        'pi@example.org',
        ['d@example.org'],
        TEST,
        [],
      );
      expect(result.actual).toEqual(result.intended);
      expect(result.actual).toEqual({
        to: ['pi@example.org'],
        cc: ['d@example.org'],
      });
      expect(result.actual.to).not.toBe(result.intended.to);
      expect(result.actual.cc).not.toBe(result.intended.cc);
    });

    it('treats an unrecognised environment as non-Prod (fail safe)', () => {
      const result = buildRecipients(
        'pi@example.org',
        ['d@example.org'],
        'STAGING' as PiDigestEnvironmentEnum,
        ['qa@example.org'],
      );
      expect(result.actual).toEqual({ to: ['qa@example.org'], cc: [] });
    });
  });
});
