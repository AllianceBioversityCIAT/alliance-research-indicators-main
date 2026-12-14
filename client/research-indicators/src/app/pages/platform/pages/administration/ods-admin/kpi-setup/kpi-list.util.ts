import { KpiListRow, KpiYearDetail, KpiYearStatus } from '@shared/interfaces/institutional-kpis.interface';
import { FrameworkElement, FrameworkView } from '@shared/interfaces/strategy-framework.interface';
import { naturalCompare } from '@shared/utils/natural-compare.util';
import { XlsxExportColumn } from '@shared/utils/xlsx-export.util';

// @akili-spec institutional-performance/institutional-indicators T-15 — R-KPI-018, design §6.2, §6.3.
// Pure list logic: filters (AND), natural sort, cell text and the export rows. No Angular, so a fixture can drive it.

export type KpiTriState = 'any' | 'yes' | 'no';
export type KpiDataState = 'any' | 'complete' | 'missing';
/** R-RPT-001: filters on the server's status value (`DRAFT` / `PUBLISHED`), never on its label. */
export type KpiStatusFilter = 'any' | KpiYearStatus;

export interface KpiFilters {
  search: string;
  areaId: number | null;
  indicatorId: number | null;
  levelId: number | null;
  unitId: number | null;
  objectiveId: number | null;
  smt: KpiTriState;
  data: KpiDataState;
  status: KpiStatusFilter;
}

export const EMPTY_KPI_FILTERS: KpiFilters = {
  search: '',
  areaId: null,
  indicatorId: null,
  levelId: null,
  unitId: null,
  objectiveId: null,
  smt: 'any',
  data: 'any',
  status: 'any'
};

export type KpiSortField = 'kpi' | 'indicator' | 'objective' | 'units' | 'target' | 'smt' | 'data' | 'status';

export interface KpiSort {
  field: KpiSortField;
  /** 1 ascending, -1 descending. */
  order: 1 | -1;
}

export interface KpiSelectOption<T> {
  label: string;
  value: T;
}

export interface KpiFilterOptions {
  areas: KpiSelectOption<number>[];
  indicators: KpiSelectOption<number>[];
  levels: KpiSelectOption<number>[];
  units: KpiSelectOption<number>[];
  objectives: KpiSelectOption<number>[];
}

export function hasActiveKpiFilters(filters: KpiFilters): boolean {
  return (
    filters.search.trim() !== '' ||
    filters.areaId !== null ||
    filters.indicatorId !== null ||
    filters.levelId !== null ||
    filters.unitId !== null ||
    filters.objectiveId !== null ||
    filters.smt !== 'any' ||
    filters.data !== 'any' ||
    filters.status !== 'any'
  );
}

/** Indicator id -> the depth-1 ancestor (performance area) id, from the framework tree. */
export function indicatorAreaMap(view: FrameworkView | null): Map<number, number> {
  const map = new Map<number, number>();
  if (!view) return map;
  const indicatorDepth = view.levels.find(level => level.isIndicatorLevel)?.depth;
  if (indicatorDepth === undefined) return map;
  const byId = new Map(view.elements.map(element => [element.id, element]));
  for (const element of view.elements) {
    if (element.depth !== indicatorDepth) continue;
    let current: FrameworkElement | undefined = element;
    const seen = new Set<number>();
    while (current && current.depth > 1 && !seen.has(current.id)) {
      seen.add(current.id);
      current = current.parentId === null ? undefined : byId.get(current.parentId);
    }
    if (current && current.depth === 1) map.set(element.id, current.id);
  }
  return map;
}

/**
 * Indicator id -> the accent token of its performance area, the way the Framework tree picks it: the area's position among
 * the roots (natural code order), modulo the four `--ac-framework-accent-*` slots.
 */
export function indicatorAccentMap(view: FrameworkView | null): Map<number, string> {
  const accents = new Map<number, string>();
  if (!view) return accents;
  const areaIds = view.elements
    .filter(element => element.depth === 1)
    .sort((left, right) => naturalCompare(left.code, right.code))
    .map(element => element.id);
  for (const [indicatorId, areaId] of indicatorAreaMap(view)) {
    accents.set(indicatorId, `var(--ac-framework-accent-${(areaIds.indexOf(areaId) % 4) + 1})`);
  }
  return accents;
}

function rowSmtMatches(row: KpiListRow, smt: KpiTriState): boolean {
  if (smt === 'any') return true;
  // "No" is every KPI not presented to the SMT, set to No or left unset.
  return smt === 'yes' ? row.presentToSmt === true : row.presentToSmt !== true;
}

function rowSearchText(row: KpiListRow): string {
  const parts = [row.code, row.statement];
  for (const owner of row.owners) parts.push(owner.name);
  for (const unit of row.units) parts.push(unit.name, unit.acronym ?? '', unit.code ?? '');
  return parts.join('\n').toLowerCase();
}

/** Every active filter must match (AND). */
export function applyKpiFilters(rows: readonly KpiListRow[], filters: KpiFilters, areaByIndicator: ReadonlyMap<number, number>): KpiListRow[] {
  const term = filters.search.trim().toLowerCase();
  return rows.filter(row => {
    if (term !== '' && !rowSearchText(row).includes(term)) return false;
    if (filters.areaId !== null && areaByIndicator.get(row.indicator.id) !== filters.areaId) return false;
    if (filters.indicatorId !== null && row.indicator.id !== filters.indicatorId) return false;
    if (filters.levelId !== null && row.level?.id !== filters.levelId) return false;
    if (filters.unitId !== null && !row.units.some(unit => unit.orgUnitId === filters.unitId)) return false;
    if (filters.objectiveId !== null && row.objective?.id !== filters.objectiveId) return false;
    if (!rowSmtMatches(row, filters.smt)) return false;
    if (filters.data === 'complete' && row.completeness.length > 0) return false;
    if (filters.data === 'missing' && row.completeness.length === 0) return false;
    if (filters.status !== 'any' && row.status !== filters.status) return false;
    return true;
  });
}

/** Default order: indicator code, then KPI Id, both natural (`1.2` before `1.10`, `KPI-9` before `KPI-10`). */
export function compareKpiDefault(left: KpiListRow, right: KpiListRow): number {
  return naturalCompare(left.indicator.code, right.indicator.code) || naturalCompare(left.code, right.code);
}

function smtRank(row: KpiListRow): number {
  return row.presentToSmt === true ? 2 : row.presentToSmt === false ? 1 : 0;
}

/** Draft before Published. */
function statusRank(row: KpiListRow): number {
  return row.status === 'PUBLISHED' ? 1 : 0;
}

/** The chip text of a KPI-year status (R-RPT-001). The value drives every rule; this is display only. */
export function kpiStatusText(status: KpiYearStatus): string {
  return status === 'PUBLISHED' ? 'Published' : 'Draft';
}

function unitsText(row: KpiListRow): string {
  return row.units.map(unit => unit.acronym || unit.name).join(', ');
}

function compareField(left: KpiListRow, right: KpiListRow, field: KpiSortField): number {
  switch (field) {
    case 'kpi':
      return naturalCompare(left.code, right.code);
    case 'indicator':
      return naturalCompare(left.indicator.code, right.indicator.code);
    case 'objective':
      return naturalCompare(left.objective?.code, right.objective?.code);
    case 'units':
      return naturalCompare(unitsText(left) || null, unitsText(right) || null);
    case 'target':
      return (left.targetMode === 'BY_UNIT' ? -1 : (left.targetValue ?? -1)) - (right.targetMode === 'BY_UNIT' ? -1 : (right.targetValue ?? -1));
    case 'smt':
      return smtRank(left) - smtRank(right);
    case 'data':
      return left.completeness.length - right.completeness.length;
    case 'status':
      return statusRank(left) - statusRank(right);
  }
}

/** The default natural order, or a header sort with the default order as its tie-break. A new array. */
export function sortKpiRows(rows: readonly KpiListRow[], sort: KpiSort | null): KpiListRow[] {
  const copy = [...rows];
  if (!sort) return copy.sort(compareKpiDefault);
  return copy.sort((left, right) => compareField(left, right, sort.field) * sort.order || compareKpiDefault(left, right));
}

export function isBooleanUnit(row: KpiListRow): boolean {
  return row.unit?.metadata['value_type'] === 'boolean';
}

/** A stored 1/0 reads Yes/No when the unit is a Yes/No unit (D-KPI-5, amended). */
export function formatKpiNumber(value: number | null, booleanUnit: boolean): string {
  if (value === null || value === undefined) return '';
  if (booleanUnit) return value === 1 ? 'Yes' : value === 0 ? 'No' : String(value);
  return String(value);
}

export function isPercentUnit(row: KpiListRow): boolean {
  return row.unit?.metadata['value_type'] === 'percent';
}

/** Target column (table only, the export keeps the plain number): the value with `%` on a percentage unit, `by unit`, or an em dash when none. */
export function kpiTargetText(row: KpiListRow): string {
  if (row.targetMode === 'BY_UNIT') return 'by unit';
  const text = formatKpiNumber(row.targetValue, isBooleanUnit(row));
  if (text === '') return '—';
  return isPercentUnit(row) ? `${text}%` : text;
}

/** SMT column (table only): `Yes` or an em dash, never `No`. The SMT filter keeps its Yes/No options and the export its text. */
export function kpiSmtText(row: KpiListRow): string {
  return row.presentToSmt === true ? 'Yes' : '—';
}

export type KpiLevelTone = 'strategic' | 'tactical' | 'operational' | 'unset';

/**
 * Badge tone of the level. Only `allows_smt` is typed metadata (Strategic), so Tactical and Operational are told apart by
 * the value label; any other label reads as Tactical.
 */
export function kpiLevelTone(row: KpiListRow): KpiLevelTone {
  if (!row.level) return 'unset';
  if (row.level.metadata['allows_smt'] === true) return 'strategic';
  return row.level.label.trim().toLowerCase() === 'operational' ? 'operational' : 'tactical';
}

/** Objective column: `Obj. <n>`, n being the trailing number of the objective code (`IOB-3` -> 3); the code itself when it has none. */
export function kpiObjectiveText(row: KpiListRow): string {
  if (!row.objective) return '—';
  const number = /(\d+)\s*$/.exec(row.objective.code)?.[1];
  return number === undefined ? row.objective.code : `Obj. ${Number(number)}`;
}

export const KPI_UNIT_CHIPS_MAX = 3;

/** `Africa=4; Americas=3`, units with a target only. */
export function kpiTargetByUnitText(row: KpiListRow): string {
  const booleanUnit = isBooleanUnit(row);
  return row.units
    .filter(unit => unit.unitTarget !== null)
    .map(unit => `${unit.name}=${formatKpiNumber(unit.unitTarget, booleanUnit)}`)
    .join('; ');
}

export type KpiRowBar = 'missing' | 'smt' | 'complete';

/** Left bar state: missing data first (it asks for action), then SMT, else complete. */
export function kpiRowBar(row: KpiListRow): KpiRowBar {
  if (row.completeness.length > 0) return 'missing';
  return row.presentToSmt === true ? 'smt' : 'complete';
}

export function kpiDataText(row: KpiListRow): string {
  return row.completeness.length > 0 ? `${row.completeness.length} missing` : 'Complete';
}

function optionsOf(entries: Iterable<[number, string]>): KpiSelectOption<number>[] {
  return [...entries].sort((left, right) => naturalCompare(left[1], right[1])).map(([value, label]) => ({ label, value }));
}

/** Area and indicator options come from the framework (an indicator with no KPI still takes a new one); the rest from the year's rows. */
export function buildKpiFilterOptions(rows: readonly KpiListRow[], view: FrameworkView | null): KpiFilterOptions {
  const areas = new Map<number, string>();
  const indicators = new Map<number, string>();
  if (view) {
    const indicatorDepth = view.levels.find(level => level.isIndicatorLevel)?.depth;
    for (const element of view.elements) {
      if (element.depth === 1) areas.set(element.id, `${element.code} · ${element.name}`);
      if (indicatorDepth !== undefined && element.depth === indicatorDepth) indicators.set(element.id, `${element.code} · ${element.name}`);
    }
  }
  const levels = new Map<number, string>();
  const units = new Map<number, string>();
  const objectives = new Map<number, string>();
  for (const row of rows) {
    if (!indicators.has(row.indicator.id)) indicators.set(row.indicator.id, `${row.indicator.code} · ${row.indicator.name}`);
    if (row.level) levels.set(row.level.id, row.level.label);
    if (row.objective) objectives.set(row.objective.id, row.objective.code);
    for (const unit of row.units) units.set(unit.orgUnitId, unit.acronym ? `${unit.name} (${unit.acronym})` : unit.name);
  }
  return {
    areas: optionsOf(areas),
    indicators: optionsOf(indicators),
    levels: optionsOf(levels),
    units: optionsOf(units),
    objectives: optionsOf(objectives)
  };
}

/** One sheet row of the export. */
export interface KpiExportRow {
  kpiId: string;
  indicator: string;
  objective: string;
  statement: string;
  calculationMethod: string;
  unitOfMeasure: string;
  baseline: string;
  target: string;
  direction: string;
  frequency: string;
  dataSource: string;
  evidence: string;
  owner: string;
  level: string;
  presentToSmt: string;
  jointReporting: string;
  comments: string;
  readiness: string;
  custodian: string;
  targetMode: string;
  targetByUnit: string;
  /** One `unit:<orgUnitId>` key per contributing-unit column: `X` when the KPI has the unit, else empty. */
  [unitColumn: string]: string;
}

export interface KpiExportUnit {
  orgUnitId: number;
  name: string;
}

const unitField = (orgUnitId: number): string => `unit:${orgUnitId}`;

/**
 * The contributing-unit columns: every unit that appears in the rows of the YEAR (K1, not the filtered rows),
 * so the column set does not change with the filters. Ordered by unit name, naturally, then by id.
 */
export function kpiExportUnits(yearRows: readonly KpiListRow[]): KpiExportUnit[] {
  const units = new Map<number, string>();
  for (const row of yearRows) for (const unit of row.units) units.set(unit.orgUnitId, unit.name);
  return [...units.entries()]
    .map(([orgUnitId, name]) => ({ orgUnitId, name }))
    .sort((left, right) => naturalCompare(left.name, right.name) || left.orgUnitId - right.orgUnitId);
}

// Tracking-tool order: source spec §4.2 "Excel column", in the order of the field dictionary, then EXP-1's new columns
// (R-KPI-018, requirements.md:443). Fields whose Excel column is "—" (Previous target, How is the target set?) have none.
// Contributing units (§4.2, "ADG Research … Europe, one column per department, X") sit between "Joint reporting between
// units" and "Comments": one column per unit of the year (kpiExportUnits), header = the unit name. The workbook's own 14
// department columns are not defined anywhere, so they are not reproduced. EXP-1's Year decision and Version are not in
// R-KPI-018's list and are not written.
export function kpiExportColumns(year: number, units: readonly KpiExportUnit[]): XlsxExportColumn<KpiExportRow>[] {
  return [
    { field: 'kpiId', header: 'KPI Id' },
    { field: 'indicator', header: 'Indicators' },
    { field: 'objective', header: 'Objective' },
    { field: 'statement', header: 'KPI Statement' },
    { field: 'calculationMethod', header: 'Calculation Method' },
    { field: 'unitOfMeasure', header: 'Unit of Measure' },
    { field: 'baseline', header: 'Baseline' },
    { field: 'target', header: `${year} Target (Value)` },
    { field: 'direction', header: 'Direction' },
    { field: 'frequency', header: 'Measurement Frequency' },
    { field: 'dataSource', header: 'Data Source / System' },
    { field: 'evidence', header: 'Evidence' },
    { field: 'owner', header: 'Owner / Responsible' },
    { field: 'level', header: 'KPI level' },
    { field: 'presentToSmt', header: 'To present to SMT' },
    { field: 'jointReporting', header: 'Joint reporting between units' },
    ...units.map(unit => ({ field: unitField(unit.orgUnitId), header: unit.name })),
    { field: 'comments', header: 'Comments' },
    { field: 'readiness', header: 'KPI readiness' },
    { field: 'custodian', header: 'KPI custodian' },
    { field: 'targetMode', header: 'Target mode' },
    { field: 'targetByUnit', header: 'Target by unit' }
  ];
}

/** `detail` is the K11 row of the same KPI year; null leaves the fields only K11 carries empty. */
export function toKpiExportRow(row: KpiListRow, detail: KpiYearDetail | null, units: readonly KpiExportUnit[]): KpiExportRow {
  const booleanUnit = isBooleanUnit(row);
  const own = new Set(row.units.map(unit => unit.orgUnitId));
  return {
    ...Object.fromEntries(units.map(unit => [unitField(unit.orgUnitId), own.has(unit.orgUnitId) ? 'X' : ''])),
    kpiId: row.code,
    indicator: `${row.indicator.code} ${row.indicator.name}`,
    objective: row.objective?.code ?? '',
    statement: row.statement,
    calculationMethod: detail?.calculationMethod ?? '',
    unitOfMeasure: row.unit?.label ?? '',
    baseline: detail?.baseline ?? '',
    // By unit, the stored target is the sum of the unit targets (§4.2).
    target: formatKpiNumber(row.targetValue, booleanUnit),
    direction: detail?.direction?.label ?? '',
    frequency: detail?.frequency?.label ?? '',
    dataSource: detail?.dataSource ?? '',
    evidence: detail?.evidence ?? '',
    owner: row.owners.map(person => person.name).join('; '),
    level: row.level?.label ?? '',
    presentToSmt: row.presentToSmt === null ? '' : row.presentToSmt ? 'Yes' : 'No',
    jointReporting: row.jointReporting ? 'Yes' : 'No',
    comments: detail?.comments ?? '',
    readiness: detail?.readiness ?? '',
    custodian: row.custodians.map(person => person.name).join('; '),
    targetMode: row.targetMode === 'BY_UNIT' ? 'By unit' : 'Organization',
    targetByUnit: kpiTargetByUnitText(row)
  };
}
