// @akili-spec institutional-performance/institutional-indicators
import {
  KpiChangeAction,
  KpiTargetMode,
  KpiYearStatus,
} from './institutional-kpis.types';
import { KpiYearPhase } from './kpi-year-phase.util';

/** K0 (design 4): the year selector of the setup page. */
export interface KpiContext {
  currentYear: number;
  startYear: number;
  endYear: number;
  /**
   * One row per portfolio year; `count` = KPI years of that year (JD-3);
   * `phase` is relative to the reporting year, `null` when it is unset.
   */
  years: Array<{ year: number; count: number; phase: KpiYearPhase | null }>;
  /**
   * The reporting year when it is in range, else the current year when it is
   * in range, else the first year (R-KRY-003).
   */
  defaultYear: number;
  /** The KPI reporting year (`app_config`); `null` when unset or unusable. */
  reportingYear: number | null;
}

/** One control-list value with its typed metadata (design 4, K2). */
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
  /** An inactive person already stored stays and is shown as inactive (R-KPI-011). */
  isActive: boolean;
}

export interface KpiUnitView {
  orgUnitId: number;
  code: string | null;
  name: string;
  acronym: string | null;
  /** `false`: the unit is not in the KPI year's structure (R-KPI-012). */
  inYearStructure: boolean;
  /** As stored; a Yes/No unit reads 1 or 0 (`unit.metadata.value_type`; design §3.1 / D-KPI-5, amended at T-09). */
  unitTarget: number | null;
}

export interface KpiIndicatorView {
  id: number;
  code: string;
  name: string;
  /** Ancestors of the indicator, area first (`area > dimension > indicator`). */
  path: Array<{ id: number; code: string; name: string }>;
}

export interface KpiObjectiveView {
  id: number;
  code: string;
  statement: string;
}

/**
 * K2 / K11 (design 4). Targets are the stored numbers: a Yes/No unit reads 1
 * or 0 and the client maps them through `unit.metadata.value_type` (design
 * §3.1 / D-KPI-5, amended at T-09).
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
  /** Ordered labels of every missing item (R-KPI-006, design 5.2). */
  completeness: string[];
  /** Publication status (R-RPT-001); a Draft never reaches Report KPIs (R-RPT-003). */
  status: KpiYearStatus;
  rowVersion: number;
  lastUpdated: { by: string | null; at: string | null };
  /** From the report-count seam (R-KPI-021); 0 with no provider. */
  reports: number;
  sharedContributions: number;
}

/** One row of K1: the list columns, without the long texts. */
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
  completeness: string[];
  status: KpiYearStatus;
}

/** The three summary cards of the selected YEAR, never of a page (R-KPI-018). */
export interface KpiCards {
  kpisDefined: {
    count: number;
    indicatorsWithKpis: number;
    indicatorsWithoutKpis: number;
  };
  kpisToSmt: {
    count: number;
    /** Indicators with KPIs in the year and no KPI presented to the SMT. */
    indicatorsWithKpisNoneSelected: number;
  };
  requiredDataMissing: {
    /** Sum of every row's missing items. */
    itemCount: number;
    /** Rows with at least one missing item. */
    kpisAffected: number;
  };
}

/** K1 (design 4). */
export interface KpiYearList {
  year: number;
  deadline: string | null;
  rows: KpiListRow[];
  cards: KpiCards;
  /** Indicators with at least one KPI in the year. */
  indicatorSmt: Array<{ indicatorId: number; smtCount: number }>;
}

/**
 * K8 (design 4). `changes` is returned exactly as stored, unknown keys
 * included (`coercions`, `code`, snapshots): the client renders them. A
 * `deadline` entry has `kpiId` and `code` null.
 */
export interface KpiChangeEntry {
  id: number;
  kpiId: number | null;
  code: string | null;
  action: KpiChangeAction;
  by: string | null;
  at: string;
  changes: Record<string, { old: unknown; new: unknown }>;
  /**
   * Human-readable text for the fields of `changes` that hold an id or a
   * carnet (indicator, objective, control-list values, units, people) and
   * for `targetMode`, as the editor shows them. Additive: `changes` stays as
   * stored, a field without a reference has no entry, a side that is empty is
   * null. A reference whose row no longer exists reads `#<id> (removed)`.
   */
  display: Record<string, { old: string | null; new: string | null }>;
}

/** K10 (design 4): a projection of the org year view (P-9). */
export interface KpiUnitOption {
  id: number;
  code: string;
  name: string;
  acronym: string | null;
  /** Display name of the level, as the year view holds it. */
  level: string | null;
  levelCode: string | null;
  parentId: number | null;
}
