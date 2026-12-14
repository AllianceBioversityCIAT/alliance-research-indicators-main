import {
  FRAMEWORK_VIEW,
  KPI_LEVEL_STRATEGIC,
  KPI_LEVEL_TACTICAL,
  KPI_UNIT_PERCENT,
  KPI_UNIT_YES_NO,
  kpiRow,
  orgUnit
} from '../../../../../../testing/kpi-list.fixtures';
import { kpiDetail } from '../../../../../../testing/kpi-editor.fixtures';
import { KpiListRow, KpiYearDetail } from '@shared/interfaces/institutional-kpis.interface';
import {
  EMPTY_KPI_FILTERS,
  KpiFilters,
  applyKpiFilters,
  buildKpiFilterOptions,
  hasActiveKpiFilters,
  indicatorAccentMap,
  indicatorAreaMap,
  kpiExportColumns,
  kpiExportUnits,
  kpiLevelTone,
  kpiObjectiveText,
  kpiRowBar,
  kpiSmtText,
  kpiTargetByUnitText,
  kpiTargetText,
  kpiStatusText,
  sortKpiRows,
  toKpiExportRow
} from './kpi-list.util';

// @akili-spec institutional-performance/institutional-indicators T-15 — R-KPI-018 AC.2, AC.3; NFR-KPI-001.
// The filter fixture makes the four rows differ on ONE field at a time, so an OR would return more rows than an AND
// (a fixture where every row matches every filter cannot tell them apart).

const u1 = orgUnit(1, 'Africa', 'AFR');
const u2 = orgUnit(2, 'Americas', 'AME');
const o1 = { id: 1, code: 'OBJ-1', statement: 'first' };
const o2 = { id: 2, code: 'OBJ-2', statement: 'second' };
const person = (name: string) => ({ carnet: name, name, email: null, isActive: true });

const A = kpiRow({
  code: 'KPI-1',
  statement: 'Cycle time falls',
  indicator: { id: 101, code: '1.1', name: 'Indicator one' },
  level: KPI_LEVEL_STRATEGIC,
  units: [u1],
  objective: o1,
  presentToSmt: true,
  owners: [person('Ana Perez')]
});
const B = kpiRow({
  code: 'KPI-2',
  statement: 'Adoption grows',
  indicator: { id: 102, code: '1.2', name: 'Indicator two' },
  level: KPI_LEVEL_TACTICAL,
  units: [u2],
  objective: o2,
  presentToSmt: false,
  owners: [person('Bob Ruiz')],
  completeness: ['Owner'],
  status: 'PUBLISHED'
});
const C = kpiRow({
  code: 'KPI-3',
  statement: 'Reach expands',
  indicator: { id: 201, code: '2.1', name: 'Indicator twenty-one' },
  level: KPI_LEVEL_STRATEGIC,
  units: [u1, u2],
  objective: o1,
  presentToSmt: null,
  owners: [person('Cara Diaz')],
  status: 'PUBLISHED'
});
const D = kpiRow({
  code: 'KPI-4',
  statement: 'Quality holds',
  indicator: { id: 201, code: '2.1', name: 'Indicator twenty-one' },
  level: KPI_LEVEL_TACTICAL,
  units: [],
  objective: null,
  presentToSmt: true,
  owners: [person('Dan Soto')],
  completeness: ['Baseline', 'Owner']
});
const ROWS = [A, B, C, D];
const AREAS = indicatorAreaMap(FRAMEWORK_VIEW);
const codes = (filters: Partial<KpiFilters>) => applyKpiFilters(ROWS, { ...EMPTY_KPI_FILTERS, ...filters }, AREAS).map(row => row.code);

describe('applyKpiFilters', () => {
  it('maps every indicator to its performance area', () => {
    expect([...AREAS.entries()]).toEqual([
      [101, 1],
      [102, 1],
      [110, 1],
      [201, 2]
    ]);
  });

  it('returns every row with no filter', () => {
    expect(codes({})).toEqual(['KPI-1', 'KPI-2', 'KPI-3', 'KPI-4']);
  });

  it.each([
    ['search by KPI id', { search: 'kpi-3' }, ['KPI-3']],
    ['search by statement', { search: 'adoption' }, ['KPI-2']],
    ['search by owner name', { search: 'dan soto' }, ['KPI-4']],
    ['search by unit name', { search: 'americas' }, ['KPI-2', 'KPI-3']],
    ['search by unit acronym', { search: 'afr' }, ['KPI-1', 'KPI-3']],
    ['performance area', { areaId: 2 }, ['KPI-3', 'KPI-4']],
    ['indicator', { indicatorId: 102 }, ['KPI-2']],
    ['level', { levelId: KPI_LEVEL_STRATEGIC.id }, ['KPI-1', 'KPI-3']],
    ['department or unit', { unitId: 1 }, ['KPI-1', 'KPI-3']],
    ['objective', { objectiveId: 1 }, ['KPI-1', 'KPI-3']],
    ['SMT yes', { smt: 'yes' }, ['KPI-1', 'KPI-4']],
    ['SMT no (set to No or left unset)', { smt: 'no' }, ['KPI-2', 'KPI-3']],
    ['data complete', { data: 'complete' }, ['KPI-1', 'KPI-3']],
    ['data missing', { data: 'missing' }, ['KPI-2', 'KPI-4']],
    ['status Draft', { status: 'DRAFT' }, ['KPI-1', 'KPI-4']],
    ['status Published', { status: 'PUBLISHED' }, ['KPI-2', 'KPI-3']]
  ] as [string, Partial<KpiFilters>, string[]][])('filters alone: %s', (_name, filters, expected) => {
    expect(codes(filters)).toEqual(expected);
  });

  it('combines filters with AND, not OR', () => {
    // Strategic = {1,3}; SMT yes = {1,4}. AND is {1}; an OR would be {1,3,4}.
    expect(codes({ levelId: KPI_LEVEL_STRATEGIC.id, smt: 'yes' })).toEqual(['KPI-1']);
    // Area 2 = {3,4}; data missing = {2,4}. AND is {4}.
    expect(codes({ areaId: 2, data: 'missing' })).toEqual(['KPI-4']);
    // Three at once: unit 2 = {2,3}; objective 1 = {1,3}; strategic = {1,3} -> {3}.
    expect(codes({ unitId: 2, objectiveId: 1, levelId: KPI_LEVEL_STRATEGIC.id })).toEqual(['KPI-3']);
    // Filters that cannot all hold match nothing.
    expect(codes({ indicatorId: 101, smt: 'no' })).toEqual([]);
    // Published = {2,3}; data missing = {2,4}. AND is {2}.
    expect(codes({ status: 'PUBLISHED', data: 'missing' })).toEqual(['KPI-2']);
  });

  it('filters on the status value, not on its label (R-RPT-001)', () => {
    expect(kpiStatusText('PUBLISHED')).toBe('Published');
    expect(kpiStatusText('DRAFT')).toBe('Draft');
    // The label function folds every value that is not PUBLISHED into "Draft", so a status the client does not know has the
    // SAME label as a real Draft. A filter that reads the label would list it; one that reads the value does not.
    const unknown = kpiRow({ code: 'KPI-9', status: 'ARCHIVED' as unknown as KpiListRow['status'] });
    expect(kpiStatusText(unknown.status)).toBe('Draft');
    const rows = [...ROWS, unknown];
    expect(applyKpiFilters(rows, { ...EMPTY_KPI_FILTERS, status: 'DRAFT' }, AREAS).map(row => row.code)).toEqual(['KPI-1', 'KPI-4']);
    expect(applyKpiFilters(rows, { ...EMPTY_KPI_FILTERS, status: 'PUBLISHED' }, AREAS).map(row => row.code)).toEqual(['KPI-2', 'KPI-3']);
  });

  it('tells an active filter set from the empty one', () => {
    expect(hasActiveKpiFilters(EMPTY_KPI_FILTERS)).toBe(false);
    expect(hasActiveKpiFilters({ ...EMPTY_KPI_FILTERS, search: '  ' })).toBe(false);
    expect(hasActiveKpiFilters({ ...EMPTY_KPI_FILTERS, data: 'missing' })).toBe(true);
    expect(hasActiveKpiFilters({ ...EMPTY_KPI_FILTERS, status: 'DRAFT' })).toBe(true);
  });
});

describe('sortKpiRows', () => {
  it('orders by indicator code then KPI Id naturally: 1.2 before 1.10, KPI-9 before KPI-10', () => {
    const rows = [
      kpiRow({ code: 'KPI-10', indicator: { id: 110, code: '1.10', name: 'ten' } }),
      kpiRow({ code: 'KPI-10', indicator: { id: 102, code: '1.2', name: 'two' } }),
      kpiRow({ code: 'KPI-9', indicator: { id: 102, code: '1.2', name: 'two' } }),
      kpiRow({ code: 'KPI-2', indicator: { id: 110, code: '1.10', name: 'ten' } })
    ];
    expect(sortKpiRows(rows, null).map(row => `${row.indicator.code}/${row.code}`)).toEqual(['1.2/KPI-9', '1.2/KPI-10', '1.10/KPI-2', '1.10/KPI-10']);
  });

  it('does not mutate its input', () => {
    const input = [B, A];
    sortKpiRows(input, null);
    expect(input).toEqual([B, A]);
  });

  it('sorts by a header either way and ties back to the default order', () => {
    expect(sortKpiRows(ROWS, { field: 'status', order: 1 }).map(row => row.code)).toEqual(['KPI-1', 'KPI-4', 'KPI-2', 'KPI-3']);
    expect(sortKpiRows(ROWS, { field: 'data', order: 1 }).map(row => row.code)).toEqual(['KPI-1', 'KPI-3', 'KPI-2', 'KPI-4']);
    expect(sortKpiRows(ROWS, { field: 'data', order: -1 }).map(row => row.code)).toEqual(['KPI-4', 'KPI-2', 'KPI-1', 'KPI-3']);
    expect(sortKpiRows(ROWS, { field: 'smt', order: -1 }).map(row => row.code)).toEqual(['KPI-1', 'KPI-4', 'KPI-2', 'KPI-3']);
    expect(sortKpiRows(ROWS, { field: 'kpi', order: -1 }).map(row => row.code)).toEqual(['KPI-4', 'KPI-3', 'KPI-2', 'KPI-1']);
  });
});

describe('cell text', () => {
  it('shows the value, "by unit" or a dash; a Yes/No unit reads Yes/No from 1/0', () => {
    expect(kpiTargetText(kpiRow({ code: 'KPI-1', targetValue: 12.5 }))).toBe('12.5%');
    expect(kpiTargetText(kpiRow({ code: 'KPI-1', unit: null, targetValue: 12.5 }))).toBe('12.5');
    expect(
      kpiTargetText(kpiRow({ code: 'KPI-1', unit: { ...KPI_UNIT_PERCENT, label: 'Share', metadata: { value_type: 'decimal' } }, targetValue: 3 }))
    ).toBe('3');
    expect(kpiTargetText(kpiRow({ code: 'KPI-1', targetValue: null }))).toBe('—');
    expect(kpiTargetText(kpiRow({ code: 'KPI-1', targetMode: 'BY_UNIT', targetValue: null }))).toBe('by unit');
    expect(kpiTargetText(kpiRow({ code: 'KPI-1', unit: KPI_UNIT_YES_NO, targetValue: 1 }))).toBe('Yes');
    expect(kpiTargetText(kpiRow({ code: 'KPI-1', unit: KPI_UNIT_YES_NO, targetValue: 0 }))).toBe('No');
  });

  it('reads the SMT cell as Yes or a dash, never No, while the SMT filter and the export keep their No', () => {
    expect(kpiSmtText(A)).toBe('Yes');
    expect(kpiSmtText(B)).toBe('—');
    expect(kpiSmtText(C)).toBe('—');
    expect(toKpiExportRow(B, null, []).presentToSmt).toBe('No');
    expect(toKpiExportRow(A, null, [])['target']).toBe(String(A.targetValue));
    expect(applyKpiFilters([A, B, C], { ...EMPTY_KPI_FILTERS, smt: 'no' }, new Map()).map(row => row.code)).toEqual([B.code, C.code]);
  });

  it('tones the level by its metadata and label, amber when not set', () => {
    expect(kpiLevelTone(kpiRow({ code: 'KPI-1', level: KPI_LEVEL_STRATEGIC }))).toBe('strategic');
    expect(kpiLevelTone(kpiRow({ code: 'KPI-1', level: KPI_LEVEL_TACTICAL }))).toBe('tactical');
    expect(kpiLevelTone(kpiRow({ code: 'KPI-1', level: { ...KPI_LEVEL_TACTICAL, label: 'Operational' } }))).toBe('operational');
    expect(kpiLevelTone(kpiRow({ code: 'KPI-1', level: null }))).toBe('unset');
  });

  it('writes the objective as Obj. <n> from the trailing number of its code, the code when it has none', () => {
    const objective = (code: string) => kpiRow({ code: 'KPI-1', objective: { id: 1, code, statement: 'Text' } });
    expect(kpiObjectiveText(objective('IOB-3'))).toBe('Obj. 3');
    expect(kpiObjectiveText(objective('IOB10'))).toBe('Obj. 10');
    expect(kpiObjectiveText(objective('IOB-07'))).toBe('Obj. 7');
    expect(kpiObjectiveText(objective('Legacy'))).toBe('Legacy');
    expect(kpiObjectiveText(kpiRow({ code: 'KPI-1', objective: null }))).toBe('—');
  });

  it('picks the area accent like the Framework tree: root position in natural code order, four slots', () => {
    const accents = indicatorAccentMap(FRAMEWORK_VIEW);
    expect(accents.get(101)).toBe('var(--ac-framework-accent-1)');
    expect(accents.get(201)).toBe('var(--ac-framework-accent-2)');
    expect(indicatorAccentMap(null).size).toBe(0);
  });

  it('wraps the accent after four areas and orders areas naturally, not by input order', () => {
    const area = (id: number, code: string) => ({
      id,
      levelId: 1,
      depth: 1,
      code,
      name: code,
      description: null,
      parentId: null,
      descendantCounts: {}
    });
    const indicator = (id: number, parentId: number) => ({
      id,
      levelId: 3,
      depth: 3,
      code: `i${id}`,
      name: `i${id}`,
      description: null,
      parentId,
      descendantCounts: {}
    });
    // Input order puts "10" before "2"; natural order is 1..5 then 10 (six areas), so 10 is slot 6 -> accent 2, 5 is slot 5 -> accent 1.
    const view = {
      ...FRAMEWORK_VIEW,
      elements: [
        area(10, '10'),
        area(2, '2'),
        area(1, '1'),
        area(3, '3'),
        area(4, '4'),
        area(5, '5'),
        indicator(910, 10),
        indicator(902, 2),
        indicator(905, 5)
      ]
    };
    const accents = indicatorAccentMap(view);
    expect(accents.get(902)).toBe('var(--ac-framework-accent-2)');
    expect(accents.get(905)).toBe('var(--ac-framework-accent-1)');
    expect(accents.get(910)).toBe('var(--ac-framework-accent-2)');
  });

  it('tones any level label other than Operational as tactical when it is not Strategic', () => {
    const level = (label: string) => kpiRow({ code: 'KPI-1', level: { ...KPI_LEVEL_TACTICAL, label } });
    expect(kpiLevelTone(level('Something new'))).toBe('tactical');
    expect(kpiLevelTone(level('  OPERATIONAL '))).toBe('operational');
  });

  it('picks the left bar: missing data first, then SMT, else complete', () => {
    expect(kpiRowBar(D)).toBe('missing');
    expect(kpiRowBar(A)).toBe('smt');
    expect(kpiRowBar(C)).toBe('complete');
  });
});

describe('filter options', () => {
  it('takes areas and indicators from the framework (a KPI-less indicator is still offered) and the rest from the rows', () => {
    const options = buildKpiFilterOptions(ROWS, FRAMEWORK_VIEW);
    expect(options.areas.map(option => option.label)).toEqual(['PA1 · Area one', 'PA2 · Area two']);
    expect(options.indicators.map(option => option.label)).toEqual([
      '1.1 · Indicator one',
      '1.2 · Indicator two',
      '1.10 · Indicator ten',
      '2.1 · Indicator twenty-one'
    ]);
    expect(options.levels.map(option => option.label)).toEqual(['Strategic', 'Tactical']);
    expect(options.units.map(option => option.label)).toEqual(['Africa (AFR)', 'Americas (AME)']);
    expect(options.objectives.map(option => option.label)).toEqual(['OBJ-1', 'OBJ-2']);
  });

  it('falls back to the rows when the framework is missing', () => {
    expect(buildKpiFilterOptions(ROWS, null).indicators.map(option => option.value)).toEqual([101, 102, 201]);
  });
});

// T-16 widened KpiYearDetail to the whole K2 shape: the fixture builder fills what the export does not read.
const DETAIL: KpiYearDetail = kpiDetail({
  id: 0,
  calculationMethod: 'numerator / denominator',
  baseline: 'TBD',
  targetValue: null,
  direction: { ...KPI_LEVEL_STRATEGIC, label: 'Increase' },
  frequency: { ...KPI_LEVEL_STRATEGIC, label: 'Quarterly' },
  dataSource: 'Finance system',
  evidence: 'Signed report',
  comments: 'ODS note',
  readiness: 'Ready'
});

// Ids and names disagree on purpose: id order is Zeta, Alpha, Mid; the rule (name order) gives Alpha, Mid, Zeta.
const ZETA = orgUnit(1, 'Zeta', 'ZET');
const ALPHA = orgUnit(2, 'Alpha', 'ALP');
const MID = orgUnit(3, 'Mid', 'MID');
const E1 = kpiRow({ code: 'KPI-1', units: [ZETA, MID] });
const E2 = kpiRow({ code: 'KPI-2', units: [ALPHA] });
const E3 = kpiRow({ code: 'KPI-3', units: [] });
const YEAR_ROWS = [E1, E2, E3];
const UNITS = kpiExportUnits(YEAR_ROWS);

describe('export rows', () => {
  it('orders the unit columns by unit name, not by id, and lists each unit of the year once', () => {
    expect(UNITS.map(unit => unit.name)).toEqual(['Alpha', 'Mid', 'Zeta']);
    expect(UNITS.map(unit => unit.orgUnitId)).toEqual([2, 3, 1]);
    expect(kpiExportUnits([...YEAR_ROWS, kpiRow({ code: 'KPI-4', units: [ZETA] })]).map(unit => unit.orgUnitId)).toEqual([2, 3, 1]);
    expect(kpiExportUnits([])).toEqual([]);
  });

  it('takes the unit columns from the rows given, so passing the year rows keeps them stable under filters', () => {
    // The caller passes the year's rows; a filtered subset would drop a column.
    expect(kpiExportUnits([E2]).map(unit => unit.name)).toEqual(['Alpha']);
    expect(kpiExportUnits(YEAR_ROWS)).toHaveLength(3);
  });

  it('marks X for each unit of the KPI and leaves the others empty', () => {
    const row = toKpiExportRow(E1, null, UNITS);
    expect([row['unit:2'], row['unit:3'], row['unit:1']]).toEqual(['', 'X', 'X']);
    const none = toKpiExportRow(E3, null, UNITS);
    expect([none['unit:2'], none['unit:3'], none['unit:1']]).toEqual(['', '', '']);
  });

  it('pins the tracking-tool header list: source spec 4.2 Excel columns in order, then custodian, Target mode, Target by unit', () => {
    expect(kpiExportColumns(2026, UNITS).map(column => column.header)).toEqual([
      'KPI Id',
      'Indicators',
      'Objective',
      'KPI Statement',
      'Calculation Method',
      'Unit of Measure',
      'Baseline',
      '2026 Target (Value)',
      'Direction',
      'Measurement Frequency',
      'Data Source / System',
      'Evidence',
      'Owner / Responsible',
      'KPI level',
      'To present to SMT',
      'Joint reporting between units',
      'Alpha',
      'Mid',
      'Zeta',
      'Comments',
      'KPI readiness',
      'KPI custodian',
      'Target mode',
      'Target by unit'
    ]);
    expect(kpiExportColumns(2027, [])[7].header).toBe('2027 Target (Value)');
  });

  it('every column reads a field the row builder writes', () => {
    const row = toKpiExportRow(A, DETAIL, UNITS);
    for (const column of kpiExportColumns(2026, UNITS)) expect(Object.keys(row)).toContain(column.field);
  });

  it('writes the K11-only fields from the joined detail, and leaves them empty without one', () => {
    expect(toKpiExportRow(A, DETAIL, UNITS)).toMatchObject({
      calculationMethod: 'numerator / denominator',
      baseline: 'TBD',
      direction: 'Increase',
      frequency: 'Quarterly',
      dataSource: 'Finance system',
      evidence: 'Signed report',
      comments: 'ODS note',
      readiness: 'Ready'
    });
    expect(toKpiExportRow(A, null, UNITS)).toMatchObject({
      calculationMethod: '',
      baseline: '',
      direction: '',
      frequency: '',
      comments: '',
      readiness: ''
    });
  });

  it('writes Target by unit as "Africa=4; Americas=3", the by-unit sum as the target, and Yes/No units as Yes/No', () => {
    const byUnit = kpiRow({
      code: 'KPI-17',
      unit: KPI_UNIT_PERCENT,
      targetMode: 'BY_UNIT',
      targetValue: 7,
      units: [orgUnit(1, 'Africa', 'AFR', 4), orgUnit(2, 'Americas', 'AME', 3), orgUnit(3, 'Asia', null, null)],
      custodians: [person('Cy Lopez')]
    });
    expect(kpiTargetByUnitText(byUnit)).toBe('Africa=4; Americas=3');
    expect(toKpiExportRow(byUnit, null, UNITS)).toMatchObject({
      kpiId: 'KPI-17',
      target: '7',
      targetMode: 'By unit',
      targetByUnit: 'Africa=4; Americas=3',
      custodian: 'Cy Lopez'
    });
    const yesNo = kpiRow({
      code: 'KPI-18',
      unit: KPI_UNIT_YES_NO,
      targetMode: 'BY_UNIT',
      units: [orgUnit(1, 'Africa', null, 1), orgUnit(2, 'Americas', null, 0)]
    });
    expect(kpiTargetByUnitText(yesNo)).toBe('Africa=Yes; Americas=No');
  });

  it('writes the indicator, owner and SMT cells', () => {
    expect(toKpiExportRow(A, null, UNITS)).toMatchObject({
      indicator: '1.1 Indicator one',
      owner: 'Ana Perez',
      presentToSmt: 'Yes',
      targetMode: 'Organization',
      targetByUnit: ''
    });
    expect(toKpiExportRow(C, null, UNITS).presentToSmt).toBe('');
  });
});

describe('NFR-KPI-001 filter benchmark', () => {
  it('filters 300 rows in <= 200 ms, three runs with a stated spread', () => {
    const rows = Array.from({ length: 300 }, (_, index) =>
      kpiRow({
        code: `KPI-${index + 1}`,
        indicator: { id: 101 + (index % 4), code: `1.${(index % 4) + 1}`, name: `Indicator ${index % 4}` },
        level: index % 2 === 0 ? KPI_LEVEL_STRATEGIC : KPI_LEVEL_TACTICAL,
        units: [index % 3 === 0 ? u1 : u2],
        owners: [person(`Person ${index}`)],
        presentToSmt: index % 5 === 0,
        completeness: index % 7 === 0 ? ['Owner'] : []
      })
    );
    const filters: KpiFilters = {
      ...EMPTY_KPI_FILTERS,
      search: 'person',
      areaId: 1,
      levelId: KPI_LEVEL_STRATEGIC.id,
      unitId: 1,
      smt: 'yes',
      data: 'missing'
    };
    const area = new Map([
      [101, 1],
      [102, 1],
      [103, 1],
      [104, 1]
    ]);
    const runs: number[] = [];
    for (let run = 0; run < 3; run++) {
      const started = performance.now();
      const filtered = applyKpiFilters(rows, filters, area);
      sortKpiRows(filtered, null);
      sortKpiRows(applyKpiFilters(rows, EMPTY_KPI_FILTERS, area), null);
      runs.push(performance.now() - started);
    }
    process.stdout.write(`KPI filter benchmark (300 rows, filter+sort, 3 runs): ${runs.map(ms => ms.toFixed(2)).join(' / ')} ms\n`);
    expect(Math.max(...runs)).toBeLessThanOrEqual(200);
  });
});
