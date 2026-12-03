import { HttpStatus } from '@nestjs/common';
import { IndicatorsEnum } from '../../indicators/enum/indicators.enum';
import { ResultStatusEnum } from '../../result-status/enum/result-status.enum';
import { IndicatorTypeHomologation } from '../../../tools/prms-normalizer/homologation/indicator-type.homologation';
import { PrmsPushStatus } from './prms-push-status';

/**
 * Eligibility facts the gate evaluates. T-11 loads them; this module does not
 * query, persist, or call transport (design.md §5.1, T-10 scope).
 */
export interface SyncGateSnapshot {
  exists: boolean;
  is_synced_to_prms: boolean;
  result_status_id: number | null;
  pool_funding_alignment_green: boolean;
  primary_contract: {
    agreement_id: string;
    is_pool_funding_contributor: boolean;
  } | null;
  indicator_id: number | null;
  /** Resolved PRMS `policy_type.id`. Null when the result is not a policy change. */
  prms_policy_type_id: number | null;
  /**
   * PRMS-sync-button flag (R-PFT-004). `false` only when app_config stores the
   * exact disable string; a missing or unreadable row is enabled (R-PFT-003).
   */
  prms_sync_button_enabled: boolean;
  /**
   * `results.report_year_id`. Optional so existing snapshot builders compile
   * (D-6). A null year is a mismatch when `reporting_year` is present.
   * Raw SQL can surface the column as a string; the gate compares with Number().
   */
  report_year?: number | null;
  /**
   * Configured reporting year from ReportingYearResolver. Absent → the
   * `reporting_year` gate passes (D-6).
   */
  reporting_year?: number;
  /**
   * `results.platform_code`. Optional so existing snapshot literals compile
   * (JD-12). Absent is not TIP.
   */
  platform_code?: string | null;
  /**
   * Who is asking the gate. Absent is the HTTP route (`'HTTP'`, DD-1).
   * Only server code sets `'TIP_SYNC'`; the column is not stored.
   */
  origin?: 'HTTP' | 'TIP_SYNC';
  /**
   * Year's PRMS push status from `PrmsPushStatusReader`. Absent passes,
   * so snapshot literals written before this field still compile (JD-12).
   */
  prms_push_status?: PrmsPushStatus;
  /**
   * `results.is_snapshot`. Absent passes (JD-12 convention), so literals written
   * before this field still compile. `loadGateSnapshot` always sets it.
   */
  // @akili-spec changes/prms-auto-sync
  is_snapshot?: boolean;
}

export type SyncGateEntryId =
  | 'feature_enabled'
  | 'result_exists'
  | 'must_be_version'
  | 'not_already_synced'
  | 'prms_resubmittable'
  | 'reporting_year'
  | 'approved'
  | 'alignment_green'
  | 'pool_funding_contributor'
  | 'indicator_mappable'
  | 'policy_type_not_gated';

export interface SyncGateEntry {
  id: SyncGateEntryId;
  httpStatus: number;
  description: string | ((snapshot: SyncGateSnapshot) => string);
  fails: (snapshot: SyncGateSnapshot) => boolean;
  /**
   * JD-3: a refusal that is not a verdict about the result writes no log row
   * (feature_enabled, result_exists, not_already_synced, prms_resubmittable,
   * reporting_year).
   * Later entries write REFUSED_BY_STAR.
   */
  persistsRow: boolean;
}

export interface SyncGateDecision {
  allowed: boolean;
  entryId: SyncGateEntryId | null;
  httpStatus: number | null;
  description: string | null;
  persistsRow: boolean;
}

const UNMAPPABLE_INDICATORS = new Set<number>([
  IndicatorsEnum.KNOWLEDGE_PRODUCT,
  IndicatorsEnum.OICR,
]);

/**
 * TIP equivalences apply only to the TIP sync's push (R-TPP-003, DD-1).
 * Platform alone would also lift the HTTP route; origin alone would lift STAR.
 */
export function isTipSyncPush(snapshot: SyncGateSnapshot): boolean {
  return snapshot.origin === 'TIP_SYNC' && snapshot.platform_code === 'TIP';
}

/** PRMS `policy_type.id = 1` — Program, Budget, or Investment (D-2). */
const PRMS_POLICY_TYPE_PROGRAM_BUDGET_OR_INVESTMENT = 1;

const reportingYearDescription = (snapshot: SyncGateSnapshot): string => {
  const resultYear =
    snapshot.report_year == null ? 'null' : String(snapshot.report_year);
  return `Result year ${resultYear} is not the reporting year ${snapshot.reporting_year}`;
};

const prmsResubmitDescription = (
  label: 'Pending Review' | 'Approved',
): string =>
  `This result cannot be resubmitted to PRMS: its PRMS status is ${label}. Only results rejected in PRMS can be resubmitted.`;

const prmsResubmittableDescription = (snapshot: SyncGateSnapshot): string =>
  prmsResubmitDescription(
    snapshot.prms_push_status?.status === 'approved'
      ? 'Approved'
      : 'Pending Review',
  );

const contractDescription = (snapshot: SyncGateSnapshot): string => {
  const agreementId = snapshot.primary_contract?.agreement_id;
  if (agreementId) {
    return `Primary contract ${agreementId} is not a pool-funding contributor`;
  }
  return 'Primary contract is missing or is not a pool-funding contributor';
};

/**
 * Ordered refusal list (design.md §5.1). Data, not scattered conditionals.
 * Evaluate first-failure-wins. Lifting a gated type is removing one entry
 * (QA-5 / family R-F6).
 */
export const SYNC_GATE_ENTRIES: readonly SyncGateEntry[] = [
  {
    id: 'feature_enabled',
    httpStatus: HttpStatus.SERVICE_UNAVAILABLE,
    description:
      'PRMS sync is disabled as an administrative pause and is temporarily unavailable',
    fails: (snapshot) => snapshot.prms_sync_button_enabled === false,
    persistsRow: false,
  },
  {
    id: 'result_exists',
    httpStatus: HttpStatus.NOT_FOUND,
    description: 'Result not found',
    fails: (snapshot) => !snapshot.exists,
    persistsRow: false,
  },
  // @akili-spec changes/prms-auto-sync
  {
    id: 'must_be_version',
    httpStatus: HttpStatus.CONFLICT,
    description:
      'Only the result version can be sent to PRMS. Open the approved version of this result and try again.',
    fails: (snapshot) =>
      snapshot.is_snapshot === false && !isTipSyncPush(snapshot),
    persistsRow: false,
  },
  {
    id: 'not_already_synced',
    httpStatus: HttpStatus.CONFLICT,
    description: 'Result is already synced to PRMS',
    fails: (snapshot) => snapshot.is_synced_to_prms === true,
    persistsRow: false,
  },
  // @akili-spec changes/prms-pending-review-lock
  {
    id: 'prms_resubmittable',
    httpStatus: HttpStatus.CONFLICT,
    description: prmsResubmittableDescription,
    fails: (snapshot) =>
      snapshot.prms_push_status != null &&
      snapshot.prms_push_status.resubmittable === false,
    persistsRow: false,
  },
  {
    id: 'reporting_year',
    httpStatus: HttpStatus.CONFLICT,
    description: reportingYearDescription,
    fails: (snapshot) =>
      snapshot.reporting_year !== undefined &&
      Number(snapshot.report_year) !== snapshot.reporting_year,
    persistsRow: false,
  },
  {
    id: 'approved',
    httpStatus: HttpStatus.UNPROCESSABLE_ENTITY,
    description:
      'Result is not Approved; only results with result_status_id = 6 can be sent to PRMS',
    fails: (snapshot) =>
      snapshot.result_status_id !== ResultStatusEnum.APPROVED &&
      !(
        isTipSyncPush(snapshot) &&
        snapshot.result_status_id === ResultStatusEnum.COMPLETED_IN_TIP
      ),
    persistsRow: true,
  },
  {
    id: 'alignment_green',
    httpStatus: HttpStatus.UNPROCESSABLE_ENTITY,
    description: 'Pool Funding Alignment is not green-checked',
    fails: (snapshot) => snapshot.pool_funding_alignment_green !== true,
    persistsRow: true,
  },
  {
    id: 'pool_funding_contributor',
    httpStatus: HttpStatus.UNPROCESSABLE_ENTITY,
    description: contractDescription,
    fails: (snapshot) =>
      snapshot.primary_contract?.is_pool_funding_contributor !== true,
    persistsRow: true,
  },
  {
    id: 'indicator_mappable',
    httpStatus: HttpStatus.UNPROCESSABLE_ENTITY,
    description:
      'Indicator is unmappable to a PRMS type; Knowledge Product and OICR cannot be sent',
    fails: (snapshot) => {
      if (snapshot.indicator_id == null) {
        return true;
      }
      if (
        isTipSyncPush(snapshot) &&
        snapshot.indicator_id === IndicatorsEnum.KNOWLEDGE_PRODUCT
      ) {
        return false;
      }
      if (UNMAPPABLE_INDICATORS.has(snapshot.indicator_id)) {
        return true;
      }
      return IndicatorTypeHomologation[snapshot.indicator_id] == null;
    },
    persistsRow: true,
  },
  // LIFTED 2026-09-18. The `indicator_not_gated` entry refused EVERY Innovation
  // Use unconditionally -- its `fails` only asked "is the indicator Innovation
  // Use?" and never looked at usd_budget or is_determined, despite what its
  // description claimed. It was a placeholder pending confirmation from PRMS that
  // those investment declarations are actually required, and STAR refusing the
  // send locally meant that question could never be answered: PRMS never saw a
  // payload. Removed so the real PRMS contract decides. Per family R-F6 / QA-5
  // this costs exactly one list entry and zero builder changes -- the Innovation
  // Use builder was always built and unit-tested. If PRMS does reject these, the
  // rejection arrives as REJECTED_BY_PRMS with PRMS's own reason, which is the
  // evidence this gate was standing in for.
  {
    id: 'policy_type_not_gated',
    httpStatus: HttpStatus.UNPROCESSABLE_ENTITY,
    description:
      'Policy type Program, Budget, or Investment is gated: STAR holds no status_amount or amount fields',
    fails: (snapshot) =>
      snapshot.prms_policy_type_id ===
      PRMS_POLICY_TYPE_PROGRAM_BUDGET_OR_INVESTMENT,
    persistsRow: true,
  },
];

export function evaluateSyncGate(
  snapshot: SyncGateSnapshot,
  entries: readonly SyncGateEntry[] = SYNC_GATE_ENTRIES,
): SyncGateDecision {
  for (const entry of entries) {
    if (entry.fails(snapshot)) {
      const description =
        typeof entry.description === 'function'
          ? entry.description(snapshot)
          : entry.description;
      return {
        allowed: false,
        entryId: entry.id,
        httpStatus: entry.httpStatus,
        description,
        persistsRow: entry.persistsRow,
      };
    }
  }
  return {
    allowed: true,
    entryId: null,
    httpStatus: null,
    description: null,
    persistsRow: false,
  };
}
