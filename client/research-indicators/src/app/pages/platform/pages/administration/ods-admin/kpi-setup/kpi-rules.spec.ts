import { KPI_RULE_CASES } from './kpi-rules.cases';
import { isByUnitAvailable, kpiCompleteness, resolveKpiRules, validateKpiRules } from './kpi-rules';
import { KpiValueRef } from './kpi-rules.types';

// @akili-spec institutional-performance/institutional-indicators T-16 — R-KPI-006, 008, 009, 010; D-KPI-8.
// Runs the whole server case table (copied fixture) against the client mirror. Each table runs twice: with the
// original labels/codes and with every label and code changed, so a rule that reads a label goes red (K-005).

const renamed = (values: Record<number, KpiValueRef>): Record<number, KpiValueRef> =>
  Object.fromEntries(Object.entries(values).map(([id, v]) => [id, { ...v, label: `Renamed ${id}`, code: `ZZ-${Number(id) + 900}` }]));

const passes: [string, Record<number, KpiValueRef>][] = [
  ['original labels', KPI_RULE_CASES.values],
  ['renamed labels and changed codes', renamed(KPI_RULE_CASES.values)]
];

const fieldRule = (e: { field: string; rule: string }) => ({ field: e.field, rule: e.rule });

describe('kpi-rules mirror (R-KPI-006, 008, 009, 010)', () => {
  it('has rows in every clause of the table', () => {
    expect(KPI_RULE_CASES.validation.length).toBeGreaterThan(30);
    expect(KPI_RULE_CASES.resolve.length).toBeGreaterThan(0);
    expect(KPI_RULE_CASES.mode.length).toBeGreaterThan(0);
    expect(KPI_RULE_CASES.completeness.length).toBeGreaterThan(0);
  });

  describe.each(passes)('validate (%s)', (_name, values) => {
    it.each(KPI_RULE_CASES.validation)('[$clause] $id', ({ stored, input, expected }) => {
      expect(validateKpiRules({ stored, values }, input).map(fieldRule)).toEqual(expected);
    });
  });

  describe.each(passes)('resolve (%s)', (_name, values) => {
    it.each(KPI_RULE_CASES.resolve)('[$clause] $id', ({ stored, input, expectedErrors, expectedState, expectedCoercions }) => {
      const result = resolveKpiRules({ stored, values }, input);
      expect(result.errors.map(fieldRule)).toEqual(expectedErrors);
      expect(result.state).toMatchObject(expectedState);
      expect(result.coercions).toEqual(expectedCoercions);
    });
  });

  describe('isByUnitAvailable', () => {
    it.each(KPI_RULE_CASES.mode)('[$clause] $id', ({ metadata, unitCount, expected }) => {
      expect(isByUnitAvailable(metadata, unitCount)).toBe(expected);
    });
  });

  describe('completeness', () => {
    it.each(KPI_RULE_CASES.completeness)('[$clause] $id', ({ state, expected }) => {
      expect(kpiCompleteness(state)).toEqual(expected);
    });
  });
});
