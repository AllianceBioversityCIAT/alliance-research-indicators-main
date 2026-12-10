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
