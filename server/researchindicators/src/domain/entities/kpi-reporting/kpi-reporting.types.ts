// @akili-spec institutional-performance/kpi-reporting
import { KpiTargetMode } from '../institutional-kpis/institutional-kpis.types';

/** Report status (design 3.2). *Not started* is the absence of a row (R-RPT-005). */
export enum KpiReportStatus {
  DRAFT = 'DRAFT',
  SUBMITTED = 'SUBMITTED',
}

/** Action recorded in the append-only report history (R-RPT-009). */
export enum KpiReportAction {
  SAVE_DRAFT = 'SAVE_DRAFT',
  SUBMIT = 'SUBMIT',
  REOPEN = 'REOPEN',
  ADMIN_EDIT = 'ADMIN_EDIT',
}

/** Capacity in which a report was last saved (`last_saved_capacity`). */
export enum KpiReportCapacity {
  UNIT = 'UNIT',
  ADMIN = 'ADMIN',
}

/**
 * A stored report as the write pipeline returns it (R3 / R4 / R5 `KpiReport`,
 * design 4). Names, unit labels and warnings are added by the read side.
 */
export interface KpiReportView {
  id: number;
  kpiYearId: number;
  orgUnitId: number;
  status: KpiReportStatus;
  value: number | null;
  description: string | null;
  rowVersion: number;
  lastSavedBy: number;
  lastSavedAt: Date;
  lastSavedCapacity: KpiReportCapacity;
  submittedBy: number | null;
  submittedAt: Date | null;
  /**
   * R3 and R4 only [I2]: non-blocking reciprocal warnings (design 5.6), always
   * present (possibly empty) on those two responses; R5 omits it.
   */
  warnings?: ReciprocalWarning[];
}

/**
 * A unit X that already reported (any status) an entry naming this report's
 * unit or one of its sub-units; `value` is X's entry value (R-RPT-022).
 */
export interface ReciprocalWarning {
  unitId: number;
  unitName: string;
  value: number;
}

// ---------------------------------------------------------------------------
// Read side (R0, R1, R2, R6; design 4, T-09). Every number below comes from
// `KpiReportCalculator`; the client shows what the server returns (R-RPT-010).
// ---------------------------------------------------------------------------

/** What one unit's report reads like on a chip: *Not started* is the absence of a row (R-RPT-005). */
export enum ReportChipStatus {
  NOT_STARTED = 'NOT_STARTED',
  DRAFT = 'DRAFT',
  SUBMITTED = 'SUBMITTED',
}

/** Reporting-year strip state (R-RPT-003): the reporting year follows the switch, earlier years are closed, the next one is not open. */
export type ReportYearState = 'OPEN' | 'CLOSED' | 'NOT_OPEN';

export interface ReportUnitRef {
  id: number;
  acronym: string | null;
  name: string;
}

/** R0 (design 4). */
export interface ReportContext {
  reportingYear: number;
  /** The reporting switch (`KPI.REPORTING_OPEN`). */
  open: boolean;
  /** The portfolio whose date range contains the reporting year (A-11). */
  portfolioId: number;
  /** Free text of that portfolio-year; `null` when none is saved. */
  deadline: string | null;
  years: Array<{ year: number; state: ReportYearState }>;
  /** Units the caller directs or is delegate of, in the reporting year (R-RPT-019 badge). */
  myUnits: ReportUnitRef[];
  isEditor: boolean;
}

export interface ReportNamedRef {
  id: number;
  code: string;
  name: string;
}

/** The calculator's numbers for one KPI-year, identical on the home, the page and the dashboard read (R-RPT-010 AC.3). */
export interface ReportProgress {
  value: number | null;
  methodLine: string;
  percentOfTarget: number | null;
  targetSet: boolean;
  reachingTarget: boolean;
  submitted: number;
  total: number;
  partial: boolean;
  completenessChip: string;
  draft: number;
  notStarted: number;
}

/** One entry of the department selector (R-RPT-012); `isMine` marks "– my department". */
export interface SelectorUnit extends ReportUnitRef {
  isMine: boolean;
}

/** One status chip of a home row: a contributing unit and its report status. */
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
  /** One chip per contributing unit, in KPI setup order. The client filters by status over these. */
  units: HomeRowUnit[];
  /** The selected unit's status in this KPI-year; `null` when all departments are selected. */
  unitStatus: ReportChipStatus | null;
}

export interface UnitHomeTiles {
  mode: 'UNIT';
  unitId: number;
  /** "Your department · X of N KPIs submitted". */
  submitted: number;
  total: number;
  draft: number;
  notStarted: number;
  /** "Left to report": KPIs of the unit not yet submitted. */
  left: number;
  /** "Last update": the unit's newest save over the listed KPI-years. */
  lastUpdate: {
    at: string;
    kpiYearId: number;
    kpiCode: string;
    by: string | null;
  } | null;
}

export interface AllHomeTiles {
  mode: 'ALL';
  /** Units whose every KPI-year report is submitted, out of units with at least one KPI-year. */
  departmentsFullyReported: { done: number; total: number };
  /** Complete KPI-years, out of published ones. */
  kpisFullyReported: { done: number; total: number };
  /** KPI-years at 100% of target from submitted values, out of those with a target. */
  kpisReachingTarget: { done: number; total: number };
}

/** R1 (design 4). */
export interface ReportHome {
  year: number;
  deadline: string | null;
  /** Echo of the `unitId` query; `null` = all departments and units. */
  selectedUnitId: number | null;
  /** Where the page opens when the caller picks nothing (R-RPT-012). */
  defaultUnitId: number | null;
  tiles: UnitHomeTiles | AllHomeTiles;
  units: SelectorUnit[];
  rows: HomeRow[];
}

/** One contributing unit's report on the KPI page (R-RPT-014, R-RPT-015). */
export interface PageReport extends ReportUnitRef {
  status: ReportChipStatus;
  value: number | null;
  description: string | null;
  /** `null` when the unit has not started (no row); R3 sends it back as `rowVersion`. */
  rowVersion: number | null;
  lastSavedAt: string | null;
  lastSavedBy: string | null;
  lastSavedCapacity: string | null;
  submittedAt: string | null;
  /** The unit's own target, in *By unit* mode only. */
  unitTarget: number | null;
  /** Unit progress from SUBMITTED values only, in *By unit* mode only. */
  progress: { value: number | null; percent: number | null } | null;
  /**
   * The caller holds a write right on this report in this KPI-year: an ODS
   * editor, or a member of the unit, and the KPI-year is of the reporting
   * year. It leaves out the reporting switch and the report status; the
   * client combines it with R0 `open` and `status` (design 8.1).
   */
  canEdit: boolean;
  isMine: boolean;
  /**
   * The report's OWN stored shared contributions [I2], in entry order
   * (position), units sorted. The editor re-sends them unchanged (a reorder
   * counts as a change, R-RPT-009). `[]` without a report or entries.
   */
  sharedContributions: SharedContributionView[];
  /**
   * The report's evidence links [I3] (R-RPT-023), in the order they were
   * added; `id` is what `keepEvidenceIds` sends back. `[]` without any.
   */
  evidence: EvidenceLinkView[];
}

/** One stored evidence link (R-RPT-023). */
export interface EvidenceLinkView {
  id: number;
  url: string;
  label: string | null;
}

/** One stored shared contribution (R-RPT-020): value, description, units named. */
export interface SharedContributionView {
  value: number;
  description: string;
  orgUnitIds: number[];
}

/**
 * One entry of *Shared with <unit>* [I2] (R-RPT-021): another unit's entry that
 * names the selected unit or a sub-unit, in any status. Never part of the
 * selected unit's value (BR-13).
 */
export interface SharedWithMeEntry {
  fromUnit: ReportUnitRef;
  /** The status chip of the sharing unit's report (Draft included). */
  status: ReportChipStatus;
  value: number;
  description: string;
  /** When the sharing report was last saved (ISO). */
  date: string | null;
}

/** R2 (design 4), increment I1. */
export interface KpiReportPage {
  kpiYearId: number;
  kpiId: number;
  code: string;
  year: number;
  portfolioId: number;
  statement: string;
  /** `null`: the client shows "Calculation not defined yet in KPI setup." */
  calculationMethod: string | null;
  area: ReportNamedRef | null;
  dimension: ReportNamedRef | null;
  indicator: ReportNamedRef;
  /** With its typed metadata (`value_type`, `min`, `max`, `decimals`, `aggregation`), for the form. */
  unitOfMeasure: {
    id: number;
    code: string;
    label: string;
    metadata: Record<string, boolean | number | string | null>;
  } | null;
  direction: { code: string; label: string; lowerIsBetter: boolean } | null;
  owners: Array<{ carnet: string; name: string }>;
  custodians: Array<{ carnet: string; name: string }>;
  contributingUnits: number;
  targetMode: KpiTargetMode;
  cards: {
    target: {
      value: number | null;
      /** "Sum of the targets of N units: …" in *By unit* mode; `null` otherwise. */
      byUnit: Array<ReportUnitRef & { unitTarget: number | null }> | null;
    };
    progress: ReportProgress;
  };
  /** One per contributing unit, in KPI setup order. */
  reports: PageReport[];
  /** The unit whose report is the form: the `unitId` query, else the caller's first contributing unit. */
  selectedUnit: (ReportUnitRef & { contributes: boolean }) | null;
  /**
   * *Shared with <unit>* [I2]: other units' entries naming the selected unit or
   * one of its sub-units in the KPI-year's structure. `[]` when no unit is
   * selected or the KPI-year is not joint-reporting.
   */
  sharedWithMe: SharedWithMeEntry[];
  /** The KPI-year's joint-reporting flag (design 4 R2, amended 2026-12-14). */
  jointReporting: boolean;
  /**
   * The org units covering the KPI-year's year, by unit id ascending, for the
   * shared-with picker (R-RPT-020). `[]` unless `jointReporting`.
   */
  structure: KpiReportStructureUnit[];
}

/** One unit of `KpiReportPage.structure`; `parentId` is the parent in that year's version, else `null`. */
export interface KpiReportStructureUnit {
  id: number;
  name: string;
  acronym: string | null;
  parentId: number | null;
}

/** One unit's line inside a dashboard KPI (R-RPT-018: per-unit values and statuses, unit targets and progress). */
export interface DashboardKpiUnit extends ReportUnitRef {
  status: ReportChipStatus;
  /** The SUBMITTED value; `null` for a Draft or Not started unit (drafts never reach the dashboard read, R-RPT-010). */
  value: number | null;
  unitTarget: number | null;
  /** From SUBMITTED values; `null` outside *By unit* mode. */
  progressPercent: number | null;
}

/**
 * R6 element (R-RPT-018, B-20): the numbers of `ReportProgress` plus the KPI
 * setup fields the dashboard needs. Mirrored by `DashboardKpiDto`.
 */
export interface DashboardKpi extends ReportProgress {
  kpiYearId: number;
  kpiId: number;
  code: string;
  year: number;
  portfolioId: number;
  statement: string;
  area: ReportNamedRef | null;
  dimension: ReportNamedRef | null;
  indicator: ReportNamedRef;
  objective: { id: number; code: string; statement: string } | null;
  level: { code: string; label: string } | null;
  presentToSmt: boolean | null;
  direction: { code: string; label: string; lowerIsBetter: boolean } | null;
  unitOfMeasure: { code: string; label: string; aggregation: string } | null;
  targetMode: KpiTargetMode;
  targetValue: number | null;
  units: DashboardKpiUnit[];
}
