import { HomeRow, HomeRowUnit, ReportChipStatus } from '@shared/interfaces/kpi-reporting.interface';
import {
  EMPTY_HOME_FILTERS,
  areaOptions,
  dimensionOptions,
  filterHomeRows,
  normalizeDeadline,
  rowMatchesStatus,
  selectorOptions,
  sortHomeRows
} from './report-home.util';

// @akili-spec institutional-performance/kpi-reporting T-14 — R-RPT-012 filter semantics and sort (pure logic).

const chip = (id: number, status: ReportChipStatus): HomeRowUnit => ({ id, acronym: `U${id}`, name: `Unit ${id}`, status, isMine: false });

const row = (code: string, over: Partial<HomeRow> = {}): HomeRow =>
  ({
    value: null,
    methodLine: '',
    percentOfTarget: null,
    targetSet: false,
    reachingTarget: false,
    submitted: 0,
    total: 1,
    partial: true,
    completenessChip: '',
    draft: 0,
    notStarted: 1,
    kpiYearId: 1,
    kpiId: 1,
    code,
    statement: `Statement of ${code}`,
    area: { id: 1, code: 'A1', name: 'Area one' },
    dimension: { id: 1, code: 'D1', name: 'Dimension one' },
    indicator: { id: 1, code: 'I1', name: 'Indicator one' },
    unitOfMeasure: null,
    targetMode: 'ORGANIZATION',
    targetValue: null,
    units: [chip(1, 'NOT_STARTED')],
    unitStatus: null,
    ...over
  }) as HomeRow;

describe('report-home.util (T-14)', () => {
  const mixed = row('KPI-3', { units: [chip(1, 'SUBMITTED'), chip(2, 'DRAFT'), chip(3, 'NOT_STARTED')] });

  it('all departments: matches when ANY unit has the status, not when every unit does', () => {
    expect(rowMatchesStatus(mixed, 'DRAFT', null)).toBe(true);
    expect(rowMatchesStatus(mixed, 'SUBMITTED', null)).toBe(true);
    expect(rowMatchesStatus(row('x', { units: [chip(1, 'DRAFT'), chip(2, 'DRAFT')] }), 'SUBMITTED', null)).toBe(false);
  });

  it('one unit: matches that unit status only', () => {
    expect(rowMatchesStatus({ ...mixed, unitStatus: 'DRAFT' }, 'DRAFT', 2)).toBe(true);
    expect(rowMatchesStatus({ ...mixed, unitStatus: 'DRAFT' }, 'SUBMITTED', 2)).toBe(false);
  });

  it('compares area and dimension by id, not by label', () => {
    const a = row('A', { area: { id: 1, code: 'X', name: 'Same label' } });
    const b = row('B', { area: { id: 2, code: 'X', name: 'Same label' } });
    expect(filterHomeRows([a, b], { ...EMPTY_HOME_FILTERS, areaId: 2 }, null).map(r => r.code)).toEqual(['B']);
  });

  it('lists distinct areas and the dimensions of the chosen area only', () => {
    const rows = [
      row('A', { area: { id: 1, code: 'A1', name: 'One' }, dimension: { id: 5, code: 'D1', name: 'Five' } }),
      row('B', { area: { id: 2, code: 'A2', name: 'Two' }, dimension: { id: 6, code: 'D2', name: 'Six' } }),
      row('C', { area: { id: 2, code: 'A2', name: 'Two' }, dimension: { id: 6, code: 'D2', name: 'Six' } })
    ];
    expect(areaOptions(rows).map(o => o.value)).toEqual([1, 2]);
    expect(dimensionOptions(rows, 2).map(o => o.value)).toEqual([6]);
    expect(dimensionOptions(rows, null).map(o => o.value)).toEqual([5, 6]);
  });

  it('sorts codes naturally and puts empty values last in both directions', () => {
    const rows = [row('KPI-10', { targetValue: 5 }), row('KPI-2', { targetValue: null }), row('KPI-1', { targetValue: 9 })];
    expect(sortHomeRows(rows, { field: 'kpi', order: 1 }).map(r => r.code)).toEqual(['KPI-1', 'KPI-2', 'KPI-10']);
    expect(sortHomeRows(rows, { field: 'target', order: 1 }).map(r => r.code)).toEqual(['KPI-10', 'KPI-1', 'KPI-2']);
    expect(sortHomeRows(rows, { field: 'target', order: -1 }).map(r => r.code)).toEqual(['KPI-1', 'KPI-10', 'KPI-2']);
    expect(sortHomeRows(rows, null)).toBe(rows);
  });

  it('puts All first, then my units marked, then the rest', () => {
    const units = [
      { id: 3, acronym: 'DT', name: 'Digital', isMine: false },
      { id: 1, acronym: null, name: 'Business Office', isMine: true }
    ];
    expect(selectorOptions(units)).toEqual([
      { value: 0, label: 'All departments and units' },
      { value: 1, label: 'Business Office – my department' },
      { value: 3, label: 'DT' }
    ]);
  });
});

describe('normalizeDeadline (subtitle and tile deadline text)', () => {
  it.each([
    ['end of February 2027', 'end of February 2027'],
    ['deadline end of February 2027 (to be confirmed)', 'end of February 2027 (to be confirmed)'],
    ['Deadline: 28 Feb', '28 Feb'],
    ['  DEADLINE   soon ', 'soon'],
    ['deadlines are rolling', 'deadlines are rolling'],
    ['   ', ''],
    ['', ''],
    [null, ''],
    [undefined, '']
  ])('%p -> %p', (input, expected) => {
    expect(normalizeDeadline(input)).toBe(expected);
  });
});
