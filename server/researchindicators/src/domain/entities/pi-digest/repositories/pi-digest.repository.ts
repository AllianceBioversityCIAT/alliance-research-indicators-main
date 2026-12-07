// @akili-spec changes/pi-activity-digest/pi-digest-aggregation
import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { prmsExternalReferenceSql } from '../../../tools/prms-normalizer/reference/prms-external-reference';
import { effectivePoolFundingContributorSql } from '../../../shared/utils/pool-funding.util';
import { PiDigestEventEnum } from '../enum/pi-digest-event.enum';
import { PiDigestPeriodBounds } from '../period/pi-digest-period';

export type PiDigestScope = { kind: 'all' } | { kind: 'pi'; carnet: string };

export interface PiDigestPortfolioRow {
  carnet: string;
  name: string;
  email: string;
  sec_user_id: number | null;
  project_code: string;
  project_title: string | null;
  project_created_at: string | null;
  active_delegate_count: number;
}

export interface PiDigestDelegateHistoryRow {
  carnet: string;
  project_code: string;
  project_title: string | null;
  action: 'assign' | 'revoke';
  delegate_name: string;
  delegate_email: string;
  actor_name: string;
  at: string | null;
}

export interface PiDigestResultEventRow {
  carnet: string;
  project_code: string;
  project_title: string | null;
  result_id: number;
  result_code: string;
  result_title: string | null;
  indicator: string | null;
  event: PiDigestEventEnum;
  at: string | null;
}

export interface PiDigestCounterRow {
  carnet: string;
  project_code: string;
  project_title: string | null;
  new_in_period: number;
  submitted_reporting_year: number;
}

export interface PiDigestResultRefRow {
  carnet: string;
  project_code: string;
  project_title: string | null;
  result_id: number;
  result_code: string;
  result_title: string | null;
  indicator: string | null;
}

export interface PiDigestBilateralRow extends PiDigestResultRefRow {
  source: 'STAR' | 'TIP';
}

export interface PiDigestPendingRows {
  results_pending_approval: PiDigestResultRefRow[];
  bilateral_not_synced: PiDigestBilateralRow[];
}

/**
 * TIMESTAMP to an ISO-8601 UTC string. Same shape as the monitor's utcIso:
 * the epoch comes from UNIX_TIMESTAMP, so the session time zone cannot move it.
 */
const utcIso = (expr: string): string =>
  `DATE_FORMAT(DATE_ADD(CAST('1970-01-01' AS DATETIME), INTERVAL FLOOR(UNIX_TIMESTAMP(${expr})) SECOND), '%Y-%m-%dT%H:%i:%sZ')`;

/** Half-open epoch bounds. Callers pass seconds, never a JS Date (C-1, W-1). */
const periodOn = (expr: string): string =>
  `UNIX_TIMESTAMP(${expr}) >= ? AND UNIX_TIMESTAMP(${expr}) < ?`;

const liveRowSql = (alias: string): string =>
  `${alias}.is_snapshot = 0 AND ${alias}.is_active = 1 AND COALESCE(${alias}.platform_code, 'STAR') IN ('STAR', 'TIP')`;

const resultCodeSql = (alias: string): string =>
  `CONCAT(COALESCE(${alias}.platform_code, 'STAR'), '-', ${alias}.result_official_code)`;

/**
 * One primary active contract: the lowest result_contract_id (C-3, A-13).
 * `result_contracts` is named once. A second alias cannot be opened when the
 * harness table is TEMPORARY (MySQL 1137). Dropping `ranked.rn = 1` fans the
 * result onto every primary contract.
 */
const contractJoinSql = (resultAlias: string): string => `
  INNER JOIN (
    SELECT ranked.result_contract_id, ranked.result_id, ranked.contract_id
    FROM (
      SELECT
        rc_inner.result_contract_id,
        rc_inner.result_id,
        rc_inner.contract_id,
        ROW_NUMBER() OVER (
          PARTITION BY rc_inner.result_id
          ORDER BY rc_inner.result_contract_id
        ) AS rn
      FROM result_contracts rc_inner
      WHERE rc_inner.is_primary = 1
        AND rc_inner.is_active = 1
    ) ranked
    WHERE ranked.rn = 1
  ) rc ON rc.result_id = ${resultAlias}.result_id
  INNER JOIN agresso_contracts ac
    ON ac.agreement_id = rc.contract_id
   AND ac.is_active = 1`;

/** A lead with no staff row has no name, so the project is not a portfolio row (R-5). */
const staffGateSql = `EXISTS (
  SELECT 1 FROM alliance_user_staff staff_gate
  WHERE staff_gate.carnet = ac.projectLeadId
)`;

/**
 * Event date of a status-history row. custom_date wins when set (C-5, J-2).
 */
const historyWhenSql = 'COALESCE(sh.custom_date, sh.created_at)';

/**
 * TIP arrival is the live knowledge-product stamp, never results.created_at (DD-12).
 */
const tipArrivalSql = 'kp.created_at';

/**
 * Latest correlated PRMS verdict. Copied in shape from the monitor
 * (history filters, order, and the unicode_520 cast of the official code).
 */
const latestPrmsStatusSql = (alias: string): string => `(
  SELECT h.status
  FROM result_prms_sync_history h
  WHERE h.result_official_code = (CAST(${alias}.result_official_code AS CHAR CHARACTER SET utf8mb4) COLLATE utf8mb4_unicode_520_ci)
    AND h.result_year = ${alias}.report_year_id
    AND h.correlation_outcome = 'CORRELATED'
    AND h.duplicate_of_id IS NULL
    AND h.is_active = 1
    AND h.status IS NOT NULL
  ORDER BY COALESCE(h.decided_at, h.occurred_at) DESC, h.id DESC
  LIMIT 1
)`;

const asNumber = (value: unknown): number => Number(value);

const asNumberOrNull = (value: unknown): number | null =>
  value == null ? null : Number(value);

const asString = (value: unknown): string =>
  value == null ? '' : String(value);

const asStringOrNull = (value: unknown): string | null =>
  value == null ? null : String(value);

const asEvent = (value: unknown): PiDigestEventEnum => {
  const text = String(value);
  if (!Object.values(PiDigestEventEnum).includes(text as PiDigestEventEnum)) {
    throw new Error(`Unexpected PI digest event "${text}"`);
  }
  return text as PiDigestEventEnum;
};

const asAction = (value: unknown): 'assign' | 'revoke' => {
  const text = String(value);
  if (text !== 'assign' && text !== 'revoke') {
    throw new Error(`Unexpected delegate action "${text}"`);
  }
  return text;
};

const asSource = (value: unknown): 'STAR' | 'TIP' => {
  const text = String(value);
  if (text !== 'STAR' && text !== 'TIP') {
    throw new Error(`Unexpected result source "${text}"`);
  }
  return text;
};

/**
 * Read-only portfolio queries for the PI activity digest (design §5, Q1–Q7).
 * Every value that comes from a caller is a bound parameter. Aliases interpolated
 * into SQL are literals owned by this file.
 */
@Injectable()
export class PiDigestRepository {
  constructor(private readonly dataSource: DataSource) {}

  /**
   * Q1. Every active project of the scope. `period` is accepted so every
   * query shares the call shape; new-project classification uses the returned
   * stamp and is the assembler's (DD-8).
   */
  async findPortfolio(
    scope: PiDigestScope,
    _period: PiDigestPeriodBounds,
  ): Promise<PiDigestPortfolioRow[]> {
    const scoped = this.scopeOn(scope);
    const rows = await this.select(
      `SELECT
        ac.projectLeadId AS carnet,
        picked.name AS name,
        picked.email AS email,
        picked.sec_user_id AS sec_user_id,
        ac.agreement_id AS project_code,
        ac.description AS project_title,
        ${utcIso('ac.created_at')} AS project_created_at,
        (
          SELECT COUNT(*)
          FROM pi_delegates pd
          WHERE pd.project_id = ac.agreement_id
            AND pd.is_active = 1
        ) AS active_delegate_count
      FROM agresso_contracts ac
      INNER JOIN LATERAL (
        SELECT
          CONCAT(aus.first_name, ' ', aus.last_name) AS name,
          TRIM(aus.email) AS email,
          su.sec_user_id AS sec_user_id
        FROM alliance_user_staff aus
        LEFT JOIN sec_users su
          ON LOWER(TRIM(su.email)) = LOWER(TRIM(aus.email))
        WHERE aus.carnet = ac.projectLeadId
        ORDER BY aus.created_at ASC, aus.email ASC, su.sec_user_id ASC
        LIMIT 1
      ) picked ON TRUE
      WHERE ac.is_active = 1
        AND ${scoped.sql}
      ORDER BY ac.agreement_id ASC`,
      scoped.params,
    );
    return rows.map((row) => ({
      carnet: asString(row.carnet),
      name: asString(row.name),
      email: asString(row.email),
      sec_user_id: asNumberOrNull(row.sec_user_id),
      project_code: asString(row.project_code),
      project_title: asStringOrNull(row.project_title),
      project_created_at: asStringOrNull(row.project_created_at),
      active_delegate_count: asNumber(row.active_delegate_count),
    }));
  }

  /** Q2. Assign and revoke rows whose created_at falls in [start, end). */
  async findDelegateHistory(
    scope: PiDigestScope,
    period: PiDigestPeriodBounds,
  ): Promise<PiDigestDelegateHistoryRow[]> {
    const scoped = this.scopeOn(scope);
    const rows = await this.select(
      `SELECT
        ac.projectLeadId AS carnet,
        ac.agreement_id AS project_code,
        ac.description AS project_title,
        h.action AS action,
        JSON_UNQUOTE(JSON_EXTRACT(
          people.bag, CONCAT('\$."', h.delegate_user_id, '".name')
        )) AS delegate_name,
        JSON_UNQUOTE(JSON_EXTRACT(
          people.bag, CONCAT('\$."', h.delegate_user_id, '".email')
        )) AS delegate_email,
        JSON_UNQUOTE(JSON_EXTRACT(
          people.bag, CONCAT('\$."', h.created_by, '".name')
        )) AS actor_name,
        ${utcIso('h.created_at')} AS at
      FROM pi_delegate_history h
      INNER JOIN agresso_contracts ac
        ON ac.agreement_id = h.project_id
       AND ac.is_active = 1
      LEFT JOIN LATERAL (
        SELECT JSON_OBJECTAGG(
          su.sec_user_id,
          JSON_OBJECT(
            'name', CONCAT(su.first_name, ' ', su.last_name),
            'email', su.email
          )
        ) AS bag
        FROM sec_users su
        WHERE su.sec_user_id IN (h.created_by, h.delegate_user_id)
      ) people ON TRUE
      WHERE ${periodOn('h.created_at')}
        AND ${staffGateSql}
        AND ${scoped.sql}
      ORDER BY h.created_at ASC, h.pi_delegate_history_id ASC`,
      [...this.epochs(period), ...scoped.params],
    );
    return rows.map((row) => ({
      carnet: asString(row.carnet),
      project_code: asString(row.project_code),
      project_title: asStringOrNull(row.project_title),
      action: asAction(row.action),
      delegate_name: asString(row.delegate_name),
      delegate_email: asString(row.delegate_email),
      actor_name: asString(row.actor_name),
      at: asStringOrNull(row.at),
    }));
  }

  /**
   * Q3. Approved and OICR-approved events. History stays only when
   * sh.result_id is the live row (J-1). One row per live result and status
   * (C-4); the date is the latest in-period stamp. `results` is named once.
   */
  async findStatusEvents(
    scope: PiDigestScope,
    period: PiDigestPeriodBounds,
  ): Promise<PiDigestResultEventRow[]> {
    const scoped = this.scopeOn(scope);
    const rows = await this.select(
      `SELECT
        ac.projectLeadId AS carnet,
        ac.agreement_id AS project_code,
        ac.description AS project_title,
        live.result_id AS result_id,
        ${resultCodeSql('live')} AS result_code,
        live.title AS result_title,
        i.name AS indicator,
        CASE sh.to_status_id
          WHEN 6 THEN '${PiDigestEventEnum.APPROVED}'
          WHEN 10 THEN '${PiDigestEventEnum.OICR_APPROVED}'
        END AS event,
        ${utcIso(`MAX(${historyWhenSql})`)} AS at
      FROM results live
      INNER JOIN submission_history sh
        ON sh.result_id = live.result_id
       AND sh.is_active = 1
       AND sh.to_status_id IN (6, 10)
      ${contractJoinSql('live')}
      LEFT JOIN indicators i ON i.indicator_id = live.indicator_id
      WHERE ${liveRowSql('live')}
        AND ${periodOn(historyWhenSql)}
        AND ${staffGateSql}
        AND ${scoped.sql}
      GROUP BY
        ac.projectLeadId,
        ac.agreement_id,
        ac.description,
        live.result_id,
        live.platform_code,
        live.result_official_code,
        live.title,
        i.name,
        sh.to_status_id
      ORDER BY ac.agreement_id ASC, live.result_id ASC, sh.to_status_id ASC`,
      [...this.epochs(period), ...scoped.params],
    );
    return rows.map((row) => this.mapEvent(row));
  }

  /** Q4. TIP completions dated by the live knowledge-product stamp (DD-12). */
  async findTipCompletions(
    scope: PiDigestScope,
    period: PiDigestPeriodBounds,
  ): Promise<PiDigestResultEventRow[]> {
    const scoped = this.scopeOn(scope);
    const rows = await this.select(
      `SELECT
        ac.projectLeadId AS carnet,
        ac.agreement_id AS project_code,
        ac.description AS project_title,
        r.result_id AS result_id,
        ${resultCodeSql('r')} AS result_code,
        r.title AS result_title,
        i.name AS indicator,
        '${PiDigestEventEnum.COMPLETED_IN_TIP}' AS event,
        ${utcIso(tipArrivalSql)} AS at
      FROM results r
      INNER JOIN result_knowledge_products kp ON kp.result_id = r.result_id
      ${contractJoinSql('r')}
      LEFT JOIN indicators i ON i.indicator_id = r.indicator_id
      WHERE ${liveRowSql('r')}
        AND COALESCE(r.platform_code, 'STAR') = 'TIP'
        AND r.result_status_id = 20
        AND ${periodOn(tipArrivalSql)}
        AND ${staffGateSql}
        AND ${scoped.sql}
      ORDER BY ac.agreement_id ASC, r.result_id ASC`,
      [...this.epochs(period), ...scoped.params],
    );
    return rows.map((row) => this.mapEvent(row));
  }

  /**
   * Q5. One row per live result with an ACCEPTED sync log in the period.
   * DISTINCT collapses repeated log rows (W-8). The reference is
   * prmsExternalReferenceSql (DD-6).
   */
  async findPrmsAccepted(
    scope: PiDigestScope,
    period: PiDigestPeriodBounds,
  ): Promise<PiDigestResultEventRow[]> {
    const scoped = this.scopeOn(scope);
    const reference = prmsExternalReferenceSql(
      'r.platform_code',
      'r.result_official_code',
    );
    const rows = await this.select(
      `SELECT DISTINCT
        sync_rows.carnet AS carnet,
        sync_rows.project_code AS project_code,
        sync_rows.project_title AS project_title,
        sync_rows.result_id AS result_id,
        sync_rows.result_code AS result_code,
        sync_rows.result_title AS result_title,
        sync_rows.indicator AS indicator,
        sync_rows.event AS event,
        sync_rows.at AS at
      FROM (
        SELECT
          ac.projectLeadId AS carnet,
          ac.agreement_id AS project_code,
          ac.description AS project_title,
          r.result_id AS result_id,
          ${resultCodeSql('r')} AS result_code,
          r.title AS result_title,
          i.name AS indicator,
          '${PiDigestEventEnum.SYNCED_TO_PRMS}' AS event,
          ${utcIso('MAX(l.created_at) OVER (PARTITION BY r.result_id)')} AS at
        FROM results r
        INNER JOIN result_prms_sync_log l
          ON l.external_reference = ${reference}
         AND l.platform_code = COALESCE(r.platform_code, 'STAR')
         AND l.result_year = r.report_year_id
         AND l.outcome = 'ACCEPTED'
         AND l.is_active = 1
         AND ${periodOn('l.created_at')}
        ${contractJoinSql('r')}
        LEFT JOIN indicators i ON i.indicator_id = r.indicator_id
        WHERE ${liveRowSql('r')}
          AND ${staffGateSql}
          AND ${scoped.sql}
      ) sync_rows
      ORDER BY sync_rows.project_code ASC, sync_rows.result_id ASC`,
      [...this.epochs(period), ...scoped.params],
    );
    return rows.map((row) => this.mapEvent(row));
  }

  /**
   * Q6. Per project: results new in the period, and results submitted in
   * `reportingYear`. The year is the resolver value for this call; this query
   * does not read app_config itself (NFR-PDG-003).
   */
  async findResultCounters(
    scope: PiDigestScope,
    period: PiDigestPeriodBounds,
    reportingYear: number,
  ): Promise<PiDigestCounterRow[]> {
    const scoped = this.scopeOn(scope);
    const [start, end] = this.epochs(period);
    const rows = await this.select(
      `SELECT
        ac.projectLeadId AS carnet,
        ac.agreement_id AS project_code,
        ac.description AS project_title,
        COUNT(DISTINCT CASE
          WHEN COALESCE(r.platform_code, 'STAR') = 'TIP'
           AND ${periodOn(tipArrivalSql)}
          THEN r.result_id
          WHEN COALESCE(r.platform_code, 'STAR') = 'STAR'
           AND ${periodOn('r.created_at')}
          THEN r.result_id
        END) AS new_in_period,
        COUNT(DISTINCT CASE
          WHEN r.report_year_id = ?
           AND r.result_status_id NOT IN (1, 4, 5, 7, 9)
          THEN r.result_id
        END) AS submitted_reporting_year
      FROM results r
      LEFT JOIN result_knowledge_products kp ON kp.result_id = r.result_id
      ${contractJoinSql('r')}
      WHERE ${liveRowSql('r')}
        AND ${staffGateSql}
        AND ${scoped.sql}
      GROUP BY ac.projectLeadId, ac.agreement_id, ac.description
      ORDER BY ac.agreement_id ASC`,
      [start, end, start, end, reportingYear, ...scoped.params],
    );
    return rows.map((row) => ({
      carnet: asString(row.carnet),
      project_code: asString(row.project_code),
      project_title: asStringOrNull(row.project_title),
      new_in_period: asNumber(row.new_in_period),
      submitted_reporting_year: asNumber(row.submitted_reporting_year),
    }));
  }

  /**
   * Q7. State at generation time. `end` is not applied (W-2): a result submitted
   * before the period is still pending.
   */
  async findPending(scope: PiDigestScope): Promise<PiDigestPendingRows> {
    const scoped = this.scopeOn(scope);
    const rows = await this.select(
      `SELECT
        ac.projectLeadId AS carnet,
        ac.agreement_id AS project_code,
        ac.description AS project_title,
        r.result_id AS result_id,
        ${resultCodeSql('r')} AS result_code,
        r.title AS result_title,
        i.name AS indicator,
        CASE
          WHEN r.result_status_id = 2 THEN 'pending_approval'
          ELSE 'bilateral_not_synced'
        END AS kind,
        CASE
          WHEN r.result_status_id = 2 THEN CAST(NULL AS CHAR(4))
          ELSE CAST(COALESCE(r.platform_code, 'STAR') AS CHAR(4))
        END AS source
      FROM (
        SELECT
          base.result_id AS result_id,
          base.result_official_code AS result_official_code,
          base.title AS title,
          base.indicator_id AS indicator_id,
          base.report_year_id AS report_year_id,
          base.result_status_id AS result_status_id,
          base.is_snapshot AS is_snapshot,
          base.is_active AS is_active,
          base.platform_code AS platform_code,
          base.is_synced_to_prms AS is_synced_to_prms,
          MAX(base.is_synced_to_prms) OVER (
            PARTITION BY COALESCE(base.platform_code, 'STAR'),
              base.result_official_code,
              base.report_year_id
          ) AS family_synced
        FROM results base
        WHERE base.is_active = 1
      ) r
      ${contractJoinSql('r')}
      LEFT JOIN indicators i ON i.indicator_id = r.indicator_id
      WHERE ${liveRowSql('r')}
        AND ${staffGateSql}
        AND ${scoped.sql}
        AND (
          r.result_status_id = 2
          OR (
            r.result_status_id IN (6, 20)
            AND ${effectivePoolFundingContributorSql('ac')}
            AND (
              r.family_synced = 0
              OR UPPER(COALESCE(${latestPrmsStatusSql('r')}, '')) = 'REJECTED'
            )
          )
        )
      ORDER BY project_code ASC, result_id ASC`,
      scoped.params,
    );
    const results_pending_approval: PiDigestResultRefRow[] = [];
    const bilateral_not_synced: PiDigestBilateralRow[] = [];
    for (const row of rows) {
      const ref = this.mapRef(row);
      if (row.kind === 'bilateral_not_synced') {
        bilateral_not_synced.push({ ...ref, source: asSource(row.source) });
      } else {
        results_pending_approval.push(ref);
      }
    }
    return { results_pending_approval, bilateral_not_synced };
  }

  private scopeOn(scope: PiDigestScope): { sql: string; params: unknown[] } {
    if (scope.kind === 'all') {
      return { sql: '1 = 1', params: [] };
    }
    return { sql: 'ac.projectLeadId = ?', params: [scope.carnet] };
  }

  private epochs(period: PiDigestPeriodBounds): [number, number] {
    return [
      Math.floor(period.start.getTime() / 1000),
      Math.floor(period.end.getTime() / 1000),
    ];
  }

  private async select(
    sql: string,
    params: unknown[],
  ): Promise<Record<string, unknown>[]> {
    return this.dataSource.query(sql, params);
  }

  private mapRef(row: Record<string, unknown>): PiDigestResultRefRow {
    return {
      carnet: asString(row.carnet),
      project_code: asString(row.project_code),
      project_title: asStringOrNull(row.project_title),
      result_id: asNumber(row.result_id),
      result_code: asString(row.result_code),
      result_title: asStringOrNull(row.result_title),
      indicator: asStringOrNull(row.indicator),
    };
  }

  private mapEvent(row: Record<string, unknown>): PiDigestResultEventRow {
    return {
      ...this.mapRef(row),
      event: asEvent(row.event),
      at: asStringOrNull(row.at),
    };
  }
}
