import { defaultPeriod, validatePeriod } from './pi-digest-period';

const NOW = new Date('2026-11-25T10:00:00Z');

describe('defaultPeriod', () => {
  it('returns the last 7 days ending at now for weekly', () => {
    const period = defaultPeriod('weekly', NOW);
    expect(period.start.toISOString()).toBe('2026-11-18T10:00:00.000Z');
    expect(period.end.toISOString()).toBe('2026-11-25T10:00:00.000Z');
  });

  it('returns a start 14 days before now for biweekly', () => {
    const period = defaultPeriod('biweekly', NOW);
    expect(period.start.toISOString()).toBe('2026-11-11T10:00:00.000Z');
    expect(period.end.toISOString()).toBe('2026-11-25T10:00:00.000Z');
  });
});

describe('validatePeriod', () => {
  it('accepts both bounds absent and a valid half-open range', () => {
    expect(() => validatePeriod()).not.toThrow();
    expect(() =>
      validatePeriod('2026-11-18T10:00:00.000Z', '2026-11-25T10:00:00.000Z'),
    ).not.toThrow();
  });

  it('rejects start only, end only, an invalid date, and start >= end', () => {
    expect(() => validatePeriod('2026-11-18T10:00:00.000Z')).toThrow();
    expect(() =>
      validatePeriod(undefined, '2026-11-25T10:00:00.000Z'),
    ).toThrow();
    expect(() =>
      validatePeriod('not-a-date', '2026-11-25T10:00:00.000Z'),
    ).toThrow();
    expect(() =>
      validatePeriod('2026-11-25T10:00:00.000Z', '2026-11-25T10:00:00.000Z'),
    ).toThrow();
    expect(() =>
      validatePeriod('2026-11-25T10:00:00.000Z', '2026-11-18T10:00:00.000Z'),
    ).toThrow();
  });
});
