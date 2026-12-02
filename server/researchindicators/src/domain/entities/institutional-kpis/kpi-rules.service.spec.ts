// @akili-spec institutional-performance/institutional-indicators
import { KPI_RULE_CASES } from './kpi-rules.cases';
import { KpiRulesService, KpiValueRef } from './kpi-rules.service';

/** Same snapshot, every label and code changed: the rules must not notice (K-005, R-KPI-008). */
const renamed = (
  values: Record<number, KpiValueRef>,
): Record<number, KpiValueRef> =>
  Object.fromEntries(
    Object.entries(values).map(([id, v]) => [
      id,
      { ...v, label: `Renamed ${id}`, code: `ZZ-${Number(id) + 900}` },
    ]),
  );

const passes: [string, Record<number, KpiValueRef>][] = [
  ['original labels', KPI_RULE_CASES.values],
  ['renamed labels and changed codes', renamed(KPI_RULE_CASES.values)],
];

const fieldRule = (e: { field: string; rule: string }) => ({
  field: e.field,
  rule: e.rule,
});

describe('KpiRulesService (R-KPI-006, 008, 009, 010)', () => {
  const service = new KpiRulesService();

  it('keeps the case table JSON-serializable (T-16 mirror)', () => {
    expect(JSON.parse(JSON.stringify(KPI_RULE_CASES))).toStrictEqual(
      KPI_RULE_CASES,
    );
  });

  it('keeps one row per clause (zero rows would be a hole)', () => {
    const count = (rows: { clause: string }[], clause: string) =>
      rows.filter((r) => r.clause === clause).length;
    const v = KPI_RULE_CASES.validation;
    const r = KPI_RULE_CASES.resolve;
    const tally = {
      completeness: KPI_RULE_CASES.completeness.length,
      bound: count(v, 'bound'),
      decimals: count(v, 'decimals'),
      yesno: count(v, 'yesno'),
      membership: count(v, 'membership'),
      required: count(v, 'required'),
      modeValidation: count(v, 'mode'),
      modeAvailability: KPI_RULE_CASES.mode.length,
      sum: count(r, 'sum'),
      smt: count(v, 'smt'),
      coercion: count(r, 'coercion'),
    };
    Object.values(tally).forEach((n) => expect(n).toBeGreaterThan(0));
  });

  describe.each(passes)('validate (%s)', (_name, values) => {
    it.each(KPI_RULE_CASES.validation)(
      '[$clause] $id',
      ({ stored, input, expected }) => {
        const errors = service.validate({ stored, values }, input);
        expect(errors.map(fieldRule)).toEqual(expected);
      },
    );
  });

  describe.each(passes)('resolve (%s)', (_name, values) => {
    it.each(KPI_RULE_CASES.resolve)(
      '[$clause] $id',
      ({ stored, input, expectedErrors, expectedState, expectedCoercions }) => {
        const result = service.resolve({ stored, values }, input);
        expect(result.errors.map(fieldRule)).toEqual(expectedErrors);
        expect(result.state).toMatchObject(expectedState);
        expect(result.coercions).toEqual(expectedCoercions);
      },
    );
  });

  describe('isByUnitAvailable', () => {
    it.each(KPI_RULE_CASES.mode)(
      '[$clause] $id',
      ({ metadata, unitCount, expected }) => {
        expect(service.isByUnitAvailable(metadata, unitCount)).toBe(expected);
      },
    );
  });

  describe('completeness', () => {
    it.each(KPI_RULE_CASES.completeness)(
      '[$clause] $id',
      ({ state, expected }) => {
        expect(service.completeness(state)).toEqual(expected);
      },
    );
  });
});
