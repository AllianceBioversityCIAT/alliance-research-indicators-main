// @akili-spec changes/kpi-reporting-year
import { yearPhase } from './kpi-year-phase.util';

describe('yearPhase (R-KRY-002)', () => {
  it.each([
    [2026, 'past'],
    [2027, 'reporting'],
    [2028, 'planning'],
    [2029, 'planning'],
    [2030, 'planning'],
  ])('RY 2027: year %i is %s', (year, expected) => {
    expect(yearPhase(year, 2027)).toBe(expected);
  });

  it.each([2026, 2027, 2030])(
    'RY 2031 (outside the range): year %i is past',
    (year) => {
      expect(yearPhase(year, 2031)).toBe('past');
    },
  );

  it.each([2026, 2027, 2030])(
    'RY 2025 (outside the range): year %i is planning',
    (year) => {
      expect(yearPhase(year, 2025)).toBe('planning');
    },
  );

  it.each([2026, 2027, 2030])(
    'RY unset: year %i has no phase (null, never guessed)',
    (year) => {
      expect(yearPhase(year, null)).toBeNull();
    },
  );
});
