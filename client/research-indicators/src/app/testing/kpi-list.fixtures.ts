import { KpiCards, KpiListRow, KpiUnitView, KpiValueView, KpiYearView } from '@shared/interfaces/institutional-kpis.interface';
import { FrameworkView } from '@shared/interfaces/strategy-framework.interface';

// @akili-spec institutional-performance/institutional-indicators T-15 — shared fixtures of the KPI list specs.
// Rows are built from named parts, so a filter fixture can make rows differ on one field at a time.

export const KPI_LEVEL_STRATEGIC: KpiValueView = {
  id: 11,
  listKey: 'kpi.level',
  code: 'STRATEGIC',
  label: 'Strategic',
  isActive: true,
  metadata: { allows_smt: true }
};
export const KPI_LEVEL_TACTICAL: KpiValueView = {
  id: 12,
  listKey: 'kpi.level',
  code: 'TACTICAL',
  label: 'Tactical',
  isActive: true,
  metadata: { allows_smt: false }
};
export const KPI_UNIT_PERCENT: KpiValueView = {
  id: 21,
  listKey: 'kpi.unit_of_measure',
  code: 'PERCENT',
  label: 'Percent',
  isActive: true,
  metadata: { value_type: 'percent' }
};
export const KPI_UNIT_YES_NO: KpiValueView = {
  id: 22,
  listKey: 'kpi.unit_of_measure',
  code: 'YES_NO',
  label: 'Yes/No',
  isActive: true,
  metadata: { value_type: 'boolean' }
};

export const orgUnit = (orgUnitId: number, name: string, acronym: string | null = null, unitTarget: number | null = null): KpiUnitView => ({
  orgUnitId,
  code: null,
  name,
  acronym,
  inYearStructure: true,
  unitTarget
});

let nextId = 1;

/** A complete, not-SMT, organization-target row unless overridden. */
export const kpiRow = (overrides: Partial<KpiListRow> & { code: string }): KpiListRow => {
  const id = nextId++;
  return {
    id,
    kpiId: id,
    number: Number(overrides.code.replace(/\D/g, '')) || id,
    statement: `Statement of ${overrides.code}`,
    indicator: { id: 101, code: '1.1', name: 'Indicator one' },
    objective: null,
    unit: KPI_UNIT_PERCENT,
    level: KPI_LEVEL_STRATEGIC,
    targetMode: 'ORGANIZATION',
    targetValue: 10,
    presentToSmt: false,
    jointReporting: false,
    owners: [],
    custodians: [],
    units: [],
    completeness: [],
    status: 'DRAFT',
    ...overrides
  };
};

export const emptyCards: KpiCards = {
  kpisDefined: { count: 0, indicatorsWithKpis: 0, indicatorsWithoutKpis: 0 },
  kpisToSmt: { count: 0, indicatorsWithKpisNoneSelected: 0 },
  requiredDataMissing: { itemCount: 0, kpisAffected: 0 }
};

export const yearView = (year: number, deadline: string | null, rows: KpiListRow[] = [], overrides: Partial<KpiYearView> = {}): KpiYearView => ({
  year,
  deadline,
  rows,
  cards: emptyCards,
  indicatorSmt: [],
  ...overrides
});

/** Area 1 (PA) > dimension (DIM) > two indicators; area 2 > dimension > one indicator. */
export const FRAMEWORK_VIEW: FrameworkView = {
  portfolioId: 2,
  configured: true,
  levels: [
    { id: 1, depth: 1, name: 'Performance area', pluralName: 'Performance areas', shortLabel: 'PA', isIndicatorLevel: false },
    { id: 2, depth: 2, name: 'Dimension', pluralName: 'Dimensions', shortLabel: 'DIM', isIndicatorLevel: false },
    { id: 3, depth: 3, name: 'Indicator', pluralName: 'Indicators', shortLabel: 'IND', isIndicatorLevel: true }
  ],
  elements: [
    { id: 1, levelId: 1, depth: 1, code: 'PA1', name: 'Area one', description: null, parentId: null, descendantCounts: {} },
    { id: 2, levelId: 1, depth: 1, code: 'PA2', name: 'Area two', description: null, parentId: null, descendantCounts: {} },
    { id: 11, levelId: 2, depth: 2, code: '1.A', name: 'Dimension A', description: null, parentId: 1, descendantCounts: {} },
    { id: 12, levelId: 2, depth: 2, code: '2.A', name: 'Dimension B', description: null, parentId: 2, descendantCounts: {} },
    { id: 101, levelId: 3, depth: 3, code: '1.1', name: 'Indicator one', description: null, parentId: 11, descendantCounts: {} },
    { id: 102, levelId: 3, depth: 3, code: '1.2', name: 'Indicator two', description: null, parentId: 11, descendantCounts: {} },
    { id: 110, levelId: 3, depth: 3, code: '1.10', name: 'Indicator ten', description: null, parentId: 11, descendantCounts: {} },
    { id: 201, levelId: 3, depth: 3, code: '2.1', name: 'Indicator twenty-one', description: null, parentId: 12, descendantCounts: {} }
  ]
};
