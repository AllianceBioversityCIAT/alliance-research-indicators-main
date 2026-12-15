import { HomeRow, ReportChipStatus, SelectorUnit } from '@shared/interfaces/kpi-reporting.interface';
import { naturalCompare } from '@shared/utils/natural-compare.util';

// @akili-spec institutional-performance/kpi-reporting T-14 — R-RPT-012 filters, sort and selector options.
// Pure logic over the R1 rows: no Angular, no number computed (R-RPT-010). Filters compare ids and status values, never labels.

export const HOME_PAGE_SIZE = 20;

export type HomeStatusFilter = 'any' | ReportChipStatus;

export interface HomeFilters {
  search: string;
  areaId: number | null;
  dimensionId: number | null;
  status: HomeStatusFilter;
}

export const EMPTY_HOME_FILTERS: HomeFilters = { search: '', areaId: null, dimensionId: null, status: 'any' };

export type HomeSortField = 'kpi' | 'indicator' | 'target' | 'value';

export interface HomeSort {
  field: HomeSortField;
  /** 1 ascending, -1 descending. */
  order: 1 | -1;
}

export interface HomeOption<T> {
  label: string;
  value: T;
}

/**
 * The stored deadline text may already start with the word "deadline" ("deadline end of February 2027 (to be confirmed)").
 * Returns the text without that leading word (whole word, case-insensitive; "deadlines…" is kept), or '' when nothing is set.
 */
export const normalizeDeadline = (deadline: string | null | undefined): string => (deadline ?? '').trim().replace(/^deadline\b[\s:,-]*/i, '').trim();

export const hasActiveHomeFilters = (filters: HomeFilters): boolean =>
  filters.search.trim() !== '' || filters.areaId !== null || filters.dimensionId !== null || filters.status !== 'any';

const searchText = (row: HomeRow): string =>
  [row.code, row.statement, row.indicator.code, row.indicator.name, row.dimension?.code ?? '', row.dimension?.name ?? ''].join('\n').toLowerCase();

/**
 * R-RPT-012 status semantics. One unit selected (`selectedUnitId` set): the row matches when THAT unit has the status.
 * All departments: a row matches when ANY of its units has the status.
 */
export function rowMatchesStatus(row: HomeRow, status: HomeStatusFilter, selectedUnitId: number | null): boolean {
  if (status === 'any') return true;
  if (selectedUnitId !== null) return (row.unitStatus ?? row.units.find(unit => unit.id === selectedUnitId)?.status) === status;
  return row.units.some(unit => unit.status === status);
}

export function filterHomeRows(rows: HomeRow[], filters: HomeFilters, selectedUnitId: number | null): HomeRow[] {
  const term = filters.search.trim().toLowerCase();
  return rows.filter(
    row =>
      (term === '' || searchText(row).includes(term)) &&
      (filters.areaId === null || row.area?.id === filters.areaId) &&
      (filters.dimensionId === null || row.dimension?.id === filters.dimensionId) &&
      rowMatchesStatus(row, filters.status, selectedUnitId)
  );
}

const distinct = (refs: ({ id: number; code: string; name: string } | null)[]): HomeOption<number>[] => {
  const byId = new Map<number, HomeOption<number>>();
  for (const ref of refs) if (ref && !byId.has(ref.id)) byId.set(ref.id, { value: ref.id, label: `${ref.code} ${ref.name}` });
  return [...byId.values()].sort((a, b) => naturalCompare(a.label, b.label));
};

export const areaOptions = (rows: HomeRow[]): HomeOption<number>[] => distinct(rows.map(row => row.area));

/** R-RPT-012: the dimension list is limited to the selected performance area. */
export const dimensionOptions = (rows: HomeRow[], areaId: number | null): HomeOption<number>[] =>
  distinct(rows.filter(row => areaId === null || row.area?.id === areaId).map(row => row.dimension));

const sortKey = (row: HomeRow, field: HomeSortField): string | number | null => {
  switch (field) {
    case 'kpi':
      return row.code;
    case 'indicator':
      return `${row.dimension?.name ?? ''} ${row.indicator.name}`.trim();
    case 'target':
      return row.targetValue;
    case 'value':
      return row.value;
  }
};

/** Natural order on text, numeric on numbers, empty values last in both directions. */
export function sortHomeRows(rows: HomeRow[], sort: HomeSort | null): HomeRow[] {
  if (!sort) return rows;
  return [...rows].sort((left, right) => {
    const a = sortKey(left, sort.field);
    const b = sortKey(right, sort.field);
    if (a === null && b === null) return 0;
    if (a === null) return 1;
    if (b === null) return -1;
    const order = typeof a === 'number' && typeof b === 'number' ? a - b : naturalCompare(String(a), String(b));
    return order * sort.order;
  });
}

export const unitLabel = (unit: { acronym: string | null; name: string }): string => unit.acronym || unit.name;

/** Selector order: All, then the user's units ("– my department"), then the rest. The server already lists mine first. */
export function selectorOptions(units: SelectorUnit[]): HomeOption<number>[] {
  const mine = units.filter(unit => unit.isMine);
  const rest = units.filter(unit => !unit.isMine);
  return [
    { value: 0, label: 'All departments and units' },
    ...mine.map(unit => ({ value: unit.id, label: `${unitLabel(unit)} – my department` })),
    ...rest.map(unit => ({ value: unit.id, label: unitLabel(unit) }))
  ];
}

export const STATUS_TEXT: Record<ReportChipStatus, string> = { NOT_STARTED: 'Not started', DRAFT: 'Draft', SUBMITTED: 'Submitted' };

/** "Oct 22, 2026" from an ISO instant; empty when unparseable. */
export function homeDate(iso: string | null | undefined): string {
  if (!iso) return '';
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric', timeZone: 'UTC' });
}
