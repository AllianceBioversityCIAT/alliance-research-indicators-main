// @akili-spec institutional-performance/institutional-indicators T-14, T-15 — design §4 (K0, K1, K9).
// Wire shapes of /api/institutional-kpis. T-17 adds delete, carry forward and history (K6-K8).

/** The server's verdict on a year against the reporting year; null when no reporting year is set (R-KRY-001). The client never derives it. */
export type KpiYearPhase = 'past' | 'reporting' | 'planning';

/** One portfolio year with its KPI count and phase (K0 `years`). */
export interface KpiYearCount {
  year: number;
  count: number;
  phase: KpiYearPhase | null;
}

/** K0. One row per portfolio year. `defaultYear` is the server's pick (current year when in range, else the first). */
export interface KpiContext {
  currentYear: number;
  startYear: number;
  endYear: number;
  years: KpiYearCount[];
  defaultYear: number;
  /** The reporting year (RY) the server holds; null when unset. */
  reportingYear: number | null;
}

export type KpiTargetMode = 'ORGANIZATION' | 'BY_UNIT';

/** Publication status of a KPI year (R-RPT-001). Only PUBLISHED ones are reportable; the client never derives it. */
export type KpiYearStatus = 'DRAFT' | 'PUBLISHED';

/** A control-list value with its typed metadata (`unit.metadata.value_type`, `level.metadata.allows_smt`). */
export interface KpiValueView {
  id: number;
  listKey: string;
  code: string;
  label: string;
  isActive: boolean;
  metadata: Record<string, boolean | number | string | null>;
}

export interface KpiPersonView {
  carnet: string;
  name: string;
  email: string | null;
  isActive: boolean;
}

export interface KpiUnitView {
  orgUnitId: number;
  code: string | null;
  name: string;
  acronym: string | null;
  inYearStructure: boolean;
  /** As stored: a Yes/No unit reads 1 or 0 (D-KPI-5, amended). */
  unitTarget: number | null;
}

export interface KpiObjectiveView {
  id: number;
  code: string;
  statement: string;
}

/** One row of K1. */
export interface KpiListRow {
  id: number;
  kpiId: number;
  code: string;
  number: number;
  statement: string;
  indicator: { id: number; code: string; name: string };
  objective: KpiObjectiveView | null;
  unit: KpiValueView | null;
  level: KpiValueView | null;
  targetMode: KpiTargetMode;
  targetValue: number | null;
  presentToSmt: boolean | null;
  jointReporting: boolean;
  owners: KpiPersonView[];
  custodians: KpiPersonView[];
  units: KpiUnitView[];
  /** Ordered labels of every missing item. */
  completeness: string[];
  status: KpiYearStatus;
}

export interface KpiIndicatorView {
  id: number;
  code: string;
  name: string;
  /** Ancestors of the indicator, area first. */
  path: { id: number; code: string; name: string }[];
}

/**
 * K2 / K11. Targets are the stored numbers (a Yes/No unit reads 1/0; the client maps it through `unit.metadata.value_type`).
 * `id` is the KPI year id, the same as `KpiListRow.id`. T-16 widened it from the list-export fields to the whole detail.
 */
export interface KpiYearDetail {
  id: number;
  kpiId: number;
  code: string;
  number: number;
  portfolioId: number;
  year: number;
  indicator: KpiIndicatorView;
  objective: KpiObjectiveView | null;
  statement: string;
  calculationMethod: string | null;
  unit: KpiValueView | null;
  direction: KpiValueView | null;
  frequency: KpiValueView | null;
  level: KpiValueView | null;
  baseline: string | null;
  targetValue: number | null;
  previousTarget: number | null;
  targetMode: KpiTargetMode;
  presentToSmt: boolean | null;
  jointReporting: boolean;
  dataSource: string | null;
  evidence: string | null;
  comments: string | null;
  readiness: string | null;
  legacyOwnerText: string | null;
  owners: KpiPersonView[];
  custodians: KpiPersonView[];
  units: KpiUnitView[];
  /** Ordered labels of every missing item. */
  completeness: string[];
  status: KpiYearStatus;
  rowVersion: number;
  lastUpdated: { by: string | null; at: string | null };
  reports: number;
  sharedContributions: number;
}

/** K3. */
export interface KpiNextCode {
  code: string;
}

/** K10: one org unit of the year's structure. */
export interface KpiUnitOption {
  id: number;
  code: string;
  name: string;
  acronym: string | null;
  level: string | null;
  levelCode: string | null;
  parentId: number | null;
}

/** One contributing unit in a K4/K5 body. */
export interface KpiUnitPayload {
  orgUnitId: number;
  unitTarget?: number | null;
}

/** Fields shared by K4 and K5. An omitted field is unchanged on K5. Targets are JSON numbers (Yes/No sends 1/0). */
export interface KpiFieldsPayload {
  objectiveId?: number | null;
  unitValueId?: number | null;
  directionValueId?: number | null;
  frequencyValueId?: number | null;
  levelValueId?: number | null;
  baseline?: string | null;
  targetValue?: number | null;
  targetMode?: KpiTargetMode;
  presentToSmt?: boolean | null;
  jointReporting?: boolean;
  dataSource?: string | null;
  evidence?: string | null;
  calculationMethod?: string | null;
  comments?: string | null;
  owners?: string[];
  custodians?: string[];
  units?: KpiUnitPayload[];
}

/** K4 body. */
export interface CreateKpiPayload extends KpiFieldsPayload {
  portfolioId: number;
  year: number;
  indicatorElementId: number;
  statement: string;
}

/** K5 body. */
export interface UpdateKpiPayload extends KpiFieldsPayload {
  rowVersion: number;
  indicatorElementId?: number;
  statement?: string;
}

/**
 * `errorDetail.errors` of a `409` (design §4). A version conflict carries who and when (`changedAt` is ISO);
 * a lock conflict carries `retryable: true` and nothing else.
 */
export interface KpiConflictPayload {
  description: string;
  field?: string;
  changedBy?: string;
  changedAt?: string | null;
  rowVersion?: number;
  retryable?: boolean;
  /** R-RPT-001: the 409 of Publish and of an edit to a Published KPI year lists the labels of every missing item. */
  missing?: string[];
  /** R-RPT-001: the 409 of Back to draft carries the blocking report count. */
  reports?: number;
}

/** The three summary cards of the selected YEAR (R-KPI-018). */
export interface KpiCards {
  kpisDefined: { count: number; indicatorsWithKpis: number; indicatorsWithoutKpis: number };
  kpisToSmt: { count: number; indicatorsWithKpisNoneSelected: number };
  requiredDataMissing: { itemCount: number; kpisAffected: number };
}

/** K1. `deadline` is null when none is saved. `indicatorSmt` lists the indicators with at least one KPI in the year (R-KPI-010 warning data). */
export interface KpiYearView {
  year: number;
  deadline: string | null;
  rows: KpiListRow[];
  cards: KpiCards;
  indicatorSmt: { indicatorId: number; smtCount: number }[];
}

/** K9 body. An empty `text` clears the deadline. */
export interface KpiDeadlinePayload {
  portfolioId: number;
  year: number;
  text: string;
}

/** K9 response. `text` is null once cleared. */
export interface KpiDeadlineResult {
  text: string | null;
}

/** K6 response. */
export interface KpiDeletedResult {
  id: number;
}

/** K7 body. */
export interface KpiCarryForwardPayload {
  portfolioId: number;
  fromYear: number;
}

/** K7 response. `withoutObjective` counts copied rows whose objective has no same-code objective in the next year. */
export interface KpiCarryForwardResult {
  copied: number;
  withoutObjective: number;
}

export type KpiChangeAction = 'seed' | 'create' | 'update' | 'move' | 'delete' | 'carry_forward' | 'deadline' | 'publish' | 'unpublish';

/**
 * K8. One audit entry. `changes` is what the server stored, passed through untouched: field entries are `{ old, new }`,
 * but `coercions`, `code`, snapshots and keys this client does not know about also appear. `kpiId` and `code` are null on a deadline entry.
 */
export interface KpiChangeEntry {
  id: number;
  kpiId: number | null;
  code: string | null;
  action: KpiChangeAction;
  by: string | null;
  at: string;
  changes: Record<string, { old: unknown; new: unknown }>;
  /** Readable text for the fields of `changes` that hold an id or a carnet; a side is null when empty. Absent on older payloads. */
  display?: Record<string, { old: string | null; new: string | null }>;
}
