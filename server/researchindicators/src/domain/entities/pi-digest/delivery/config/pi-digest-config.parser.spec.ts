// @akili-spec changes/pi-activity-digest/pi-digest-schedule

import {
  PiDigestRawConfig,
  PiDigestRawRead,
  parsePiDigestConfig,
  parsePiDigestManualConfig,
  splitTestAddresses,
} from './pi-digest-config.parser';

const found = (value: string | null): PiDigestRawRead => ({
  value,
  found: true,
});
const missing: PiDigestRawRead = { value: null, found: false };

/** A fully valid raw config; each case overrides what it exercises. */
const raw = (
  overrides: Partial<PiDigestRawConfig> = {},
): PiDigestRawConfig => ({
  enabled: found('true'),
  frequency: found('weekly'),
  sendDay: found('MONDAY'),
  sendTime: found('08:00'),
  testToEmail: found(''),
  timezone: 'Europe/Paris',
  ...overrides,
});

describe('parsePiDigestConfig', () => {
  describe('valid values', () => {
    it('accepts the seeded shape with the platform timezone', () => {
      expect(parsePiDigestConfig(raw())).toEqual({
        ok: true,
        config: {
          frequency: 'weekly',
          sendDay: 'MONDAY',
          sendTime: '08:00',
          timezone: 'Europe/Paris',
          timezoneFallback: false,
          testAddresses: [],
        },
      });
    });

    it.each(['00:00', '00:15', '08:30', '12:45', '23:45'])(
      'accepts the quarter-hour time %s',
      (sendTime) => {
        const result = parsePiDigestConfig(raw({ sendTime: found(sendTime) }));
        expect(result.ok && result.config.sendTime).toBe(sendTime);
      },
    );

    it.each(['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY'])(
      'accepts the day %s',
      (day) => {
        const result = parsePiDigestConfig(raw({ sendDay: found(day) }));
        expect(result.ok && result.config.sendDay).toBe(day);
      },
    );

    it.each(['weekly', 'biweekly'])('accepts the frequency %s', (frequency) => {
      const result = parsePiDigestConfig(raw({ frequency: found(frequency) }));
      expect(result.ok && result.config.frequency).toBe(frequency);
    });
  });

  describe('one normalization rule (trim, case-insensitive)', () => {
    it('accepts lower case and surrounding spaces for every key', () => {
      const result = parsePiDigestConfig(
        raw({
          enabled: found(' TRUE '),
          frequency: found(' BiWeekly '),
          sendDay: found(' monday '),
          sendTime: found(' 08:15 '),
        }),
      );
      expect(result).toEqual({
        ok: true,
        config: expect.objectContaining({
          frequency: 'biweekly',
          sendDay: 'MONDAY',
          sendTime: '08:15',
        }),
      });
    });

    it.each([
      ['Mon', 'SEND_DAY'],
      ['Monday.', 'SEND_DAY'],
      ['SATURDAY', 'SEND_DAY'],
      ['SUNDAY', 'SEND_DAY'],
    ])('rejects the send day %j', (day, key) => {
      expect(parsePiDigestConfig(raw({ sendDay: found(day) }))).toEqual({
        ok: false,
        disabled: false,
        errors: [{ key, value: day }],
      });
    });

    it.each(['8:00', '08:10', '24:00', '8am', '08:00:00', '08.00', ''])(
      'rejects the send time %j',
      (time) => {
        expect(parsePiDigestConfig(raw({ sendTime: found(time) }))).toEqual({
          ok: false,
          disabled: false,
          errors: [{ key: 'SEND_TIME', value: time }],
        });
      },
    );

    it('rejects an unknown frequency', () => {
      expect(parsePiDigestConfig(raw({ frequency: found('monthly') }))).toEqual(
        {
          ok: false,
          disabled: false,
          errors: [{ key: 'FREQUENCY', value: 'monthly' }],
        },
      );
    });
  });

  describe('enabled flag', () => {
    it('false is disabled with no errors (nothing to log)', () => {
      expect(parsePiDigestConfig(raw({ enabled: found(' False ') }))).toEqual({
        ok: false,
        disabled: true,
        errors: [],
      });
    });

    it('does not validate the other keys when disabled', () => {
      const result = parsePiDigestConfig(
        raw({ enabled: found('false'), sendTime: found('8am') }),
      );
      expect(result).toEqual({ ok: false, disabled: true, errors: [] });
    });

    it('yes is invalid, never treated as enabled', () => {
      expect(parsePiDigestConfig(raw({ enabled: found('yes') }))).toEqual({
        ok: false,
        disabled: false,
        errors: [{ key: 'ENABLED', value: 'yes' }],
      });
    });

    it('a missing row names the key with a null value', () => {
      expect(parsePiDigestConfig(raw({ enabled: missing }))).toEqual({
        ok: false,
        disabled: false,
        errors: [{ key: 'ENABLED', value: null }],
      });
    });

    it('an inactive row (found: false, with a stale value) is missing', () => {
      const inactive: PiDigestRawRead = { value: 'true', found: false };
      expect(parsePiDigestConfig(raw({ enabled: inactive }))).toEqual({
        ok: false,
        disabled: false,
        errors: [{ key: 'ENABLED', value: null }],
      });
    });

    it('a found row with a null simple value is missing', () => {
      expect(parsePiDigestConfig(raw({ enabled: found(null) }))).toEqual({
        ok: false,
        disabled: false,
        errors: [{ key: 'ENABLED', value: null }],
      });
    });
  });

  describe('enabled true with other keys missing or invalid', () => {
    it('reports every bad key, naming the value or null for a missing row', () => {
      expect(
        parsePiDigestConfig(
          raw({
            frequency: missing,
            sendDay: found('Mon'),
            sendTime: found('08:10'),
          }),
        ),
      ).toEqual({
        ok: false,
        disabled: false,
        errors: [
          { key: 'FREQUENCY', value: null },
          { key: 'SEND_DAY', value: 'Mon' },
          { key: 'SEND_TIME', value: '08:10' },
        ],
      });
    });

    it('never guesses a time for 8am', () => {
      const result = parsePiDigestConfig(raw({ sendTime: found('8am') }));
      expect(result.ok).toBe(false);
    });
  });

  describe('timezone', () => {
    it('keeps a valid IANA zone, trimmed', () => {
      const result = parsePiDigestConfig(raw({ timezone: ' America/Bogota ' }));
      expect(result.ok && result.config).toEqual(
        expect.objectContaining({
          timezone: 'America/Bogota',
          timezoneFallback: false,
        }),
      );
    });

    it.each([null, '', '   ', 'Not/AZone', 'Mars/Olympus'])(
      'falls back to UTC with the flag for %j',
      (timezone) => {
        const result = parsePiDigestConfig(raw({ timezone }));
        expect(result.ok && result.config).toEqual(
          expect.objectContaining({
            timezone: 'UTC',
            timezoneFallback: true,
          }),
        );
      },
    );
  });

  describe('test addresses', () => {
    it('splits on commas, trims, drops blanks', () => {
      const result = parsePiDigestConfig(
        raw({ testToEmail: found(' qa@example.org , , dev@example.org,') }),
      );
      expect(result.ok && result.config.testAddresses).toEqual([
        'qa@example.org',
        'dev@example.org',
      ]);
    });

    it('a missing or inactive row is an empty list, not an error', () => {
      const result = parsePiDigestConfig(raw({ testToEmail: missing }));
      expect(result.ok && result.config.testAddresses).toEqual([]);
    });
  });
});

describe('splitTestAddresses', () => {
  it('returns [] for null and for blanks', () => {
    expect(splitTestAddresses(null)).toEqual([]);
    expect(splitTestAddresses(' , ,')).toEqual([]);
  });
});

describe('parsePiDigestManualConfig', () => {
  const manual = (frequency: PiDigestRawRead, testToEmail = found('')) =>
    parsePiDigestManualConfig({ frequency, testToEmail });

  it.each([
    ['biweekly', 'biweekly'],
    [' WEEKLY ', 'weekly'],
  ])('accepts %p as %p', (value, expected) => {
    expect(manual(found(value))).toEqual({
      ok: true,
      frequency: expected,
      testAddresses: [],
    });
  });

  it.each([
    ['missing', missing, null],
    ['blank', found('   '), ''],
    ['monthly', found(' monthly '), 'monthly'],
  ])('rejects %s FREQUENCY naming the key and the value', (_, read, value) => {
    expect(manual(read)).toEqual({
      ok: false,
      error: { key: 'FREQUENCY', value },
    });
  });

  it('splits the test addresses like the scheduled parser', () => {
    expect(
      manual(found('weekly'), found(' qa@example.org , dev@example.org')),
    ).toEqual({
      ok: true,
      frequency: 'weekly',
      testAddresses: ['qa@example.org', 'dev@example.org'],
    });
  });

  it('does not take ENABLED, SEND_DAY or SEND_TIME as input', () => {
    // The scheduled parser returns `disabled` for this input; the manual one has no such path.
    expect(parsePiDigestConfig(raw({ enabled: found('false') }))).toMatchObject(
      { ok: false, disabled: true },
    );
    expect(manual(found('weekly'))).toMatchObject({ ok: true });
  });
});
