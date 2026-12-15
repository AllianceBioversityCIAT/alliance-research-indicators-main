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
  /** The report's own stored shared contributions [I2], in the order the server keeps; re-sent unchanged by the editor (R-RPT-009). */
  sharedContributions: SharedContribution[];
  /** The report's evidence links [I3], in the order added; `id` is the stored id (R-RPT-023). */
  evidence: EvidenceLink[];
}

/** One stored evidence link (R-RPT-023). */
export interface EvidenceLink {
  id: number;
  url: string;
  label: string | null;
}

/** One evidence link sent by R3 / R4: an http(s) URL and an optional label. */
export interface EvidenceLinkInput {
  url: string;
  label?: string | null;
}

/** One shared contribution entry (R-RPT-020): the value shared, what was done, and the units named. */
export interface SharedContribution {
  value: number;
  description: string;
  orgUnitIds: number[];
}

/** One entry of *Shared with <unit>* (R-RPT-021): another unit's entry naming the selected unit or a sub-unit, in any status. */
export interface SharedWithMeEntry {
  fromUnit: ReportUnitRef;
  status: ReportChipStatus;
  value: number;
  description: string;
  /** When the sharing report was last saved (ISO). */
  date: string | null;
}

/** One unit of `KpiReportPage.structure`. */
export interface KpiStructureUnit {
  id: number;
  name: string;
  acronym: string | null;
  parentId: number | null;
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
  /** *Shared with <unit>* [I2]: never part of the selected unit's value (BR-13). `[]` without a selected unit or on a non-joint KPI-year. */
  sharedWithMe: SharedWithMeEntry[];
  /** The KPI-year allows shared contributions (R-RPT-020). Always present. */
  jointReporting: boolean;
  /** The units covering the reporting year, for the picker, Browse and unit names; `[]` unless the KPI-year is joint-reporting. */
  structure: KpiStructureUnit[];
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
  /** R3 and R4 only: non-blocking reciprocal warnings (R-RPT-022). Absent on R5. */
  warnings?: ReciprocalWarning[];
}

/** X already reported (any status) an entry naming this unit or a sub-unit; `value` is X's entry value. */
export interface ReciprocalWarning {
  unitId: number;
  unitName: string;
  value: number;
}

/**
 * R3 / R4 body. `rowVersion` is the version read, or null for "I expect no report yet". An omitted `value` or
 * `description` is unchanged; null clears it.
 */
export interface SaveReportPayload {
  rowVersion: number | null;
  value?: number | null;
  description?: string | null;
  /** The whole list: omitted = unchanged, `[]` removes all. With entries the value is derived: do not send `value` (400). */
  sharedContributions?: SharedContribution[];
  /** The whole evidence list [I3], in display order: omitted = unchanged, `[]` removes all, a sent list replaces the stored one. */
  links?: EvidenceLinkInput[];
}

/** R5 body. A report that does not exist cannot be reopened, so there is no null here. */
export interface ReopenReportPayload {
  rowVersion: number;
}
