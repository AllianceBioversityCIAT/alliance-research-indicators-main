import { ControlListValue } from '@shared/interfaces/control-lists.interface';
import { KpiPersonView, KpiUnitOption, KpiUnitView, KpiValueView, KpiYearDetail } from '@shared/interfaces/institutional-kpis.interface';
import { FrameworkObjective } from '@shared/interfaces/strategy-framework.interface';

// @akili-spec institutional-performance/institutional-indicators T-16 — shared fixtures of the KPI editor specs.
// Control-list values carry the metadata the rules read; `renameValues` changes every label and code (K-005).

type Meta = ControlListValue['metadata'];

export const listValue = (id: number, value: string, metadata: Meta, isActive = true): ControlListValue => ({
  id,
  listId: 1,
  code: `CODE-${id}`,
  value,
  description: null,
  displayOrder: id,
  isActive,
  inUse: 0,
  appliesTo: [],
  appliesToAll: true,
  metadata
});

export const PERCENT_META: Meta = { value_type: 'percent', min: 0, max: 100, decimals: 1, allows_unit_targets: false };
export const COUNT_META: Meta = { value_type: 'integer', min: 0, max: null, decimals: 0, allows_unit_targets: true };
export const YES_NO_META: Meta = { value_type: 'boolean', min: null, max: null, decimals: 0, allows_unit_targets: false };

export const UNIT_VALUES: ControlListValue[] = [
  listValue(21, 'Percentage (%)', PERCENT_META),
  listValue(22, 'Count', COUNT_META),
  listValue(23, 'Yes/No', YES_NO_META),
  listValue(24, 'Retired unit', COUNT_META, false),
  listValue(25, 'Unit without metadata', {})
];
export const LEVEL_VALUES: ControlListValue[] = [
  listValue(11, 'Strategic', { allows_smt: true, hint: 'Institutional direction, followed by the SMT.' }),
  listValue(12, 'Tactical', { allows_smt: false, hint: 'Tactical hint' }),
  listValue(13, 'Level without flag', { hint: 'no flag' })
];
export const DIRECTION_VALUES: ControlListValue[] = [listValue(31, 'Increase', { is_range: false }), listValue(32, 'Decrease', { is_range: false })];
export const FREQUENCY_VALUES: ControlListValue[] = [listValue(41, 'Annual', { periods_per_year: 1 }), listValue(42, 'Quarterly', { periods_per_year: 4 })];

export const LISTS_BY_KEY: Record<string, ControlListValue[]> = {
  'kpi.unit_of_measure': UNIT_VALUES,
  'kpi.level': LEVEL_VALUES,
  'kpi.direction': DIRECTION_VALUES,
  'kpi.measurement_frequency': FREQUENCY_VALUES
};

/** Every label and code changed, metadata untouched: the editor must behave the same (K-005, R-KPI-008). */
export const renameValues = (lists: Record<string, ControlListValue[]>): Record<string, ControlListValue[]> =>
  Object.fromEntries(
    Object.entries(lists).map(([key, values]) => [key, values.map(value => ({ ...value, value: `Renamed ${value.id}`, code: `ZZ-${value.id + 900}` }))])
  );

export const asView = (listKey: string, value: ControlListValue): KpiValueView => ({
  id: value.id,
  listKey,
  code: value.code,
  label: value.value,
  isActive: value.isActive,
  metadata: value.metadata
});

export const UNIT_COUNT_VIEW = asView('kpi.unit_of_measure', UNIT_VALUES[1]);
export const UNIT_PERCENT_VIEW = asView('kpi.unit_of_measure', UNIT_VALUES[0]);
export const UNIT_RETIRED_VIEW = asView('kpi.unit_of_measure', UNIT_VALUES[3]);
export const LEVEL_STRATEGIC_VIEW = asView('kpi.level', LEVEL_VALUES[0]);
export const LEVEL_TACTICAL_VIEW = asView('kpi.level', LEVEL_VALUES[1]);
export const DIRECTION_VIEW = asView('kpi.direction', DIRECTION_VALUES[0]);
export const FREQUENCY_VIEW = asView('kpi.measurement_frequency', FREQUENCY_VALUES[0]);

export const person = (carnet: string, name: string, isActive = true): KpiPersonView => ({ carnet, name, email: `${carnet}@example.org`, isActive });

export const unitView = (orgUnitId: number, name: string, unitTarget: number | null = null, inYearStructure = true): KpiUnitView => ({
  orgUnitId,
  code: null,
  name,
  acronym: null,
  inYearStructure,
  unitTarget
});

export const ORG_UNITS: KpiUnitOption[] = [
  { id: 1, code: 'AFR', name: 'Africa', acronym: null, level: 'Region', levelCode: 'REG', parentId: null },
  { id: 2, code: 'AME', name: 'Americas', acronym: null, level: 'Region', levelCode: 'REG', parentId: null },
  { id: 3, code: 'ASI', name: 'Asia', acronym: null, level: 'Region', levelCode: 'REG', parentId: null },
  { id: 4, code: 'EUR', name: 'Europe', acronym: null, level: 'Region', levelCode: 'REG', parentId: null }
];

/** Objective 501 and 503 are linked to indicator 101; 502 only to 102 (one linked: preselect); 504 to none. */
export const OBJECTIVES: FrameworkObjective[] = [
  { id: 504, portfolioId: 2, year: 2026, code: 'IOB4', statement: 'Unlinked objective', elements: [], deletable: true, blockers: [] },
  { id: 503, portfolioId: 2, year: 2026, code: 'IOB3', statement: 'Second for 1.1', elements: [{ id: 101, code: '1.1', name: 'Indicator one' }], deletable: true, blockers: [] },
  { id: 502, portfolioId: 2, year: 2026, code: 'IOB2', statement: 'Only for 1.2', elements: [{ id: 102, code: '1.2', name: 'Indicator two' }], deletable: true, blockers: [] },
  { id: 501, portfolioId: 2, year: 2026, code: 'IOB1', statement: 'First for 1.1', elements: [{ id: 101, code: '1.1', name: 'Indicator one' }], deletable: true, blockers: [] }
];

export const kpiDetail = (overrides: Partial<KpiYearDetail> = {}): KpiYearDetail => ({
  id: 7,
  kpiId: 7,
  code: 'KPI-007',
  number: 7,
  portfolioId: 2,
  year: 2026,
  indicator: { id: 101, code: '1.1', name: 'Indicator one', path: [] },
  objective: { id: 501, code: 'IOB1', statement: 'First for 1.1' },
  statement: 'Reduce the cycle time',
  calculationMethod: null,
  unit: UNIT_COUNT_VIEW,
  direction: DIRECTION_VIEW,
  frequency: FREQUENCY_VIEW,
  level: LEVEL_STRATEGIC_VIEW,
  baseline: '12',
  targetValue: 10,
  previousTarget: null,
  targetMode: 'ORGANIZATION',
  presentToSmt: false,
  jointReporting: false,
  dataSource: null,
  evidence: null,
  comments: null,
  readiness: null,
  legacyOwnerText: null,
  owners: [person('C1', 'Ana Perez')],
  custodians: [person('C2', 'Luis Gomez')],
  units: [unitView(1, 'Africa')],
  completeness: [],
  status: 'DRAFT',
  rowVersion: 3,
  lastUpdated: { by: 'Ana Perez', at: '2026-11-30T10:00:00.000Z' },
  reports: 0,
  sharedContributions: 0,
  ...overrides
});
