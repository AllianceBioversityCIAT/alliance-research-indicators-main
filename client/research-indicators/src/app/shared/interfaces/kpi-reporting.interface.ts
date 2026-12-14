// @akili-spec institutional-performance/kpi-reporting T-13 — design §4 (R0-R5).
// Wire shapes of /api/kpi-reporting, written by hand from the server's `kpi-reporting.types.ts` and
// `dto/*.dto.ts` (R1/R2 are typed as `object` in the server's OpenAPI, T-10 ADVISORY 3). Dates travel as
// ISO strings. Field names match the server exactly; the client shows what the server returns (R-RPT-010).
import { KpiTargetMode } from './institutional-kpis.interface';

/** What one unit's report reads like on a chip. *Not started* is the absence of a row (R-RPT-005). */
export type ReportChipStatus = 'NOT_STARTED' | 'DRAFT' | 'SUBMITTED';

/** Every state a status chip can show: the three report statuses plus the KPI-year completeness (R-RPT-011). */
export type StatusChipKind = ReportChipStatus | 'PARTIAL' | 'COMPLETE';

/** Reporting-year strip state (R-RPT-003). */
export type ReportYearState = 'OPEN' | 'CLOSED' | 'NOT_OPEN';

export interface ReportUnitRef {
  id: number;
  acronym: string | null;
  name: string;
}

/** R0 `GET /kpi-reporting/context`. */
export interface ReportContext {
  reportingYear: number;
  /** The reporting switch. */
  open: boolean;
  portfolioId: number;
  /** Free text of the portfolio-year; null when none is saved. */
  deadline: string | null;
  years: { year: number; state: ReportYearState }[];
  /** Units the caller directs or is delegate of in the reporting year (R-RPT-019 badge). */
  myUnits: ReportUnitRef[];
  isEditor: boolean;
}

export interface ReportNamedRef {
  id: number;
  code: string;
  name: string;
}

/** The calculator's numbers for one KPI-year, identical on the home, the page and the dashboard read. */
export interface ReportProgress {
  value: number | null;
  methodLine: string;
  percentOfTarget: number | null;
  targetSet: boolean;
  reachingTarget: boolean;
  submitted: number;
  total: number;
  partial: boolean;
  /** "Partial · X of N submitted" or "Complete · N of N" (R-RPT-011). */
  completenessChip: string;
  draft: number;
  notStarted: number;
}

export interface SelectorUnit extends ReportUnitRef {
  isMine: boolean;
}

export interface HomeRowUnit extends ReportUnitRef {
  status: ReportChipStatus;
  isMine: boolean;
}

export interface HomeRow extends ReportProgress {
  kpiYearId: number;
  kpiId: number;
  code: string;
  statement: string;
  area: ReportNamedRef | null;
  dimension: ReportNamedRef | null;
  indicator: ReportNamedRef;
  unitOfMeasure: { code: string; label: string } | null;
  targetMode: KpiTargetMode;
  targetValue: number | null;
  units: HomeRowUnit[];
  /** The selected unit's status; null when all departments are selected. */
  unitStatus: ReportChipStatus | null;
}

export interface UnitHomeTiles {
  mode: 'UNIT';
  unitId: number;
  submitted: number;
  total: number;
  draft: number;
  notStarted: number;
  left: number;
  lastUpdate: { at: string; kpiYearId: number; kpiCode: string; by: string | null } | null;
}

export interface AllHomeTiles {
  mode: 'ALL';
  departmentsFullyReported: { done: number; total: number };
  kpisFullyReported: { done: number; total: number };
  kpisReachingTarget: { done: number; total: number };
}

/** R1 `GET /kpi-reporting?year&unitId?`. */
export interface ReportHome {
  year: number;
  deadline: string | null;
  selectedUnitId: number | null;
  defaultUnitId: number | null;
  tiles: UnitHomeTiles | AllHomeTiles;
  units: SelectorUnit[];
  rows: HomeRow[];
}

/** One contributing unit's report on the KPI page. */
export interface PageReport extends ReportUnitRef {
  status: ReportChipStatus;
  value: number | null;
  description: string | null;
  /** Null when the unit has not started; R3 sends it back as `rowVersion`. */
  rowVersion: number | null;
  lastSavedAt: string | null;
  lastSavedBy: string | null;
  lastSavedCapacity: string | null;
  submittedAt: string | null;
  unitTarget: number | null;
  progress: { value: number | null; percent: number | null } | null;
  /** Write right on this report; the client combines it with R0 `open` and `status` (design 8.1). */
  canEdit: boolean;
  isMine: boolean;
}

/** R2 `GET /kpi-reporting/:kpiYearId?unitId?`. */
export interface KpiReportPage {
  kpiYearId: number;
  kpiId: number;
  code: string;
  year: number;
  portfolioId: number;
  statement: string;
  calculationMethod: string | null;
  area: ReportNamedRef | null;
  dimension: ReportNamedRef | null;
  indicator: ReportNamedRef;
  unitOfMeasure: {
    id: number;
    code: string;
    label: string;
    metadata: Record<string, boolean | number | string | null>;
  } | null;
  direction: { code: string; label: string; lowerIsBetter: boolean } | null;
  owners: { carnet: string; name: string }[];
  custodians: { carnet: string; name: string }[];
  contributingUnits: number;
  targetMode: KpiTargetMode;
  cards: {
    target: { value: number | null; byUnit: (ReportUnitRef & { unitTarget: number | null })[] | null };
    progress: ReportProgress;
  };
  reports: PageReport[];
  selectedUnit: (ReportUnitRef & { contributes: boolean }) | null;
}

/** A stored report as R3 / R4 / R5 return it (`KpiReportView`). */
export interface KpiReport {
  id: number;
  kpiYearId: number;
  orgUnitId: number;
  status: 'DRAFT' | 'SUBMITTED';
  value: number | null;
  description: string | null;
  rowVersion: number;
  lastSavedBy: number;
  lastSavedAt: string;
  lastSavedCapacity: 'UNIT' | 'ADMIN';
  submittedBy: number | null;
  submittedAt: string | null;
}

/**
 * R3 / R4 body. `rowVersion` is the version read, or null for "I expect no report yet". An omitted `value` or
 * `description` is unchanged; null clears it.
 */
export interface SaveReportPayload {
  rowVersion: number | null;
  value?: number | null;
  description?: string | null;
}

/** R5 body. A report that does not exist cannot be reopened, so there is no null here. */
export interface ReopenReportPayload {
  rowVersion: number;
}
