// @akili-spec institutional-performance/kpi-reporting
import { KpiTargetMode } from '../institutional-kpis/institutional-kpis.types';
import {
  CalcKpi,
  CalcReport,
  KpiComputation,
  KpiReportCalculator,
} from './kpi-report.calculator';
import { KpiReportStatus } from './kpi-reporting.types';

/**
 * Case table for the calculator (R-RPT-010, R-RPT-011; design 5.5). Every
 * expected value is a literal worked out from the requirement text, never
 * recomputed with the code's own formula (tautology guard).
 *
 * Fixture contract (disqualifiers of T-04): POD's draft value (5) differs from
 * every submitted value, and every aggregation row has at least two submitted
 * units with different values, so a missing Draft filter or a SUM/AVERAGE mix-up
 * changes the number.
 */

const BOF = 11;
const POD = 12;
const DT = 13;
const unit = (orgUnitId: number, unitTarget: number | null = null) => ({
  orgUnitId,
  unitTarget,
});
const THREE = [unit(BOF), unit(POD), unit(DT)];

const sub = (orgUnitId: number, value: number | null): CalcReport => ({
  orgUnitId,
  status: KpiReportStatus.SUBMITTED,
  value,
});
const draft = (orgUnitId: number, value: number | null): CalcReport => ({
  orgUnitId,
  status: KpiReportStatus.DRAFT,
  value,
});

const COUNT = { label: 'Count', code: 'UOM-2', aggregation: 'SUM' } as const;
const PERCENT = {
  label: 'Percentage (%)',
  code: 'UOM-1',
  aggregation: 'AVERAGE',
} as const;
const YESNO = {
  label: 'Yes/No',
  code: 'UOM-7',
  aggregation: 'ALL_YES',
} as const;
const INCREASE = {
  label: 'Increase',
  code: 'DIR-8',
  lowerIsBetter: false,
} as const;
const DECREASE = {
  label: 'Decrease',
  code: 'DIR-9',
  lowerIsBetter: true,
} as const;
const RANGE = {
  label: 'Maintain within range',
  code: 'DIR-10',
  lowerIsBetter: false,
} as const;

const kpi = (over: Partial<CalcKpi> = {}): CalcKpi => ({
  target: null,
  targetMode: KpiTargetMode.ORGANIZATION,
  units: THREE,
  unitOfMeasure: COUNT,
  direction: INCREASE,
  starValue: null,
  isStar: false,
  ...over,
});

interface Row {
  id: string;
  kpi: CalcKpi;
  reports: CalcReport[];
  expected: Partial<KpiComputation>;
}

const one = (
  id: string,
  over: Partial<CalcKpi>,
  value: number | null,
  expected: Partial<KpiComputation>,
): Row => ({
  id,
  kpi: kpi({ units: [unit(BOF)], ...over }),
  reports: [sub(BOF, value)],
  expected,
});

const ROWS: Row[] = [
  // --- value table (5.5 step 2) ---
  {
    id: 'value: STAR value, Achieved in STAR',
    kpi: kpi({ isStar: true, starValue: 80, target: 100 }),
    reports: [sub(BOF, null)],
    expected: {
      value: 80,
      methodLine: 'Achieved in STAR',
      percentOfTarget: 80,
    },
  },
  {
    id: 'value: nothing submitted -> null, no %, even with a target',
    kpi: kpi({ target: 100 }),
    reports: [],
    expected: {
      value: null,
      methodLine: 'Nothing submitted yet',
      percentOfTarget: null,
      reachingTarget: false,
      targetSet: true,
    },
  },
  {
    id: 'value: only drafts -> nothing submitted',
    kpi: kpi({ target: 100 }),
    reports: [draft(BOF, 40), draft(POD, 30)],
    expected: {
      value: null,
      methodLine: 'Nothing submitted yet',
      percentOfTarget: null,
      submitted: 0,
      draft: 2,
    },
  },
  {
    id: 'value: submitted report carrying no value -> null, no %',
    kpi: kpi({ target: 100 }),
    reports: [sub(BOF, null)],
    expected: {
      value: null,
      methodLine: 'Nothing submitted yet',
      percentOfTarget: null,
      reachingTarget: false,
    },
  },
  one('value: one unit, SUM', {}, 7, {
    value: 7,
    methodLine: 'Value submitted',
  }),
  one('value: one unit, AVERAGE', { unitOfMeasure: PERCENT }, 40, {
    value: 40,
    methodLine: 'Value submitted',
  }),
  one('value: one unit, ALL_YES', { unitOfMeasure: YESNO }, 0, {
    value: 0,
    methodLine: 'Value submitted',
  }),
  {
    id: 'value: SUM adds submitted values, no deduction (R-RPT-022 AC.2)',
    kpi: kpi(),
    reports: [sub(BOF, 10), sub(POD, 4)],
    expected: { value: 14, methodLine: 'Sum of submitted' },
  },
  {
    id: 'value: AVERAGE is the arithmetic mean of submitted',
    kpi: kpi({ unitOfMeasure: PERCENT }),
    reports: [sub(BOF, 10), sub(POD, 15)],
    expected: { value: 12.5, methodLine: 'Average of submitted' },
  },
  {
    id: 'value: ALL_YES, every submitted says Yes -> 1',
    kpi: kpi({ unitOfMeasure: YESNO }),
    reports: [sub(BOF, 1), sub(POD, 1)],
    expected: { value: 1, methodLine: 'Yes only if all submitted say Yes' },
  },
  {
    id: 'value: ALL_YES, one submitted says No -> 0',
    kpi: kpi({ unitOfMeasure: YESNO }),
    reports: [sub(BOF, 1), sub(POD, 0)],
    expected: { value: 0, methodLine: 'Yes only if all submitted say Yes' },
  },
  {
    id: 'value: ALL_YES ignores a draft No',
    kpi: kpi({ unitOfMeasure: YESNO }),
    reports: [sub(BOF, 1), sub(POD, 1), draft(DT, 0)],
    expected: { value: 1 },
  },
  // --- Drafts never count (R-RPT-010 scenario; DC-1) ---
  {
    id: 'Drafts never count: BOF 10 submitted, POD 5 draft, DT not started',
    kpi: kpi({ target: 40 }),
    reports: [sub(BOF, 10), draft(POD, 5)],
    expected: {
      value: 10,
      methodLine: 'Sum of submitted',
      percentOfTarget: 25,
      submitted: 1,
      total: 3,
      partial: true,
      completenessChip: 'Partial · 1 of 3 submitted',
      draft: 1,
      notStarted: 1,
    },
  },
  // --- Partial / Complete (R-RPT-011) ---
  {
    id: 'chip: Complete · 3 of 3',
    kpi: kpi(),
    reports: [sub(BOF, 1), sub(POD, 2), sub(DT, 3)],
    expected: {
      value: 6,
      submitted: 3,
      partial: false,
      completenessChip: 'Complete · 3 of 3',
      draft: 0,
      notStarted: 0,
    },
  },
  {
    id: 'chip: a draft is not submitted -> Partial · 2 of 3',
    kpi: kpi(),
    reports: [sub(BOF, 1), sub(POD, 2), draft(DT, 3)],
    expected: {
      partial: true,
      completenessChip: 'Partial · 2 of 3 submitted',
      draft: 1,
      notStarted: 0,
    },
  },
  // --- % of target, higher is better (step 3) ---
  one('pct: raw 99 stays 99', { target: 100 }, 99, {
    percentOfTarget: 99,
    reachingTarget: false,
  }),
  one('pct: raw 100 reads 100', { target: 100 }, 100, {
    percentOfTarget: 100,
    reachingTarget: true,
  }),
  one('pct: raw 101 is capped at 100', { target: 100 }, 101, {
    percentOfTarget: 100,
    reachingTarget: true,
  }),
  one('pct: raw 120 is capped at 100', { target: 50 }, 60, {
    percentOfTarget: 100,
  }),
  one('pct: 66.67 rounds to 67', { target: 3 }, 2, { percentOfTarget: 67 }),
  one('pct: 12.5 rounds half up to 13', { target: 8 }, 1, {
    percentOfTarget: 13,
  }),
  one(
    'pct: Maintain within range is higher-is-better (A-6)',
    { target: 10, direction: RANGE },
    5,
    { percentOfTarget: 50 },
  ),
  // --- lower is better ---
  one(
    'pct: Decrease, target 10, value 5 -> 100',
    { target: 10, direction: DECREASE },
    5,
    {
      percentOfTarget: 100,
      reachingTarget: true,
    },
  ),
  one(
    'pct: Decrease, target 10, value 10 -> 100',
    { target: 10, direction: DECREASE },
    10,
    {
      percentOfTarget: 100,
    },
  ),
  one(
    'pct: Decrease, target 10, value 20 -> 50',
    { target: 10, direction: DECREASE },
    20,
    {
      percentOfTarget: 50,
      reachingTarget: false,
    },
  ),
  one(
    'pct: Decrease, target 10, value 30 -> 33',
    { target: 10, direction: DECREASE },
    30,
    {
      percentOfTarget: 33,
    },
  ),
  one('pct: Decrease, value 0 -> 100', { target: 10, direction: DECREASE }, 0, {
    percentOfTarget: 100,
  }),
  one(
    'pct: the flag decides, not the label (Increase label, lowerIsBetter true)',
    { target: 10, direction: { ...INCREASE, lowerIsBetter: true } },
    20,
    { percentOfTarget: 50 },
  ),
  // --- target absent / zero (Q-20, B-8) ---
  one('target: none -> Not set, no %', { target: null }, 50, {
    targetSet: false,
    percentOfTarget: null,
    reachingTarget: false,
  }),
  one('target: 0, higher-is-better, value 5 -> 100 (Q-20)', { target: 0 }, 5, {
    targetSet: true,
    percentOfTarget: 100,
    reachingTarget: true,
  }),
  one('target: 0, higher-is-better, value 0 -> 100 (Q-20)', { target: 0 }, 0, {
    percentOfTarget: 100,
  }),
  one(
    'target: 0, Decrease, value 5 -> 0',
    { target: 0, direction: DECREASE },
    5,
    {
      percentOfTarget: 0,
    },
  ),
  one('target: 0, higher-is-better, negative value -> 0', { target: 0 }, -3, {
    percentOfTarget: 0,
  }),
  // --- By unit (step 4) ---
  {
    id: 'by unit: progress per unit against its own target, drafts excluded',
    kpi: kpi({
      targetMode: KpiTargetMode.BY_UNIT,
      target: 30,
      units: [unit(BOF, 10), unit(POD, 20), unit(DT, null)],
    }),
    reports: [sub(BOF, 5), draft(POD, 30)],
    expected: {
      unitProgress: [
        { orgUnitId: BOF, value: 5, percent: 50 },
        { orgUnitId: POD, value: null, percent: null },
        { orgUnitId: DT, value: null, percent: null },
      ],
    },
  },
  {
    id: 'by unit: capped at 100, unit without target has no %',
    kpi: kpi({
      targetMode: KpiTargetMode.BY_UNIT,
      target: 10,
      units: [unit(BOF, 10), unit(POD, null)],
    }),
    reports: [sub(BOF, 15), sub(POD, 9)],
    expected: {
      unitProgress: [
        { orgUnitId: BOF, value: 15, percent: 100 },
        { orgUnitId: POD, value: 9, percent: null },
      ],
    },
  },
  {
    id: 'by unit: lower is better uses unit target / unit value',
    kpi: kpi({
      targetMode: KpiTargetMode.BY_UNIT,
      target: 10,
      direction: DECREASE,
      units: [unit(BOF, 10)],
    }),
    reports: [sub(BOF, 20)],
    expected: { unitProgress: [{ orgUnitId: BOF, value: 20, percent: 50 }] },
  },
  {
    id: 'organization mode: no unit progress',
    kpi: kpi({ target: 10, units: [unit(BOF, 10)] }),
    reports: [sub(BOF, 5)],
    expected: { unitProgress: null },
  },
];

const renamed = (k: CalcKpi): CalcKpi => ({
  ...k,
  unitOfMeasure: {
    ...k.unitOfMeasure,
    label: 'Renamed unit',
    code: 'ZZ-901',
  },
  direction: { ...k.direction, label: 'Renamed direction', code: 'ZZ-902' },
});

const passes: [string, (k: CalcKpi) => CalcKpi][] = [
  ['original labels', (k) => k],
  ['renamed labels and changed codes', renamed],
];

const numbersIn = (o: unknown): number[] =>
  o === null || o === undefined
    ? []
    : typeof o === 'number'
      ? [o]
      : typeof o === 'object'
        ? Object.values(o as object).flatMap(numbersIn)
        : [];

describe('KpiReportCalculator (R-RPT-010, R-RPT-011, DC-1)', () => {
  const calc = new KpiReportCalculator();

  it('covers every cell of the 5.5 value table with at least one row', () => {
    const methods = new Set(
      ROWS.map((r) => r.expected.methodLine).filter(Boolean),
    );
    [
      'Achieved in STAR',
      'Nothing submitted yet',
      'Value submitted',
      'Sum of submitted',
      'Average of submitted',
      'Yes only if all submitted say Yes',
    ].forEach((m) => expect(methods.has(m)).toBe(true));
  });

  describe.each(passes)('compute (%s)', (_name, tweak) => {
    it.each(ROWS)('$id', ({ kpi: k, reports, expected }) => {
      expect(calc.compute(tweak(k), reports)).toMatchObject(expected);
    });

    it('Drafts never count: POD 5 appears nowhere in the result', () => {
      const r = ROWS.find((x) => x.id.startsWith('Drafts never count'))!;
      const out = calc.compute(tweak(r.kpi), r.reports);
      expect(numbersIn(out)).not.toContain(5);
    });
  });

  it('changing the aggregation attribute changes the result, no code change (R-RPT-010 AC.4)', () => {
    const reports = [sub(BOF, 10), sub(POD, 20)];
    const asSum = calc.compute(kpi({ unitOfMeasure: COUNT }), reports);
    const asAvg = calc.compute(
      kpi({ unitOfMeasure: { ...COUNT, aggregation: 'AVERAGE' } }),
      reports,
    );
    expect([asSum.value, asAvg.value]).toStrictEqual([30, 15]);
  });

  describe.each(passes)(
    'reciprocal shared contributions (%s, R-RPT-022 AC.2)',
    (_name, tweak) => {
      // KPI-127: BOF reports 7 (4 naming POD + 3 naming DT); POD reports 4 naming BOF.
      const reciprocal = (): CalcReport[] => [
        {
          ...sub(BOF, 7),
          entries: [
            { value: 4, orgUnitIds: [POD] },
            { value: 3, orgUnitIds: [DT] },
          ],
        },
        { ...sub(POD, 4), entries: [{ value: 4, orgUnitIds: [BOF] }] },
      ];

      it('is the plain sum 7 + 4 = 11: nothing is subtracted or paired', () => {
        const out = calc.compute(tweak(kpi()), reciprocal());
        expect(out.value).toBe(11);
        expect(out.methodLine).toBe('Sum of submitted');
      });

      it('a Draft reciprocal entry never counts: BOF 7 submitted, POD 4 in Draft gives 7', () => {
        const [bof, pod] = reciprocal();
        expect(
          calc.compute(tweak(kpi()), [
            bof,
            { ...pod, status: KpiReportStatus.DRAFT },
          ]).value,
        ).toBe(7);
      });
    },
  );

  it('does not mutate its inputs', () => {
    const k = kpi({ target: 10 });
    const reports = [sub(BOF, 1), draft(POD, 2)];
    const before = JSON.stringify([k, reports]);
    calc.compute(k, reports);
    expect(JSON.stringify([k, reports])).toBe(before);
  });
});
