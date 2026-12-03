// @akili-spec changes/kpi-reporting-year
export type KpiYearPhase = 'past' | 'reporting' | 'planning';

/**
 * Phase of a KPI year relative to the reporting year (R-KRY-002).
 * Pure: `null` when the reporting year is unset, never a guess.
 */
export function yearPhase(
  year: number,
  ry: number | null,
): KpiYearPhase | null {
  if (ry === null) return null;
  if (year < ry) return 'past';
  if (year === ry) return 'reporting';
  return 'planning';
}
