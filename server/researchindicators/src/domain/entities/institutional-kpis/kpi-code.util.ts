// @akili-spec institutional-performance/institutional-indicators

const CODE_PATTERN = /^KPI-(\d+)$/;

/** `KPI-###`: zero-padded to 3 digits, 4 or more past 999 (R-KPI-005). */
export const formatKpiCode = (number: number): string =>
  `KPI-${String(number).padStart(3, '0')}`;

/** The number of a `KPI-###` code, or `null` when the text is not one. */
export const parseKpiCode = (code: string): number | null => {
  const match = CODE_PATTERN.exec(code.trim());
  return match ? Number(match[1]) : null;
};
