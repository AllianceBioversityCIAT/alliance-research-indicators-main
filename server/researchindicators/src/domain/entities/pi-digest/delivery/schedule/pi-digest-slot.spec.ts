// @akili-spec changes/pi-activity-digest/pi-digest-schedule

import {
  PiDigestSlotConfig,
  cycleWindowStart,
  isOutsideLateWindow,
  latestPastSlot,
  resolveDueSlot,
  wouldHaveRun,
} from './pi-digest-slot';

/** Offsets `Date#getTimezoneOffset` reports (minutes, west positive) for 2026-01-01. */
const EXPECTED_OFFSET_MIN: Record<string, number> = {
  'America/Bogota': 300,
  UTC: 0,
};

describe('active zone guard', () => {
  it('a run that sets TZ also claims it through PI_DIGEST_EXPECT_TZ', () => {
    if (process.env.TZ) {
      expect(process.env.PI_DIGEST_EXPECT_TZ).toBe(process.env.TZ);
    }
  });

  it('the process really runs in the zone the run claims', () => {
    const claimed = process.env.PI_DIGEST_EXPECT_TZ;
    if (!claimed) return; // default-TZ run: nothing is claimed
    expect(Intl.DateTimeFormat().resolvedOptions().timeZone).toBe(claimed);
    expect(new Date('2026-01-01T00:00:00Z').getTimezoneOffset()).toBe(
      EXPECTED_OFFSET_MIN[claimed],
    );
  });
});

const iso = (value: string): Date => new Date(value);

const paris = (
  sendTime: string,
  sendDay: PiDigestSlotConfig['sendDay'] = 'MONDAY',
): PiDigestSlotConfig => ({ sendDay, sendTime, timezone: 'Europe/Paris' });

describe('resolveDueSlot', () => {
  describe('Monday 08:00 Paris on each side of the DST changes', () => {
    it.each([
      ['2026-03-23', '2026-03-23T07:00:00.000Z'],
      ['2026-03-30', '2026-03-30T06:00:00.000Z'],
      ['2026-10-19', '2026-10-19T06:00:00.000Z'],
      ['2026-10-26', '2026-10-26T07:00:00.000Z'],
    ])('on %s the slot is %s', (date, slotIso) => {
      const slot = resolveDueSlot(iso(slotIso), paris('08:00'));
      expect(slot?.toISOString()).toBe(slotIso);
      expect(date).toBeDefined();
    });
  });

  describe('the tick against the slot (Monday 2026-03-23, 07:00Z)', () => {
    const cfg = paris('08:00');

    it('08:00:00 is due', () => {
      expect(
        resolveDueSlot(iso('2026-03-23T07:00:00.000Z'), cfg)?.toISOString(),
      ).toBe('2026-03-23T07:00:00.000Z');
    });

    it('08:14 is still due, for the 08:00 slot (late window, same day)', () => {
      expect(
        resolveDueSlot(iso('2026-03-23T07:14:00.000Z'), cfg)?.toISOString(),
      ).toBe('2026-03-23T07:00:00.000Z');
    });

    it('07:59:59.995 is due: a tick 5 ms early counts (F-1)', () => {
      expect(
        resolveDueSlot(iso('2026-03-23T06:59:59.995Z'), cfg)?.toISOString(),
      ).toBe('2026-03-23T07:00:00.000Z');
    });

    it('07:59:58 is not due', () => {
      expect(resolveDueSlot(iso('2026-03-23T06:59:58.000Z'), cfg)).toBeNull();
    });

    it('23:45 with the tick 5 ms early is due', () => {
      expect(
        resolveDueSlot(
          iso('2026-03-23T22:44:59.995Z'),
          paris('23:45'),
        )?.toISOString(),
      ).toBe('2026-03-23T22:45:00.000Z');
    });
  });

  describe('weekday', () => {
    it('a Tuesday for a MONDAY config is null', () => {
      expect(
        resolveDueSlot(iso('2026-03-24T07:00:00.000Z'), paris('08:00')),
      ).toBeNull();
    });

    it('a Wednesday for a MONDAY config is null (Monday is outside its late window)', () => {
      expect(
        resolveDueSlot(iso('2026-12-09T09:00:00.000Z'), paris('08:00')),
      ).toBeNull();
    });

    it('a WEDNESDAY config is due on Wednesday', () => {
      expect(
        resolveDueSlot(
          iso('2026-12-09T07:00:00.000Z'),
          paris('08:00', 'WEDNESDAY'),
        )?.toISOString(),
      ).toBe('2026-12-09T07:00:00.000Z');
    });

    it('a Saturday and a Sunday are never due', () => {
      expect(
        resolveDueSlot(
          iso('2026-12-12T09:00:00.000Z'),
          paris('08:00', 'FRIDAY'),
        ),
      ).toBeNull();
      expect(
        resolveDueSlot(
          iso('2026-12-13T09:00:00.000Z'),
          paris('08:00', 'FRIDAY'),
        ),
      ).toBeNull();
    });
  });

  describe('independent of the server TZ (R-PDS-002)', () => {
    it('00:15 Paris Monday is due although it is still Sunday in UTC and in Bogota', () => {
      // Monday 2026-12-07 00:15 CET = Sunday 2026-12-06 23:15Z = Sunday 18:15 in Bogota
      expect(
        resolveDueSlot(
          iso('2026-12-06T23:15:00.000Z'),
          paris('00:15'),
        )?.toISOString(),
      ).toBe('2026-12-06T23:15:00.000Z');
    });

    it('05:00 Paris Monday is due although it is still Sunday in Bogota (Monday in UTC)', () => {
      // Monday 2026-12-07 05:00 CET = 04:00Z Monday = Sunday 23:00 in Bogota
      expect(
        resolveDueSlot(
          iso('2026-12-07T04:00:00.000Z'),
          paris('05:00'),
        )?.toISOString(),
      ).toBe('2026-12-07T04:00:00.000Z');
    });

    it('23:45 Paris Monday is not due at 00:00 Tuesday Paris, whatever the host zone says', () => {
      // Tuesday 2026-12-08 00:00 CET = Monday 23:00Z = Monday 18:00 in Bogota
      expect(
        resolveDueSlot(iso('2026-12-07T23:00:00.000Z'), paris('23:45')),
      ).toBeNull();
    });
  });

  describe('UTC zone', () => {
    it('evaluates in UTC when that is the zone', () => {
      const cfg: PiDigestSlotConfig = {
        sendDay: 'MONDAY',
        sendTime: '08:00',
        timezone: 'UTC',
      };
      expect(
        resolveDueSlot(iso('2026-03-30T08:00:00.000Z'), cfg)?.toISOString(),
      ).toBe('2026-03-30T08:00:00.000Z');
      expect(resolveDueSlot(iso('2026-03-30T07:00:00.000Z'), cfg)).toBeNull();
    });
  });
});

describe('cycleWindowStart', () => {
  it('weekly: slot 14 Dec 2026 08:00 Paris gives 8 Dec 08:00 Paris', () => {
    expect(
      cycleWindowStart(
        iso('2026-12-14T07:00:00.000Z'),
        'weekly',
        'Europe/Paris',
      ).toISOString(),
    ).toBe('2026-12-08T07:00:00.000Z');
  });

  it('biweekly: slot 21 Dec 2026 gives 8 Dec 08:00 Paris', () => {
    expect(
      cycleWindowStart(
        iso('2026-12-21T07:00:00.000Z'),
        'biweekly',
        'Europe/Paris',
      ).toISOString(),
    ).toBe('2026-12-08T07:00:00.000Z');
  });

  it('the DST week: 30 Mar 2026 weekly gives 24 Mar 08:00 CET (calendar days, not 144 h)', () => {
    // 30 Mar 08:00 CEST = 06:00Z; 24 Mar 08:00 CET = 07:00Z; 6 x 24 h earlier would be 06:00Z
    expect(
      cycleWindowStart(
        iso('2026-03-30T06:00:00.000Z'),
        'weekly',
        'Europe/Paris',
      ).toISOString(),
    ).toBe('2026-03-24T07:00:00.000Z');
  });

  it('the DST week, autumn: 26 Oct 2026 weekly gives 20 Oct 08:00 CEST', () => {
    expect(
      cycleWindowStart(
        iso('2026-10-26T07:00:00.000Z'),
        'weekly',
        'Europe/Paris',
      ).toISOString(),
    ).toBe('2026-10-20T06:00:00.000Z');
  });

  it('crosses a month boundary by calendar date', () => {
    expect(
      cycleWindowStart(
        iso('2026-12-03T07:00:00.000Z'),
        'weekly',
        'Europe/Paris',
      ).toISOString(),
    ).toBe('2026-11-27T07:00:00.000Z');
  });

  describe('the guard it feeds (a run blocks iff it started at or after the window start)', () => {
    const blocks = (runStart: string, slot: string, f: 'weekly' | 'biweekly') =>
      iso(runStart).getTime() >=
      cycleWindowStart(iso(slot), f, 'Europe/Paris').getTime();

    it('biweekly: a run on 7 Dec blocks 14 Dec but not 21 Dec', () => {
      expect(
        blocks(
          '2026-12-07T07:00:00.000Z',
          '2026-12-14T07:00:00.000Z',
          'biweekly',
        ),
      ).toBe(true);
      expect(
        blocks(
          '2026-12-07T07:00:00.000Z',
          '2026-12-21T07:00:00.000Z',
          'biweekly',
        ),
      ).toBe(false);
    });

    it('send time changed after the run (08:00:05 on 7 Dec): blocks Wed 9 Dec and Sun 13 Dec 08:00, not Mon 14 Dec', () => {
      const run = '2026-12-07T07:00:05.000Z';
      expect(blocks(run, '2026-12-09T07:00:00.000Z', 'weekly')).toBe(true);
      expect(blocks(run, '2026-12-13T07:00:00.000Z', 'weekly')).toBe(true);
      expect(blocks(run, '2026-12-14T07:00:00.000Z', 'weekly')).toBe(false);
    });

    it('send time moved earlier: a run that started at 10:00 blocks an 08:00 slot the same day', () => {
      expect(
        blocks(
          '2026-12-07T09:00:00.000Z',
          '2026-12-07T07:00:00.000Z',
          'weekly',
        ),
      ).toBe(true);
    });
  });
});

describe('latestPastSlot', () => {
  const cfg = paris('08:00');

  it('the day after the slot returns that slot', () => {
    expect(
      latestPastSlot(iso('2026-12-15T10:00:00.000Z'), cfg)?.toISOString(),
    ).toBe('2026-12-14T07:00:00.000Z');
  });

  it('on the slot day before the slot time returns last week', () => {
    expect(
      latestPastSlot(iso('2026-12-14T06:00:00.000Z'), cfg)?.toISOString(),
    ).toBe('2026-12-07T07:00:00.000Z');
  });

  it('at the slot instant returns the slot itself', () => {
    expect(
      latestPastSlot(iso('2026-12-14T07:00:00.000Z'), cfg)?.toISOString(),
    ).toBe('2026-12-14T07:00:00.000Z');
  });

  it('keeps the local time across the DST change', () => {
    expect(
      latestPastSlot(iso('2026-03-31T10:00:00.000Z'), cfg)?.toISOString(),
    ).toBe('2026-03-30T06:00:00.000Z');
  });

  it('uses the zone date, not the host date, to pick the day', () => {
    // Tue 2026-12-08 00:30 Paris is still Monday 23:30Z; the slot is Monday 07:00Z
    expect(
      latestPastSlot(iso('2026-12-07T23:30:00.000Z'), cfg)?.toISOString(),
    ).toBe('2026-12-07T07:00:00.000Z');
  });
});

describe('isOutsideLateWindow', () => {
  const slot = iso('2026-12-14T07:00:00.000Z');

  it('the same Paris date is inside the window', () => {
    expect(
      isOutsideLateWindow(
        slot,
        iso('2026-12-14T20:00:00.000Z'),
        'Europe/Paris',
      ),
    ).toBe(false);
  });

  it('the next Paris date is outside it', () => {
    expect(
      isOutsideLateWindow(
        slot,
        iso('2026-12-15T07:00:00.000Z'),
        'Europe/Paris',
      ),
    ).toBe(true);
  });

  it('compares dates in the zone: same UTC date but different Paris date is outside', () => {
    const lateSlot = iso('2026-12-14T22:45:00.000Z'); // Mon 23:45 Paris
    expect(
      isOutsideLateWindow(
        lateSlot,
        iso('2026-12-14T23:30:00.000Z'),
        'Europe/Paris',
      ),
    ).toBe(true);
  });
});

describe('wouldHaveRun', () => {
  const slot = iso('2026-12-14T07:00:00.000Z');
  const enabledEarlier = iso('2026-12-01T10:00:00.000Z');

  it('true for a down-all-day Monday: enabled before, no run in the cycle window', () => {
    expect(wouldHaveRun(slot, enabledEarlier, false)).toBe(true);
  });

  it('false for the biweekly off-week: a run started in the cycle window', () => {
    expect(wouldHaveRun(slot, enabledEarlier, true)).toBe(false);
  });

  it('false for a slot before the digest was enabled', () => {
    expect(wouldHaveRun(slot, iso('2026-12-14T09:00:00.000Z'), false)).toBe(
      false,
    );
  });

  it('false when enabled at the very instant of the slot (strictly before is required)', () => {
    expect(wouldHaveRun(slot, slot, false)).toBe(false);
  });
});
