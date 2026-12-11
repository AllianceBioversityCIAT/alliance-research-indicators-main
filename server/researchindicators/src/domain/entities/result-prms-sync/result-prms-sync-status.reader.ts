import { Injectable, NotFoundException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { PrmsSyncOutcome } from '../../tools/prms-normalizer/enum/prms-sync-outcome.enum';
import { prmsExternalReferenceSql } from '../../tools/prms-normalizer/reference/prms-external-reference';
import { ReportingPlatformEnum } from '../results/enum/reporting-platform.enum';
import {
  PRMS_SYNC_HTTP_DESCRIPTIONS,
  PrmsSyncLastAttemptDto,
  PrmsSyncLastDecisionDto,
  PrmsSyncState,
  PrmsSyncStatusDto,
} from './dto/prms-sync.dto';
import { PrmsPushStatusReader } from './prms-push-status.reader';

const LAST_ATTEMPT_SQL = `
      SELECT
        attempt_number,
        outcome,
        http_status,
        request_id,
        failure_reason,
        environment,
        prms_type,
        created_at
      FROM result_prms_sync_log
      WHERE platform_code = (
              SELECT COALESCE(platform_code, 'STAR') FROM results WHERE result_id = ?
            )
        AND external_reference = (
              SELECT ${prmsExternalReferenceSql(
                'platform_code',
                'result_official_code',
              )}
              FROM results WHERE result_id = ?
            )
        AND result_year = (
              SELECT report_year_id FROM results WHERE result_id = ?
            )
        AND is_active = TRUE
      ORDER BY attempt_number DESC
      LIMIT 1
    `;

const RESULT_STATUS_SQL = `
      SELECT
        is_synced_to_prms,
        prms_result_code,
        platform_code,
        result_official_code,
        report_year_id
      FROM results
      WHERE result_id = ?
        AND is_active = TRUE
    `;

/**
 * T-11 amendment (owner-approved, 2026-09-23): `event_source = 'PRMS'` is
 * REQUIRED. Without it, T-11's own outbound `PENDING_REVIEW` rows —
 * `correlation_outcome = CORRELATED`, `duplicate_of_id IS NULL` (Pivot
 * decision 2) — satisfy every other predicate here and would be read back
 * as a PRMS verdict, breaking R-PWH-008 AC.3 (a result pushed ACCEPTED
 * with no inbound decision must report `last_decision: null`). Do not
 * widen beyond this one predicate — `findHistory` /
 * `findHistoryByResultCodeAndYear` ordering and duplicate filtering belong
 * to the UI spec, not here.
 *
 * Keyed on (`platform_code`, `result_official_code`, `result_year`) rather
 * than an internal id, resolved through `results` exactly as the sync-log
 * query above does: overwriting a version deletes the id permanently, and
 * `result_prms_sync_history` carries no `result_id` column at all. A NULL
 * platform on the result is STAR.
 */
const LAST_DECISION_SQL = `
      SELECT
        decision,
        decided_at,
        justification,
        prms_result_code,
        occurred_at
      FROM result_prms_sync_history
      WHERE platform_code = (
              SELECT COALESCE(platform_code, 'STAR') FROM results WHERE result_id = ?
            )
        AND result_official_code = (
              SELECT result_official_code FROM results WHERE result_id = ?
            )
        AND result_year = (
              SELECT report_year_id FROM results WHERE result_id = ?
            )
        AND correlation_outcome = 'CORRELATED'
        AND duplicate_of_id IS NULL
        AND event_source = 'PRMS'
      ORDER BY decided_at DESC
      LIMIT 1
    `;

const asBoolean = (value: unknown): boolean =>
  value === true || value === 1 || value === '1';

/** NULL `results.platform_code` is STAR, matching `loadGateSnapshot`. */
const platformCodeOf = (row: {
  platform_code?: unknown;
}): ReportingPlatformEnum => {
  const raw = row.platform_code;
  if (typeof raw !== 'string') {
    return ReportingPlatformEnum.STAR;
  }
  return raw as ReportingPlatformEnum;
};

/**
 * R-PRMS-014 read surface. Lives here (T-13) so the reviewed write-path
 * service/repos stay untouched. Column list is the exclusion: `request_payload`
 * is never selected and `mapLastAttempt` never copies unknown keys.
 */
export function mapLastAttempt(
  row: Record<string, unknown> | null | undefined,
): PrmsSyncLastAttemptDto | null {
  if (!row) {
    return null;
  }
  return {
    attempt_number: Number(row.attempt_number),
    outcome: row.outcome as PrmsSyncOutcome,
    http_status: row.http_status == null ? null : Number(row.http_status),
    request_id: typeof row.request_id === 'string' ? row.request_id : null,
    failure_reason:
      typeof row.failure_reason === 'string' ? row.failure_reason : null,
    environment: String(row.environment ?? ''),
    prms_type: typeof row.prms_type === 'string' ? row.prms_type : null,
    created_at: (row.created_at as Date | string) ?? '',
  };
}

export function deriveSyncState(
  isSyncedToPrms: boolean,
  lastAttempt: PrmsSyncLastAttemptDto | null,
): PrmsSyncState {
  if (isSyncedToPrms || lastAttempt?.outcome === PrmsSyncOutcome.ACCEPTED) {
    return 'synced';
  }
  if (
    lastAttempt == null ||
    lastAttempt.outcome === PrmsSyncOutcome.IN_FLIGHT
  ) {
    return 'never_synced';
  }
  return 'failed';
}

export function mapLastDecision(
  row: Record<string, unknown> | null | undefined,
): PrmsSyncLastDecisionDto | null {
  if (!row) {
    return null;
  }
  return {
    decision: typeof row.decision === 'string' ? row.decision : null,
    decided_at:
      row.decided_at == null ? null : (row.decided_at as Date | string),
    justification:
      typeof row.justification === 'string' ? row.justification : null,
    prms_result_code:
      row.prms_result_code == null ? null : Number(row.prms_result_code),
    delivery_received_at:
      row.occurred_at == null ? null : (row.occurred_at as Date | string),
  };
}

@Injectable()
export class ResultPrmsSyncStatusReader {
  constructor(
    private readonly dataSource: DataSource,
    private readonly pushStatusReader: PrmsPushStatusReader,
  ) {}

  async getStatus(
    resultId: number,
    pushYear?: number,
  ): Promise<PrmsSyncStatusDto> {
    const resultRows = await this.dataSource.query(RESULT_STATUS_SQL, [
      resultId,
    ]);
    const resultRow = resultRows[0] as
      | {
          is_synced_to_prms?: unknown;
          prms_result_code?: unknown;
          platform_code?: unknown;
          result_official_code?: string | number | null;
          report_year_id?: unknown;
        }
      | undefined;
    if (!resultRow) {
      throw new NotFoundException(PRMS_SYNC_HTTP_DESCRIPTIONS.notFound);
    }

    // Three times: platform, reference and year are each resolved from the
    // same `results` row the caller asked about.
    const attemptRows = await this.dataSource.query(LAST_ATTEMPT_SQL, [
      resultId,
      resultId,
      resultId,
    ]);
    const lastAttempt = mapLastAttempt(
      attemptRows[0] as Record<string, unknown> | undefined,
    );
    // Three placeholders: platform, official code and year are each resolved
    // through `results` by the same id, exactly as LAST_ATTEMPT_SQL does.
    const decisionRows = await this.dataSource.query(LAST_DECISION_SQL, [
      resultId,
      resultId,
      resultId,
    ]);
    const lastDecision = mapLastDecision(
      decisionRows[0] as Record<string, unknown> | undefined,
    );
    const isSynced = asBoolean(resultRow.is_synced_to_prms);
    const prmsResultCode =
      resultRow.prms_result_code == null
        ? null
        : Number(resultRow.prms_result_code);
    const reportYear =
      resultRow.report_year_id == null
        ? null
        : Number(resultRow.report_year_id);
    // pushYear names the status year only. The row still comes from the
    // guarded result id, and its report_year_id is the fallback (DD-5).
    // A history-read error is not caught here: the controller's existing
    // catch rethrows it as 500.
    const pushStatus = await this.pushStatusReader.read({
      platformCode: platformCodeOf(resultRow),
      resultOfficialCode:
        resultRow.result_official_code == null
          ? ''
          : String(resultRow.result_official_code),
      year: pushYear ?? reportYear ?? 0,
    });

    return {
      sync_state: deriveSyncState(isSynced, lastAttempt),
      is_synced_to_prms: isSynced,
      prms_result_code: prmsResultCode,
      last_attempt: lastAttempt,
      last_decision: lastDecision,
      push_status: pushStatus,
    };
  }
}
