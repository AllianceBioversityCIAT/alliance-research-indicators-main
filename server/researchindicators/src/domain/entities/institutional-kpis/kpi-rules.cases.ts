// @akili-spec institutional-performance/institutional-indicators
/**
 * Shared, JSON-serializable case table for the KPI rules (D-KPI-3, D-KPI-8).
 * The client mirror (T-16) re-uses it with a checksum test. Every expected
 * value is a literal taken from requirements.md R-KPI-006, 008, 009, 010.
 */
import type {
  KpiCompletenessItem,
  KpiCompletenessState,
  KpiCoercion,
  KpiMetadataScalar,
  KpiRuleCode,
  KpiRulesInput,
  KpiRulesState,
  KpiValueRef,
} from './kpi-rules.service';

const UOM = 'kpi.unit_of_measure';
const DIR = 'kpi.direction';
const FRQ = 'kpi.measurement_frequency';
const KLV = 'kpi.level';

const ref = (
  listKey: string,
  id: number,
  prefix: string,
  label: string,
  metadata: Record<string, KpiMetadataScalar>,
  isActive = true,
): KpiValueRef => ({
  listKey,
  isActive,
  label,
  code: `${prefix}-${id}`,
  metadata,
});

/** Value snapshots by id: 1-17 are the seeded values (R-KPI-004); 20+ are fixtures. */
export const KPI_VALUES: Record<number, KpiValueRef> = {
  1: ref(UOM, 1, 'UOM', 'Percentage (%)', {
    value_type: 'percent',
    min: 0,
    max: 100,
    decimals: 1,
    allows_unit_targets: false,
  }),
  2: ref(UOM, 2, 'UOM', 'Count', {
    value_type: 'integer',
    min: 0,
    max: null,
    decimals: 0,
    allows_unit_targets: true,
  }),
  3: ref(UOM, 3, 'UOM', 'Days', {
    value_type: 'integer',
    min: 0,
    max: null,
    decimals: 0,
    allows_unit_targets: true,
  }),
  4: ref(UOM, 4, 'UOM', 'Score (0-100)', {
    value_type: 'score',
    min: 0,
    max: 100,
    decimals: 0,
    allows_unit_targets: false,
  }),
  5: ref(UOM, 5, 'UOM', 'USD', {
    value_type: 'decimal',
    min: 0,
    max: null,
    decimals: 2,
    allows_unit_targets: true,
  }),
  6: ref(UOM, 6, 'UOM', 'Ratio', {
    value_type: 'decimal',
    min: 0,
    max: null,
    decimals: 2,
    allows_unit_targets: false,
  }),
  7: ref(UOM, 7, 'UOM', 'Yes/No', {
    value_type: 'boolean',
    min: null,
    max: null,
    decimals: 0,
    allows_unit_targets: false,
  }),
  8: ref(DIR, 8, 'DIR', 'Increase', { is_range: false }),
  9: ref(DIR, 9, 'DIR', 'Decrease', { is_range: false }),
  10: ref(DIR, 10, 'DIR', 'Maintain within range', { is_range: true }),
  11: ref(FRQ, 11, 'FRQ', 'Monthly', { periods_per_year: 12 }),
  12: ref(FRQ, 12, 'FRQ', 'Quarterly', { periods_per_year: 4 }),
  13: ref(FRQ, 13, 'FRQ', 'Semi-annual', { periods_per_year: 2 }),
  14: ref(FRQ, 14, 'FRQ', 'Annual', { periods_per_year: 1 }),
  15: ref(KLV, 15, 'KLV', 'Strategic', {
    allows_smt: true,
    hint: 'Strategic hint',
  }),
  16: ref(KLV, 16, 'KLV', 'Tactical', {
    allows_smt: false,
    hint: 'Tactical hint',
  }),
  17: ref(KLV, 17, 'KLV', 'Operational', {
    allows_smt: false,
    hint: 'Operational hint',
  }),
  // fixtures
  20: ref(UOM, 20, 'UOM', 'Unconfigured unit', {}),
  21: ref(KLV, 21, 'KLV', 'Unconfigured level', { hint: 'no flag' }),
  22: ref(
    UOM,
    22,
    'UOM',
    'Retired count',
    {
      value_type: 'integer',
      min: 0,
      max: null,
      decimals: 0,
      allows_unit_targets: true,
    },
    false,
  ),
  23: ref(DIR, 23, 'DIR', 'Retired direction', { is_range: false }, false),
  24: ref(UOM, 24, 'UOM', 'Odd unit', {
    value_type: 'weird',
    min: 0,
    max: null,
    decimals: 0,
    allows_unit_targets: true,
  }),
  25: ref('kpi.type', 25, 'KTY', 'A type', {}),
  26: ref(KLV, 26, 'KLV', 'Retired strategic', { allows_smt: true }, false),
  // A unit whose metadata allows more decimals than the storage scale (4).
  27: ref(UOM, 27, 'UOM', 'Six decimals', {
    value_type: 'decimal',
    min: 0,
    max: null,
    decimals: 6,
    allows_unit_targets: true,
  }),
};

const state = (over: Partial<KpiRulesState> = {}): KpiRulesState => ({
  unitValueId: null,
  directionValueId: null,
  frequencyValueId: null,
  levelValueId: null,
  targetValue: null,
  targetMode: 'ORGANIZATION',
  presentToSmt: null,
  units: [],
  ...over,
});

export interface KpiValidationCase {
  id: string;
  clause: string;
  stored: KpiRulesState | null;
  input: KpiRulesInput;
  expected: { field: string; rule: KpiRuleCode }[];
}

export interface KpiResolveCase {
  id: string;
  clause: string;
  stored: KpiRulesState | null;
  input: KpiRulesInput;
  expectedErrors: { field: string; rule: KpiRuleCode }[];
  expectedState: Partial<KpiRulesState>;
  expectedCoercions: KpiCoercion[];
}

export interface KpiModeCase {
  id: string;
  clause: string;
  metadata: Record<string, KpiMetadataScalar> | null;
  unitCount: number;
  expected: boolean;
}

export interface KpiCompletenessCase {
  id: string;
  clause: string;
  state: KpiCompletenessState;
  expected: KpiCompletenessItem[];
}

const target = (
  id: string,
  clause: string,
  unitValueId: number,
  targetValue: number | string,
  rule: KpiRuleCode | null,
): KpiValidationCase => ({
  id,
  clause,
  stored: null,
  input: { unitValueId, targetValue },
  expected: rule ? [{ field: 'target', rule }] : [],
});

const VALIDATION: KpiValidationCase[] = [
  // Percentage (1): 0..100, 1 decimal
  target('pct-105', 'bound', 1, 105, 'above_max'),
  target('pct-100', 'bound', 1, 100, null),
  target('pct-0', 'bound', 1, 0, null),
  target('pct-minus-1', 'bound', 1, -1, 'below_min'),
  target('pct-100.1', 'bound', 1, 100.1, 'above_max'),
  target('pct-99.9', 'decimals', 1, 99.9, null),
  target('pct-50.55', 'decimals', 1, 50.55, 'too_many_decimals'),
  target('pct-string-trailing-zeros', 'decimals', 1, '50.5000', null),
  // Count (2): >= 0, integer
  target('count-12', 'bound', 2, 12, null),
  target('count-0', 'bound', 2, 0, null),
  target('count--1', 'bound', 2, -1, 'below_min'),
  target('count-huge-no-max', 'bound', 2, 1000000000, null),
  target('count-12.5', 'decimals', 2, 12.5, 'too_many_decimals'),
  target('count-abc', 'bound', 2, 'abc', 'not_a_number'),
  // Days (3)
  target('days-30', 'bound', 3, 30, null),
  target('days--1', 'bound', 3, -1, 'below_min'),
  target('days-0.5', 'decimals', 3, 0.5, 'too_many_decimals'),
  // Score (4): 0..100, 0 decimals
  target('score-100', 'bound', 4, 100, null),
  target('score-101', 'bound', 4, 101, 'above_max'),
  target('score-0', 'bound', 4, 0, null),
  target('score--0.5', 'bound', 4, -0.5, 'below_min'),
  target('score-50.5', 'decimals', 4, 50.5, 'too_many_decimals'),
  // USD (5): >= 0, 2 decimals
  target('usd-10.25', 'decimals', 5, 10.25, null),
  target('usd-10.255', 'decimals', 5, 10.255, 'too_many_decimals'),
  target('usd--0.01', 'bound', 5, -0.01, 'below_min'),
  target('usd-0', 'bound', 5, 0, null),
  // Ratio (6): >= 0, 2 decimals
  target('ratio-1.5', 'decimals', 6, 1.5, null),
  target('ratio-1.234', 'decimals', 6, 1.234, 'too_many_decimals'),
  // Metadata decimals above the storage scale (4) are capped at 4
  target('six-decimals-unit-1.0001', 'decimals', 27, 1.0001, null),
  target(
    'six-decimals-unit-1.00001',
    'decimals',
    27,
    1.00001,
    'too_many_decimals',
  ),
  target('ratio--1', 'bound', 6, -1, 'below_min'),
  target('ratio-0', 'bound', 6, 0, null),
  // Yes/No (7): 1 or 0
  target('yn-1', 'yesno', 7, 1, null),
  target('yn-0', 'yesno', 7, 0, null),
  target('yn-2', 'yesno', 7, 2, 'not_yes_no'),
  target('yn-0.5', 'yesno', 7, 0.5, 'not_yes_no'),
  target('yn-abc', 'yesno', 7, 'abc', 'not_yes_no'),
  // No target, no unit: nothing to validate
  {
    id: 'no-target',
    clause: 'bound',
    stored: null,
    input: { unitValueId: 1 },
    expected: [],
  },
  {
    id: 'target-without-unit',
    clause: 'bound',
    stored: null,
    input: { targetValue: 500 },
    expected: [],
  },
  // Unit targets in BY_UNIT are validated one by one
  {
    id: 'by-unit-negative-unit-target',
    clause: 'bound',
    stored: null,
    input: {
      unitValueId: 2,
      targetMode: 'BY_UNIT',
      units: [
        { orgUnitId: 10, unitTarget: 4 },
        { orgUnitId: 11, unitTarget: -1 },
      ],
    },
    expected: [{ field: 'units.11.unitTarget', rule: 'below_min' }],
  },
  {
    id: 'by-unit-decimal-unit-target',
    clause: 'decimals',
    stored: null,
    input: {
      unitValueId: 2,
      targetMode: 'BY_UNIT',
      units: [
        { orgUnitId: 10, unitTarget: 4.5 },
        { orgUnitId: 11, unitTarget: 3 },
      ],
    },
    expected: [{ field: 'units.10.unitTarget', rule: 'too_many_decimals' }],
  },
  // Membership (R-CLG-004) and deactivated values (AC.2)
  {
    id: 'unit-from-direction-list',
    clause: 'membership',
    stored: null,
    input: { unitValueId: 8 },
    expected: [{ field: 'unitValueId', rule: 'not_in_list' }],
  },
  {
    id: 'direction-from-unit-list',
    clause: 'membership',
    stored: null,
    input: { directionValueId: 2 },
    expected: [{ field: 'directionValueId', rule: 'not_in_list' }],
  },
  {
    id: 'frequency-from-unit-list',
    clause: 'membership',
    stored: null,
    input: { frequencyValueId: 1 },
    expected: [{ field: 'frequencyValueId', rule: 'not_in_list' }],
  },
  {
    id: 'level-from-unit-list',
    clause: 'membership',
    stored: null,
    input: { levelValueId: 2 },
    expected: [{ field: 'levelValueId', rule: 'not_in_list' }],
  },
  {
    id: 'value-of-kpi-type-list',
    clause: 'membership',
    stored: null,
    input: { unitValueId: 25 },
    expected: [{ field: 'unitValueId', rule: 'not_in_list' }],
  },
  {
    id: 'unknown-value-id',
    clause: 'membership',
    stored: null,
    input: { unitValueId: 999 },
    expected: [{ field: 'unitValueId', rule: 'unknown_value' }],
  },
  {
    id: 'valid-members',
    clause: 'membership',
    stored: null,
    input: {
      unitValueId: 2,
      directionValueId: 8,
      frequencyValueId: 12,
      levelValueId: 15,
    },
    expected: [],
  },
  {
    id: 'inactive-chosen-on-create',
    clause: 'membership',
    stored: null,
    input: { unitValueId: 22 },
    expected: [{ field: 'unitValueId', rule: 'inactive' }],
  },
  {
    id: 'inactive-switched-to',
    clause: 'membership',
    stored: state({ directionValueId: 8 }),
    input: { directionValueId: 23 },
    expected: [{ field: 'directionValueId', rule: 'inactive' }],
  },
  {
    id: 'inactive-stored-unchanged-still-saves',
    clause: 'membership',
    stored: state({ unitValueId: 22, targetValue: '12.0000' }),
    input: { unitValueId: 22, targetValue: 12 },
    expected: [],
  },
  {
    id: 'inactive-stored-untouched-other-field',
    clause: 'membership',
    stored: state({ unitValueId: 22 }),
    input: { directionValueId: 8 },
    expected: [],
  },
  // Required metadata (rev 3)
  {
    id: 'unit-without-value-type',
    clause: 'required',
    stored: null,
    input: { unitValueId: 20 },
    expected: [{ field: 'unitValueId', rule: 'missing_metadata' }],
  },
  {
    id: 'unit-with-unknown-value-type',
    clause: 'required',
    stored: null,
    input: { unitValueId: 24 },
    expected: [{ field: 'unitValueId', rule: 'missing_metadata' }],
  },
  {
    id: 'level-without-allows-smt',
    clause: 'required',
    stored: null,
    input: { levelValueId: 21 },
    expected: [{ field: 'levelValueId', rule: 'missing_metadata' }],
  },
  {
    id: 'stored-unit-without-value-type-keeps-saving',
    clause: 'required',
    stored: state({ unitValueId: 20 }),
    input: { directionValueId: 8 },
    expected: [],
  },
  {
    id: 'stored-unit-without-value-type-resent-unchanged',
    clause: 'required',
    stored: state({ unitValueId: 20 }),
    input: { unitValueId: 20, directionValueId: 8 },
    expected: [],
  },
  {
    id: 'unit-without-value-type-newly-set',
    clause: 'required',
    stored: state({ unitValueId: 2 }),
    input: { unitValueId: 20 },
    expected: [{ field: 'unitValueId', rule: 'missing_metadata' }],
  },
  {
    id: 'stored-level-without-allows-smt-keeps-saving',
    clause: 'required',
    stored: state({ levelValueId: 21 }),
    input: { directionValueId: 8 },
    expected: [],
  },
  {
    id: 'level-without-allows-smt-newly-set',
    clause: 'required',
    stored: state({ levelValueId: 15 }),
    input: { levelValueId: 21 },
    expected: [{ field: 'levelValueId', rule: 'missing_metadata' }],
  },
  // Mode (R-KPI-009 server half)
  {
    id: 'by-unit-count-two-units',
    clause: 'mode',
    stored: null,
    input: {
      unitValueId: 2,
      targetMode: 'BY_UNIT',
      units: [
        { orgUnitId: 10, unitTarget: 4 },
        { orgUnitId: 11, unitTarget: 3 },
      ],
    },
    expected: [],
  },
  {
    id: 'by-unit-count-one-unit',
    clause: 'mode',
    stored: null,
    input: {
      unitValueId: 2,
      targetMode: 'BY_UNIT',
      units: [{ orgUnitId: 10, unitTarget: 4 }],
    },
    expected: [{ field: 'targetMode', rule: 'by_unit_not_allowed' }],
  },
  {
    id: 'by-unit-percentage-two-units',
    clause: 'mode',
    stored: null,
    input: {
      unitValueId: 1,
      targetMode: 'BY_UNIT',
      units: [
        { orgUnitId: 10, unitTarget: 40 },
        { orgUnitId: 11, unitTarget: 30 },
      ],
    },
    expected: [{ field: 'targetMode', rule: 'by_unit_not_allowed' }],
  },
  {
    id: 'by-unit-no-unit-of-measure',
    clause: 'mode',
    stored: null,
    input: {
      targetMode: 'BY_UNIT',
      units: [
        { orgUnitId: 10, unitTarget: 4 },
        { orgUnitId: 11, unitTarget: 3 },
      ],
    },
    expected: [{ field: 'targetMode', rule: 'by_unit_not_allowed' }],
  },
  {
    id: 'organization-percentage',
    clause: 'mode',
    stored: null,
    input: { unitValueId: 1, targetMode: 'ORGANIZATION', targetValue: 50 },
    expected: [],
  },
  // SMT (R-KPI-010 server half)
  {
    id: 'smt-yes-strategic-create',
    clause: 'smt',
    stored: null,
    input: { levelValueId: 15, presentToSmt: true },
    expected: [],
  },
  {
    id: 'smt-yes-tactical-create',
    clause: 'smt',
    stored: null,
    input: { levelValueId: 16, presentToSmt: true },
    expected: [{ field: 'presentToSmt', rule: 'smt_not_allowed' }],
  },
  {
    id: 'smt-yes-operational-create',
    clause: 'smt',
    stored: null,
    input: { levelValueId: 17, presentToSmt: true },
    expected: [{ field: 'presentToSmt', rule: 'smt_not_allowed' }],
  },
  {
    id: 'smt-yes-no-level-create',
    clause: 'smt',
    stored: null,
    input: { presentToSmt: true },
    expected: [{ field: 'presentToSmt', rule: 'smt_not_allowed' }],
  },
  {
    id: 'smt-no-tactical-create',
    clause: 'smt',
    stored: null,
    input: { levelValueId: 16, presentToSmt: false },
    expected: [],
  },
  {
    id: 'smt-null-tactical-create',
    clause: 'smt',
    stored: null,
    input: { levelValueId: 16, presentToSmt: null },
    expected: [],
  },
  {
    id: 'smt-set-yes-on-stored-no-tactical',
    clause: 'smt',
    stored: state({ levelValueId: 16, presentToSmt: false }),
    input: { presentToSmt: true },
    expected: [{ field: 'presentToSmt', rule: 'smt_not_allowed' }],
  },
  {
    id: 'smt-set-yes-on-stored-unset-tactical',
    clause: 'smt',
    stored: state({ levelValueId: 16, presentToSmt: null }),
    input: { presentToSmt: true },
    expected: [{ field: 'presentToSmt', rule: 'smt_not_allowed' }],
  },
  {
    id: 'smt-set-yes-inactive-strategic-is-still-strategic',
    clause: 'smt',
    stored: state({ levelValueId: 26, presentToSmt: false }),
    input: { presentToSmt: true },
    expected: [],
  },
  {
    id: 'smt-stored-yes-resent-unchanged-no-error',
    clause: 'smt',
    stored: state({ levelValueId: 16, presentToSmt: true }),
    input: { presentToSmt: true },
    expected: [],
  },
];

const RESOLVE: KpiResolveCase[] = [
  // Sum (R-KPI-009 AC.2)
  {
    id: 'sum-4-3-3-2-ignores-client-sum',
    clause: 'sum',
    stored: null,
    input: {
      unitValueId: 2,
      targetMode: 'BY_UNIT',
      targetValue: 99,
      units: [
        { orgUnitId: 1, unitTarget: 4 },
        { orgUnitId: 2, unitTarget: 3 },
        { orgUnitId: 3, unitTarget: 3 },
        { orgUnitId: 4, unitTarget: 2 },
      ],
    },
    expectedErrors: [],
    expectedState: { targetMode: 'BY_UNIT', targetValue: 12 },
    expectedCoercions: [],
  },
  {
    id: 'sum-usd-decimals-exact',
    clause: 'sum',
    stored: null,
    input: {
      unitValueId: 5,
      targetMode: 'BY_UNIT',
      units: [
        { orgUnitId: 1, unitTarget: 0.1 },
        { orgUnitId: 2, unitTarget: 0.2 },
      ],
    },
    expectedErrors: [],
    expectedState: { targetValue: 0.3 },
    expectedCoercions: [],
  },
  {
    id: 'sum-skips-missing-unit-target',
    clause: 'sum',
    stored: null,
    input: {
      unitValueId: 2,
      targetMode: 'BY_UNIT',
      units: [
        { orgUnitId: 1, unitTarget: 4 },
        { orgUnitId: 2, unitTarget: null },
      ],
    },
    expectedErrors: [],
    expectedState: { targetValue: 4 },
    expectedCoercions: [],
  },
  {
    id: 'sum-all-missing-is-null',
    clause: 'sum',
    stored: null,
    input: {
      unitValueId: 2,
      targetMode: 'BY_UNIT',
      units: [
        { orgUnitId: 1, unitTarget: null },
        { orgUnitId: 2, unitTarget: null },
      ],
    },
    expectedErrors: [],
    expectedState: { targetValue: null },
    expectedCoercions: [],
  },
  {
    id: 'organization-discards-unit-targets',
    clause: 'sum',
    stored: null,
    input: {
      unitValueId: 2,
      targetMode: 'ORGANIZATION',
      targetValue: 12,
      units: [
        { orgUnitId: 1, unitTarget: 4 },
        { orgUnitId: 2, unitTarget: 3 },
      ],
    },
    expectedErrors: [],
    expectedState: {
      targetValue: 12,
      units: [
        { orgUnitId: 1, unitTarget: null },
        { orgUnitId: 2, unitTarget: null },
      ],
    },
    expectedCoercions: [],
  },
  // Coercion of stored values (JD-15, JD-23)
  {
    id: 'coerce-smt-yes-to-no-on-level-change',
    clause: 'coercion',
    stored: state({ levelValueId: 15, presentToSmt: true }),
    input: { levelValueId: 16 },
    expectedErrors: [],
    expectedState: { levelValueId: 16, presentToSmt: false },
    expectedCoercions: ['presentToSmt'],
  },
  {
    id: 'coerce-smt-resent-yes-with-new-level',
    clause: 'coercion',
    stored: state({ levelValueId: 15, presentToSmt: true }),
    input: { levelValueId: 17, presentToSmt: true },
    expectedErrors: [],
    expectedState: { presentToSmt: false },
    expectedCoercions: ['presentToSmt'],
  },
  {
    id: 'coerce-unset-smt-stays-unset',
    clause: 'coercion',
    stored: state({ levelValueId: 15, presentToSmt: null }),
    input: { levelValueId: 16 },
    expectedErrors: [],
    expectedState: { presentToSmt: null },
    expectedCoercions: [],
  },
  {
    id: 'coerce-smt-no-stays-no',
    clause: 'coercion',
    stored: state({ levelValueId: 15, presentToSmt: false }),
    input: { levelValueId: 16 },
    expectedErrors: [],
    expectedState: { presentToSmt: false },
    expectedCoercions: [],
  },
  {
    id: 'keep-smt-yes-when-level-still-allows',
    clause: 'coercion',
    stored: state({ levelValueId: 15, presentToSmt: true }),
    input: { directionValueId: 8 },
    expectedErrors: [],
    expectedState: { presentToSmt: true },
    expectedCoercions: [],
  },
  {
    id: 'coerce-by-unit-to-org-when-unit-of-measure-changes',
    clause: 'coercion',
    stored: state({
      unitValueId: 2,
      targetMode: 'BY_UNIT',
      targetValue: '12.0000',
      units: [
        { orgUnitId: 1, unitTarget: '7.0000' },
        { orgUnitId: 2, unitTarget: '5.0000' },
      ],
    }),
    input: { unitValueId: 1 },
    expectedErrors: [],
    expectedState: {
      unitValueId: 1,
      targetMode: 'ORGANIZATION',
      targetValue: 12,
      units: [
        { orgUnitId: 1, unitTarget: null },
        { orgUnitId: 2, unitTarget: null },
      ],
    },
    expectedCoercions: ['targetMode'],
  },
  {
    id: 'coerce-by-unit-to-org-when-units-drop-to-one',
    clause: 'coercion',
    stored: state({
      unitValueId: 2,
      targetMode: 'BY_UNIT',
      targetValue: '12.0000',
      units: [
        { orgUnitId: 1, unitTarget: '7.0000' },
        { orgUnitId: 2, unitTarget: '5.0000' },
      ],
    }),
    input: { units: [{ orgUnitId: 1, unitTarget: 7 }] },
    expectedErrors: [],
    expectedState: {
      targetMode: 'ORGANIZATION',
      targetValue: 7,
      units: [{ orgUnitId: 1, unitTarget: null }],
    },
    expectedCoercions: ['targetMode'],
  },
  {
    id: 'coerce-resent-by-unit-is-not-a-set',
    clause: 'coercion',
    stored: state({
      unitValueId: 2,
      targetMode: 'BY_UNIT',
      targetValue: '4.0000',
      units: [{ orgUnitId: 1, unitTarget: '4.0000' }],
    }),
    input: { targetMode: 'BY_UNIT' },
    expectedErrors: [],
    expectedState: { targetMode: 'ORGANIZATION', targetValue: 4 },
    expectedCoercions: ['targetMode'],
  },
  {
    id: 'set-by-unit-different-from-stored-is-rejected',
    clause: 'coercion',
    stored: state({
      unitValueId: 1,
      targetMode: 'ORGANIZATION',
      targetValue: '50.0000',
    }),
    input: {
      targetMode: 'BY_UNIT',
      units: [
        { orgUnitId: 1, unitTarget: 1 },
        { orgUnitId: 2, unitTarget: 2 },
      ],
    },
    expectedErrors: [{ field: 'targetMode', rule: 'by_unit_not_allowed' }],
    expectedState: {},
    expectedCoercions: [],
  },
  {
    id: 'set-smt-yes-different-from-stored-is-rejected',
    clause: 'coercion',
    stored: state({ levelValueId: 16, presentToSmt: false }),
    input: { presentToSmt: true },
    expectedErrors: [{ field: 'presentToSmt', rule: 'smt_not_allowed' }],
    expectedState: {},
    expectedCoercions: [],
  },
  {
    id: 'stored-organization-target-kept-as-sent',
    clause: 'coercion',
    stored: state({ unitValueId: 2, targetValue: '12.0000' }),
    input: {},
    expectedErrors: [],
    expectedState: { targetValue: '12.0000', targetMode: 'ORGANIZATION' },
    expectedCoercions: [],
  },
];

const mode = (
  id: string,
  clause: string,
  metadata: KpiModeCase['metadata'],
  unitCount: number,
  expected: boolean,
): KpiModeCase => ({ id, clause, metadata, unitCount, expected });

const MODE: KpiModeCase[] = [
  mode('flag-true-0-units', 'mode', { allows_unit_targets: true }, 0, false),
  mode('flag-true-1-unit', 'mode', { allows_unit_targets: true }, 1, false),
  mode('flag-true-2-units', 'mode', { allows_unit_targets: true }, 2, true),
  mode('flag-true-5-units', 'mode', { allows_unit_targets: true }, 5, true),
  mode('flag-false-1-unit', 'mode', { allows_unit_targets: false }, 1, false),
  mode('flag-false-2-units', 'mode', { allows_unit_targets: false }, 2, false),
  mode('flag-null-2-units', 'mode', { allows_unit_targets: null }, 2, false),
  mode('flag-absent-2-units', 'mode', {}, 2, false),
  mode('no-unit-of-measure-2-units', 'mode', null, 2, false),
  mode('seeded-percentage-2-units', 'mode', KPI_VALUES[1].metadata, 2, false),
  mode('seeded-count-2-units', 'mode', KPI_VALUES[2].metadata, 2, true),
  mode('seeded-days-2-units', 'mode', KPI_VALUES[3].metadata, 2, true),
  mode('seeded-score-2-units', 'mode', KPI_VALUES[4].metadata, 2, false),
  mode('seeded-usd-2-units', 'mode', KPI_VALUES[5].metadata, 2, true),
  mode('seeded-ratio-2-units', 'mode', KPI_VALUES[6].metadata, 2, false),
  mode('seeded-yesno-2-units', 'mode', KPI_VALUES[7].metadata, 2, false),
  mode('seeded-count-1-unit', 'mode', KPI_VALUES[2].metadata, 1, false),
];

/** A year with every completeness item satisfied. */
const complete = (
  over: Partial<KpiCompletenessState> = {},
): KpiCompletenessState => ({
  ...state({
    unitValueId: 2,
    directionValueId: 8,
    frequencyValueId: 12,
    levelValueId: 15,
    targetValue: 12,
    presentToSmt: false,
    units: [{ orgUnitId: 10, unitTarget: null }],
  }),
  objectiveId: 1,
  baseline: '5',
  ownerCount: 1,
  custodianCount: 1,
  unitsOutsideStructure: [],
  ...over,
});

const missing = (
  id: string,
  over: Partial<KpiCompletenessState>,
  expected: KpiCompletenessItem[],
): KpiCompletenessCase => ({
  id,
  clause: 'completeness',
  state: complete(over),
  expected,
});

const COMPLETENESS: KpiCompletenessCase[] = [
  missing('complete', {}, []),
  missing('objective', { objectiveId: null }, [{ key: 'objective' }]),
  missing('unit-of-measure', { unitValueId: null }, [
    { key: 'unit_of_measure' },
  ]),
  missing('baseline-null', { baseline: null }, [{ key: 'baseline' }]),
  missing('baseline-empty', { baseline: '' }, [{ key: 'baseline' }]),
  missing('baseline-blank', { baseline: '   ' }, [{ key: 'baseline' }]),
  missing('baseline-TBD', { baseline: 'TBD' }, [{ key: 'baseline' }]),
  missing('baseline-tbd', { baseline: 'tbd' }, [{ key: 'baseline' }]),
  missing('baseline-padded-Tbd', { baseline: ' Tbd ' }, [{ key: 'baseline' }]),
  missing('baseline-zero-is-present', { baseline: '0' }, []),
  missing('baseline-TBD-prefix-is-present', { baseline: 'TBD in Q3' }, []),
  missing('target-null', { targetValue: null }, [{ key: 'target' }]),
  missing('target-zero-is-present', { targetValue: 0 }, []),
  missing('target-string-zero-is-present', { targetValue: '0.0000' }, []),
  missing('direction', { directionValueId: null }, [{ key: 'direction' }]),
  missing('frequency', { frequencyValueId: null }, [{ key: 'frequency' }]),
  missing('owner', { ownerCount: 0 }, [{ key: 'owner' }]),
  missing('custodian', { custodianCount: 0 }, [{ key: 'custodian' }]),
  missing('level', { levelValueId: null }, [{ key: 'level' }]),
  missing('smt-unset', { presentToSmt: null }, [{ key: 'smt' }]),
  missing('smt-no-is-set', { presentToSmt: false }, []),
  missing('smt-yes-is-set', { presentToSmt: true }, []),
  missing('no-contributing-unit', { units: [] }, [
    { key: 'contributing_unit' },
  ]),
  missing('one-unit-outside-structure', { unitsOutsideStructure: [10] }, [
    { key: 'unit_not_in_structure', orgUnitId: 10 },
  ]),
  missing('two-units-outside-structure', { unitsOutsideStructure: [10, 11] }, [
    { key: 'unit_not_in_structure', orgUnitId: 10 },
    { key: 'unit_not_in_structure', orgUnitId: 11 },
  ]),
  // By unit: no year target item, one counted item when any unit lacks a target
  missing(
    'by-unit-target-missing-for-1-unit',
    {
      targetMode: 'BY_UNIT',
      targetValue: 7,
      units: [
        { orgUnitId: 10, unitTarget: 4 },
        { orgUnitId: 11, unitTarget: 3 },
        { orgUnitId: 12, unitTarget: null },
      ],
    },
    [{ key: 'unit_target', count: 1, orgUnitIds: [12] }],
  ),
  missing(
    'by-unit-target-missing-for-2-units',
    {
      targetMode: 'BY_UNIT',
      targetValue: null,
      units: [
        { orgUnitId: 10, unitTarget: null },
        { orgUnitId: 11, unitTarget: null },
      ],
    },
    [{ key: 'unit_target', count: 2, orgUnitIds: [10, 11] }],
  ),
  missing(
    'by-unit-target-missing-for-3-units',
    {
      targetMode: 'BY_UNIT',
      targetValue: 4,
      units: [
        { orgUnitId: 10, unitTarget: 4 },
        { orgUnitId: 11, unitTarget: null },
        { orgUnitId: 12, unitTarget: '' },
        { orgUnitId: 13, unitTarget: null },
      ],
    },
    [{ key: 'unit_target', count: 3, orgUnitIds: [11, 12, 13] }],
  ),
  missing(
    'by-unit-all-targets-present',
    {
      targetMode: 'BY_UNIT',
      targetValue: 7,
      units: [
        { orgUnitId: 10, unitTarget: 4 },
        { orgUnitId: 11, unitTarget: 3 },
      ],
    },
    [],
  ),
  missing(
    'by-unit-zero-unit-target-is-present',
    {
      targetMode: 'BY_UNIT',
      targetValue: 0,
      units: [
        { orgUnitId: 10, unitTarget: 0 },
        { orgUnitId: 11, unitTarget: '0.0000' },
      ],
    },
    [],
  ),
  missing(
    'by-unit-no-units-only-contributing-unit-item',
    { targetMode: 'BY_UNIT', targetValue: null, units: [] },
    [{ key: 'contributing_unit' }],
  ),
  // Order of the whole list
  {
    id: 'everything-missing-in-spec-order',
    clause: 'completeness',
    state: {
      ...state(),
      objectiveId: null,
      baseline: 'TBD',
      ownerCount: 0,
      custodianCount: 0,
      unitsOutsideStructure: [77],
    },
    expected: [
      { key: 'objective' },
      { key: 'unit_of_measure' },
      { key: 'baseline' },
      { key: 'target' },
      { key: 'direction' },
      { key: 'frequency' },
      { key: 'owner' },
      { key: 'custodian' },
      { key: 'level' },
      { key: 'smt' },
      { key: 'contributing_unit' },
      { key: 'unit_not_in_structure', orgUnitId: 77 },
    ],
  },
  {
    id: 'by-unit-everything-missing-in-spec-order',
    clause: 'completeness',
    state: {
      ...state({
        targetMode: 'BY_UNIT',
        units: [
          { orgUnitId: 10, unitTarget: null },
          { orgUnitId: 11, unitTarget: null },
        ],
      }),
      objectiveId: null,
      baseline: null,
      ownerCount: 0,
      custodianCount: 0,
      unitsOutsideStructure: [11],
    },
    expected: [
      { key: 'objective' },
      { key: 'unit_of_measure' },
      { key: 'baseline' },
      { key: 'unit_target', count: 2, orgUnitIds: [10, 11] },
      { key: 'direction' },
      { key: 'frequency' },
      { key: 'owner' },
      { key: 'custodian' },
      { key: 'level' },
      { key: 'smt' },
      { key: 'unit_not_in_structure', orgUnitId: 11 },
    ],
  },
];

export const KPI_RULE_CASES = {
  values: KPI_VALUES,
  validation: VALIDATION,
  resolve: RESOLVE,
  mode: MODE,
  completeness: COMPLETENESS,
};
