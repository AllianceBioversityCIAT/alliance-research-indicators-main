// @akili-spec institutional-performance/kpi-reporting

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
}
