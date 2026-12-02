import { KpiChangeEntry, KpiUnitOption } from '@shared/interfaces/institutional-kpis.interface';

// @akili-spec institutional-performance/institutional-indicators T-17 — shared fixtures of the unit picker, Browse and History specs.
// The structure has THREE levels: a one-level fixture cannot show that a parent leaves its children alone (child and
// grandchild would both be missing from the test).

const unit = (id: number, code: string, name: string, parentId: number | null, acronym: string | null = null): KpiUnitOption => ({
  id,
  code,
  name,
  acronym,
  level: parentId === null ? 'Alliance' : 'Unit',
  levelCode: parentId === null ? 'L1' : 'L2',
  parentId
});

/**
 * 10 Alliance
 * ├─ 20 Africa
 * │   ├─ 30 Kenya office
 * │   └─ 31 Ethiopia office
 * └─ 21 Americas
 * 11 Legal Office (a second root)
 */
export const UNIT_TREE: KpiUnitOption[] = [
  unit(10, 'ALL', 'Alliance', null, 'ALL'),
  unit(20, 'AFR', 'Africa', 10),
  unit(21, 'AME', 'Americas', 10),
  unit(30, 'KEN', 'Kenya office', 20),
  unit(31, 'ETH', 'Ethiopia office', 20),
  unit(11, 'LEG', 'Legal Office', null)
];

export const historyEntry = (overrides: Partial<KpiChangeEntry> & Pick<KpiChangeEntry, 'id'>): KpiChangeEntry => ({
  kpiId: 7,
  code: 'KPI-007',
  action: 'update',
  by: 'Ana Perez',
  at: '2026-11-30T10:00:00.000Z',
  changes: {},
  ...overrides
});
