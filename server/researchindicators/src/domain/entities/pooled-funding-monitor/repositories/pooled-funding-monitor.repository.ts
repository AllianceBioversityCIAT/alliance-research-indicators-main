import { Injectable } from '@nestjs/common';
import { DataSource, DeepPartial } from 'typeorm';
import { ResultStatusConfig } from '../../result-status/entities/result-status.entity';
import { effectivePoolFundingContributorSql } from '../../../shared/utils/pool-funding.util';
import { currentReportingYearSql } from '../../../shared/utils/reporting-year.resolver';
import { PfmRawRow } from '../derivation/pfm-derivation';
import { PfmScopeEnum } from '../enum/pfm-scope.enum';
import { UserStatusEnum } from '../../users/enum/user-status.enum';
import {
  formatLastFirstName,
  formatPersonName,
} from '../../../shared/utils/name-format.util';
import { AppConfigKey } from '../../app-config/enum/app-config-key.enum';
import { LoggerUtil } from '../../../shared/utils/logger.util';

// @akili-spec docs/specs/bilateral/prms-sync/pooled-funding-monitor — T-02

/**
 * Who the base query is scoped to. `mine` carries the AUTHENTICATED user's
 * `sec_user_id` only (NFR-PFM-001): the carnet is resolved inside the SQL, so
 * no caller can pass someone else's carnet or a free-text project list.
 */
export type PfmRepositoryScope =
  | { scope: PfmScopeEnum.ALL; reportYear: number }
  | { scope: PfmScopeEnum.MINE; userId: number; reportYear: number };

export interface PfmSpRef {
  code: string;
  name: string;
  color: string | null;
  category: string | null;
}

/**
 * One monitored result. Structurally a `PfmRawRow` (T-01 input), plus the
 * identity / grouping / filter fields the service and the three endpoints need.
 * All dates are real `Date` instants built from UTC strings (see `UTC_ISO_SQL`).
 */
/** `result_status.config` (same shape the Results Center colours its status tag from). */
export type PfmStarStatusConfig = DeepPartial<ResultStatusConfig>;

export interface PfmMonitoredRow extends PfmRawRow {
  /** `result_status.name`: the text the Results Center shows; null when unresolved. */
  star_status_name: string | null;
  /** `result_status.description`: the tooltip text of the STAR status tag; null when unset. */
  star_status_description: string | null;
  /** Status presentation config; null when the column is NULL or unparseable. */
  star_status_config: PfmStarStatusConfig | null;
  result_id: number;
  result_official_code: number;
  report_year: number;
  platform_code: string;
  title: string | null;
  indicator_id: number;
  indicator_name: string | null;
  project_code: string;
  project_name: string | null;
  donor: string | null;
  lead_pi: string | null;
  /** Active snapshot years of the same official code, newest first. */
  snapshot_years: number[];
  has_alignment: boolean;
  has_contribution: boolean | null;
  mapping_complete: boolean | null;
  is_synced_to_prms: boolean;
  primary_sp: PfmSpRef | null;
  /** Every active SP of the alignment except the primary one. */
  contributing_sps: PfmSpRef[];
  /**
   * UTC months ('YYYY-MM') with an ACCEPTED sync of this result, oldest first: the same log rows
   * the monthly series counts, so a month bar and the queue it opens agree (DD-PFM-45).
   */
  synced_months: string[];
}

/** A contributing project of the scope, whether it has results or not (coverage stage 1). */
export interface PfmContributingProjectRow {
  code: string;
  name: string | null;
  /** "First Last" in title case (Agresso stores "LAST, FIRST"). */
  lead_pi: string | null;
  /** agresso_contracts.contract_status (Ongoing, Completed…), the My Projects Status column. */
  status: string | null;
  /** Active PI delegates, by last then first name. */
  delegates: PfmProjectDelegate[];
  /**
   * The project's bilateral mapping of the current reporting year, or null when it has none
   * (a contributor only through `is_pool_funding_contributor`). Inactive = the PI, a delegate
   * or an admin declared it reports no results this year; the project then stays listed.
   */
  mapping?: PfmProjectMapping | null;
}

/** The current-year bilateral mapping of a project, as Bilateral Mapping shows its status. */
export interface PfmProjectMapping {
  id: number;
  is_active: boolean;
  /** Justification of the last status change (required to inactivate). */
  justification: string | null;
  /** ISO date of the last status change. */
  changed_at: string | null;
  /** Who made the last status change, "First Last". */
  changed_by: string | null;
}

/** A PI delegate as My PI Delegates shows it: name, email and whether the user is still active. */
export interface PfmProjectDelegate {
  name: string;
  email: string | null;
  is_active: boolean;
}

export interface PfmMonthlySync {
  /** 'YYYY-MM', UTC calendar month. Months without syncs are absent (T-03 zero-fills). */
  month: string;
  /** Distinct monitored results with an ACCEPTED sync attempt in that month. */
  synced: number;
}

export interface PfmFilterOptions {
  projects: { code: string; name: string }[];
  science_programs: {
    category: string;
    items: { code: string; name: string }[];
  }[];
  types: { id: number; name: string }[];
}

/** The five PRMS result types (OICR = 5 is excluded, R-PFM-003). */
export const PFM_MONITORED_INDICATOR_IDS = [1, 2, 3, 4, 6] as const;
export const PFM_PLATFORM_CODE = 'STAR';
/**
 * DD-PFM-40: TIP results are monitored too, but only Knowledge Products. AICCRA
 * stays out, and the report year rule applies to every platform.
 */
export const PFM_TIP_PLATFORM_CODE = 'TIP';
export const PFM_KNOWLEDGE_PRODUCT_INDICATOR_ID = 3;
/**
 * The monitor counts ONLY results of one report year (`results.report_year_id`
 * holds the year value itself): queue, chips, KPIs, coverage, pipeline, monthly
 * series, filter options. The year is the `app_config` value of this key, read
 * on every request (no cache: an admin save shows on the next load), resolved
 * ONCE per request into the scope and bound as a parameter in `monitoredWhere`.
 */
export const PFM_REPORT_YEAR_CONFIG_KEY = AppConfigKey.OICR_REPORTING_YEAR;
/** Status the approval date is read from (D-4). */
const APPROVED_STATUS_ID = 6;

/** Filter-option SP groups, in display order; anything else is "Other projects". */
export const PFM_SP_CATEGORIES = [
  'Science programs',
  'Scaling programs',
  'Accelerators',
] as const;
export const PFM_SP_OTHER_CATEGORY = 'Other projects';

/**
 * TIMESTAMP -> ISO-8601 UTC string, independent of the MySQL session time zone
 * AND of the Node process time zone (reviewer advisory on T-01).
 *
 * Why: mysql2 turns a DATETIME/TIMESTAMP into a JS `Date` using the process-local
 * zone (`orm.config` sets no `timezone`), while T-01 formats with `getUTC*` - so a
 * result stamped late in the evening could print the next/previous day whenever
 * the process zone is not UTC. Here the instant is computed from
 * `UNIX_TIMESTAMP()` (session-zone independent for TIMESTAMP columns - every
 * column read below is one) and re-expanded by plain date arithmetic on the epoch,
 * then returned as a STRING that mysql2 does not touch. `toDate()` parses it back
 * to the exact same instant. Epoch literal has no `:` on purpose.
 */
const utcIso = (column: string): string =>
  `DATE_FORMAT(DATE_ADD(CAST('1970-01-01' AS DATETIME), INTERVAL FLOOR(UNIX_TIMESTAMP(${column})) SECOND), '%Y-%m-%dT%H:%i:%sZ')`;

/** `result_prms_sync_*` store the official code as VARCHAR; `results` as BIGINT. */
const CODE_AS_TEXT_SQL = `(CAST(r.result_official_code AS CHAR CHARACTER SET utf8mb4) COLLATE utf8mb4_unicode_520_ci)`;

/**
 * Official codes are numbered per platform, so STAR 123 and TIP 123 can share a
 * year (DD-PFM-40). The sync tables carry the platform; the explicit COLLATE
 * keeps the comparison valid whichever collation those tables have (1267). The
 * CAST comes first because `results.platform_code` is not utf8mb4 on every
 * schema (utf8mb3 on the scratch one), and a utf8mb4 COLLATE on it fails.
 */
const PLATFORM_AS_TEXT_SQL = `(CAST(r.platform_code AS CHAR CHARACTER SET utf8mb4) COLLATE utf8mb4_unicode_520_ci)`;

/**
 * The reference a sync-log row stores: the bare code for STAR, `<platform>-<code>`
 * for any other platform (`prmsRef`, prms-external-reference.ts).
 */
const PRMS_REF_AS_TEXT_SQL = `(CAST(IF(r.platform_code = 'STAR', r.result_official_code, CONCAT(r.platform_code, '-', r.result_official_code)) AS CHAR CHARACTER SET utf8mb4) COLLATE utf8mb4_unicode_520_ci)`;

/**
 * `result_pool_funding_alignment_sp.sp_code` is utf8mb4_0900_ai_ci while
 * `clarisa_science_programs.official_code` is utf8mb4_unicode_520_ci; a bare `=`
 * between them fails with ER 1267 (illegal mix of collations). The explicit
 * COLLATE goes on the alignment side so the CLARISA lookup can still use its index.
 */
export const SP_CATALOG_JOIN_SQL = `LEFT JOIN clarisa_science_programs csp
            ON csp.official_code = (sp.sp_code COLLATE utf8mb4_unicode_520_ci)`;

/**
 * Every active row of the same result and year as `r`: the live row AND its
 * approved version (`is_snapshot = 1`). Approving a result runs the versioning
 * SP, which MOVES the pool-funding alignment (and its SPs, ToC and indicator
 * mapping) onto the new snapshot and deactivates it on the live row, and the
 * PRMS push flags the row it sent. So after approval the mapping and the sync
 * flag live on the version, not on the row the monitor lists.
 */
const SAME_RESULT_YEAR_SQL = (
  alias: string,
): string => `${alias}.platform_code = r.platform_code
            AND ${alias}.result_official_code = r.result_official_code
            AND ${alias}.report_year_id = r.report_year_id
            AND ${alias}.is_active = 1`;

/** Newest active alignment of the result-year, whichever row (live or version) holds it. */
export const ALIGNMENT_ID_SQL = `(
          SELECT MAX(a.id)
          FROM result_pool_funding_alignment a
          INNER JOIN results ra ON ra.result_id = a.result_id
          WHERE ${SAME_RESULT_YEAR_SQL('ra')}
            AND a.is_active = 1
        )`;

/** 'YYYY-MM' of a TIMESTAMP in UTC, the month key of the monthly series. */
const UTC_MONTH_SQL = (column: string): string =>
  `DATE_FORMAT(DATE_ADD(CAST('1970-01-01' AS DATETIME), INTERVAL FLOOR(UNIX_TIMESTAMP(${column})) SECOND), '%Y-%m')`;

const toDate = (value: unknown): Date | null => {
  if (value == null || value === '') return null;
  if (value instanceof Date) return value;
  return new Date(String(value));
};

const toBool = (value: unknown): boolean =>
  value === true || value === 1 || value === '1';

const toNullableBool = (value: unknown): boolean | null =>
  value == null ? null : toBool(value);

/** mysql2 parses JSON columns; a string is tolerated for drivers/proxies that do not. */
const toJsonArray = <T>(value: unknown): T[] => {
  if (value == null || value === '') return [];
  if (Array.isArray(value)) return value as T[];
  if (typeof value === 'string') {
    const parsed: unknown = JSON.parse(value);
    return Array.isArray(parsed) ? (parsed as T[]) : [];
  }
  return [];
};

const toJsonObject = <T>(value: unknown): T | null => {
  if (value == null || value === '') return null;
  if (typeof value === 'string') return JSON.parse(value) as T;
  return typeof value === 'object' ? (value as T) : null;
};

/**
 * A JSON column read through raw SQL may arrive as text or already parsed,
 * depending on the driver; anything unusable becomes null (never throws).
 */
const toConfigObject = (value: unknown): PfmStarStatusConfig | null => {
  let parsed: unknown = value;
  if (typeof value === 'string') {
    try {
      parsed = JSON.parse(value);
    } catch {
      return null;
    }
  }
  return parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed)
    ? (parsed as PfmStarStatusConfig)
    : null;
};

export interface SpJson {
  code: string;
  role: string | null;
  name: string | null;
  color: string | null;
  category: string | null;
}

/**
 * DD-PFM-7: primary = the PRIMARY row; if none, the only active SP when exactly
 * one exists (34 legacy NULL-role rows locally); else none. Every other active SP
 * is contributing. Pure so the unit spec can pin the rule.
 */
export const splitSciencePrograms = (
  rows: SpJson[],
): { primary: PfmSpRef | null; contributing: PfmSpRef[] } => {
  const toRef = (sp: SpJson): PfmSpRef => ({
    code: sp.code,
    name: sp.name ?? sp.code,
    color: sp.color ?? null,
    category: sp.category ?? null,
  });
  const sorted = [...rows].sort((a, b) => a.code.localeCompare(b.code));
  const primaryRow =
    sorted.find((sp) => sp.role === 'PRIMARY') ??
    (sorted.length === 1 ? sorted[0] : undefined);
  return {
    primary: primaryRow ? toRef(primaryRow) : null,
    contributing: sorted.filter((sp) => sp !== primaryRow).map(toRef),
  };
};

export const mapMonitoredRow = (
  row: Record<string, unknown>,
): PfmMonitoredRow => {
  const { primary, contributing } = splitSciencePrograms(
    toJsonArray<SpJson>(row.sp_rows),
  );
  const latest = toJsonObject<{
    status: string | null;
    justification: string | null;
  }>(row.prms_latest);
  return {
    result_id: Number(row.result_id),
    result_official_code: Number(row.result_official_code),
    report_year: Number(row.report_year),
    platform_code: String(row.platform_code),
    title: (row.title as string | null) ?? null,
    indicator_id: Number(row.indicator_id),
    indicator_name: (row.indicator_name as string | null) ?? null,
    result_status_id: Number(row.result_status_id),
    result_status_name: String(row.result_status_name ?? ''),
    star_status_name: (row.star_status_name as string | null) ?? null,
    star_status_description:
      (row.star_status_description as string | null) ?? null,
    star_status_config: toConfigObject(row.star_status_config),
    updated_at: toDate(row.updated_at_utc),
    approved_at: toDate(row.approved_at_utc),
    project_code: String(row.project_code),
    project_name: (row.project_name as string | null) ?? null,
    donor: (row.donor as string | null) ?? null,
    lead_pi: (row.lead_pi as string | null) ?? null,
    snapshot_years: toJsonArray<number>(row.snapshot_years)
      .map(Number)
      .sort((a, b) => b - a),
    has_alignment: toBool(row.has_alignment),
    has_contribution: toNullableBool(row.has_contribution),
    mapping_complete: toNullableBool(row.mapping_complete),
    is_synced_to_prms: toBool(row.is_synced_to_prms),
    primary_sp: primary,
    contributing_sps: contributing,
    contributing_sp_names: contributing.map((sp) => sp.name),
    prms_history_status: latest?.status ?? null,
    prms_justification: latest?.justification ?? null,
    creator: (row.creator_name as string | null) ?? null,
    synced_months: [
      ...new Set(toJsonArray<string>(row.synced_months).map(String)),
    ].sort((a, b) => a.localeCompare(b)),
  } as PfmMonitoredRow;
};

interface Fragment {
  sql: string;
  params: unknown[];
}

/**
 * Read-only data access for the Pooled Funding Contribution Monitor
 * (design.md §3.2). One base query; filters, chips and grouping are applied by
 * the service on derived rows (DD-PFM-1). Raw SQL on purpose (KZ-017: precedence
 * and generated SQL are what the integration spec asserts, on real rows).
 *
 * SQL safety (design §8): every request-derived value is a bound parameter. The
 * only interpolated text is constants owned by this file and the trusted LITERAL
 * alias handed to `effectivePoolFundingContributorSql`.
 */
@Injectable()
export class PooledFundingMonitorRepository {
  private readonly logger = new LoggerUtil({
    name: PooledFundingMonitorRepository.name,
  });

  constructor(private readonly dataSource: DataSource) {}

  /**
   * The monitored report year: the active `OICR.REPORTING_YEAR` value. When it is
   * missing or not a year, the current UTC calendar year, with a warning, so no
   * year is ever written in code.
   */
  async findReportYear(now: Date = new Date()): Promise<number> {
    const rows: { simple_value: string | null }[] = await this.dataSource.query(
      'SELECT simple_value FROM app_config WHERE `key` = ? AND is_active = TRUE LIMIT 1',
      [PFM_REPORT_YEAR_CONFIG_KEY],
    );
    const raw = rows?.[0]?.simple_value;
    const trimmed = typeof raw === 'string' ? raw.trim() : '';
    if (/^\d{4}$/.test(trimmed)) return Number(trimmed);
    const fallback = now.getUTCFullYear();
    this.logger._warn(
      `Unusable app_config value for key "${PFM_REPORT_YEAR_CONFIG_KEY}" raw=${JSON.stringify(
        raw ?? null,
      )}. Falling back to the current year ${fallback}.`,
    );
    return fallback;
  }

  /** R-PFM-003 + R-PFM-004: one row per monitored result in scope. */
  async findMonitoredResults(
    scope: PfmRepositoryScope,
  ): Promise<PfmMonitoredRow[]> {
    const where = this.monitoredWhere(scope);
    const sql = `
      SELECT
        r.result_id,
        r.result_official_code,
        r.report_year_id AS report_year,
        r.platform_code,
        r.title,
        r.indicator_id,
        i.name AS indicator_name,
        r.result_status_id,
        rs.name AS result_status_name,
        rs.name AS star_status_name,
        rs.description AS star_status_description,
        rs.config AS star_status_config,
        ${utcIso('r.updated_at')} AS updated_at_utc,
        EXISTS (
          SELECT 1 FROM results rp
          WHERE ${SAME_RESULT_YEAR_SQL('rp')}
            AND rp.is_synced_to_prms = 1
        ) AS is_synced_to_prms,
        ac.agreement_id AS project_code,
        COALESCE(NULLIF(TRIM(ac.short_title), ''), ac.description) AS project_name,
        ac.donor AS donor,
        ac.project_lead_description AS lead_pi,
        NULLIF(TRIM(CONCAT_WS(' ', cu.first_name, cu.last_name)), '') AS creator_name,
        (pfa.id IS NOT NULL) AS has_alignment,
        pfa.has_contribution AS has_contribution,
        -- Same check as the section's green check, on the row that owns the alignment.
        pool_funding_alignment_validation(COALESCE(pfa.result_id, r.result_id)) AS mapping_complete,
        (
          SELECT JSON_ARRAYAGG(JSON_OBJECT(
            'code', sp.sp_code,
            'role', sp.sp_role,
            'name', csp.name,
            'color', csp.color,
            'category', csp.category
          ))
          FROM result_pool_funding_alignment_sp sp
          ${SP_CATALOG_JOIN_SQL}
          WHERE sp.alignment_id = pfa.id
            AND sp.is_active = 1
        ) AS sp_rows,
        (
          SELECT ${utcIso('MAX(COALESCE(sh.custom_date, sh.created_at))')}
          FROM submission_history sh
          INNER JOIN results rv ON rv.result_id = sh.result_id
          WHERE rv.result_official_code = r.result_official_code
            AND rv.report_year_id = r.report_year_id
            AND rv.platform_code = r.platform_code
            AND sh.to_status_id = ?
            AND sh.is_active = 1
        ) AS approved_at_utc,
        (
          SELECT JSON_ARRAYAGG(s.report_year_id)
          FROM results s
          WHERE s.result_official_code = r.result_official_code
            AND s.platform_code = r.platform_code
            AND s.is_snapshot = 1
            AND s.is_active = 1
        ) AS snapshot_years,
        (
          SELECT JSON_OBJECT('status', h.status, 'justification', h.justification)
          FROM result_prms_sync_history h
          WHERE h.result_official_code = ${CODE_AS_TEXT_SQL}
            AND h.result_year = r.report_year_id
            AND h.platform_code = ${PLATFORM_AS_TEXT_SQL}
            AND h.correlation_outcome = 'CORRELATED'
            AND h.duplicate_of_id IS NULL
            AND h.is_active = 1
            AND h.status IS NOT NULL
          ORDER BY COALESCE(h.decided_at, h.occurred_at) DESC, h.id DESC
          LIMIT 1
        ) AS prms_latest,
        (
          SELECT JSON_ARRAYAGG(${UTC_MONTH_SQL('l.created_at')})
          FROM result_prms_sync_log l
          WHERE l.external_reference = ${PRMS_REF_AS_TEXT_SQL}
            AND l.platform_code = ${PLATFORM_AS_TEXT_SQL}
            AND l.result_year = r.report_year_id
            AND l.outcome = 'ACCEPTED'
            AND l.is_active = 1
        ) AS synced_months
      ${this.monitoredFrom()}
      LEFT JOIN indicators i ON i.indicator_id = r.indicator_id
      LEFT JOIN result_status rs ON rs.result_status_id = r.result_status_id
      LEFT JOIN sec_users cu ON cu.sec_user_id = r.created_by
      LEFT JOIN result_pool_funding_alignment pfa
        ON pfa.id = ${ALIGNMENT_ID_SQL}
      ${where.sql}
      ORDER BY ac.agreement_id ASC, r.result_official_code ASC, r.result_id ASC
    `;
    const rows: Record<string, unknown>[] = await this.dataSource.query(sql, [
      APPROVED_STATUS_ID,
      ...where.params,
    ]);
    return rows.map(mapMonitoredRow);
  }

  /**
   * R-PFM-005 sub-line: every contributing project in the portfolio. Deliberately
   * NOT restricted by report year: it counts pool-funding PROJECTS (the "of N in
   * portfolio" denominator), not results, so a project with no result of the report year is
   * still part of the portfolio and shows as uncovered.
   */
  async countContributingProjects(): Promise<number> {
    const rows: { total: string | number }[] = await this.dataSource.query(
      `SELECT COUNT(*) AS total
       FROM agresso_contracts ac
       WHERE ac.is_active = 1
         AND ${effectivePoolFundingContributorSql('ac')}`,
    );
    return Number(rows[0]?.total ?? 0);
  }

  /**
   * Coverage stage 1: every contributing project of the scope with its lead PI and active
   * delegates. Same project set as `countContributingProjects` (all) or the PI predicate
   * (mine); results per project are counted by the service from the monitored rows, so a
   * project with none shows up with 0.
   *
   * Plus the projects whose current-year mapping was INACTIVATED (declared "no results this
   * year"): they no longer contribute, but stay listed so the PI can see the justification and
   * reactivate. Each row carries that mapping (`pm`, unique per agreement and year).
   */
  async findContributingProjects(
    scope: PfmRepositoryScope,
  ): Promise<PfmContributingProjectRow[]> {
    const clauses = [
      'ac.is_active = 1',
      // One parenthesised unit so no AND binds across the OR (KZ-017).
      `(${effectivePoolFundingContributorSql('ac')} OR pm.is_active = 0)`,
    ];
    const params: unknown[] = [];
    if (scope.scope === PfmScopeEnum.MINE) {
      if (!Number.isInteger(scope.userId)) {
        throw new Error('PI scope requires the authenticated sec_user_id');
      }
      const pi = this.piPredicate(scope.userId);
      clauses.push(pi.sql);
      params.push(...pi.params);
    }
    const rows: Record<string, unknown>[] = await this.dataSource.query(
      `SELECT
         ac.agreement_id AS code,
         COALESCE(NULLIF(TRIM(ac.short_title), ''), ac.description) AS name,
         ac.project_lead_description AS lead_pi,
         ac.contract_status AS status,
         (
           SELECT JSON_ARRAYAGG(JSON_OBJECT(
             'first_name', su.first_name,
             'last_name', su.last_name,
             'email', su.email,
             'status_id', su.status_id
           ))
           FROM pi_delegates pd
           INNER JOIN sec_users su ON su.sec_user_id = pd.delegate_user_id
           WHERE pd.project_id = ac.agreement_id
             AND pd.is_active = 1
         ) AS delegates,
         pm.id AS mapping_id,
         pm.is_active AS mapping_active,
         pm.status_justification AS mapping_justification,
         pm.status_changed_at AS mapping_changed_at,
         NULLIF(TRIM(CONCAT_WS(' ', scu.first_name, scu.last_name)), '') AS mapping_changed_by
       FROM agresso_contracts ac
       LEFT JOIN bilateral_project_mapping pm
         ON pm.agresso_agreement_id = ac.agreement_id
        AND pm.reporting_year = ${currentReportingYearSql}
       LEFT JOIN sec_users scu ON scu.sec_user_id = pm.status_changed_by
       WHERE ${clauses.join('\n         AND ')}
       ORDER BY ac.agreement_id ASC`,
      params,
    );
    return rows.map((row) => {
      const raw =
        typeof row.delegates === 'string'
          ? (JSON.parse(row.delegates) as unknown)
          : row.delegates;
      const delegates = (
        (Array.isArray(raw) ? raw : []) as Record<string, unknown>[]
      )
        .map((d) => ({
          first: String(d?.first_name ?? '').trim(),
          last: String(d?.last_name ?? '').trim(),
          email: (d?.email as string | null) ?? null,
          status: Number(d?.status_id),
        }))
        .filter((d) => d.first || d.last)
        // Same order and fields as My PI Delegates (findActiveDelegatesWithUser + list)
        .sort(
          (a, b) =>
            a.last.localeCompare(b.last) || a.first.localeCompare(b.first),
        )
        .map((d) => ({
          name: formatPersonName(`${d.first} ${d.last}`),
          email: d.email,
          is_active: [
            UserStatusEnum.ACCEPTED,
            UserStatusEnum.EXTERNAL_ACCEPTED,
          ].includes(d.status),
        }));
      return {
        code: String(row.code),
        name: (row.name as string | null) ?? null,
        lead_pi: formatLastFirstName(row.lead_pi as string | null) || null,
        status: (row.status as string | null) ?? null,
        delegates,
        mapping: toProjectMapping(row),
      };
    });
  }

  /**
   * R-PFM-008: distinct monitored results with an ACCEPTED sync attempt per UTC
   * calendar month, from the first day of the month `monthsBack` months before
   * `now` (default window = 6 calendar months incl. the current one) - widened to
   * 1 January when that is earlier, so the "synced this year" footer can be summed
   * from the same rows. T-03 slices the six months and zero-fills.
   */
  async findMonthlySyncs(
    scope: PfmRepositoryScope,
    now: Date = new Date(),
    monthsBack = 5,
  ): Promise<PfmMonthlySync[]> {
    const sixMonthStart = Date.UTC(
      now.getUTCFullYear(),
      now.getUTCMonth() - monthsBack,
      1,
    );
    const yearStart = Date.UTC(now.getUTCFullYear(), 0, 1);
    const fromEpoch = Math.floor(Math.min(sixMonthStart, yearStart) / 1000);
    const where = this.monitoredWhere(scope);
    const rows: { month: string; synced: string | number }[] =
      await this.dataSource.query(
        `SELECT
           ${UTC_MONTH_SQL('l.created_at')} AS month,
           COUNT(DISTINCT r.result_id) AS synced
         ${this.monitoredFrom()}
         INNER JOIN result_prms_sync_log l
           ON l.external_reference = ${PRMS_REF_AS_TEXT_SQL}
          AND l.platform_code = ${PLATFORM_AS_TEXT_SQL}
          AND l.result_year = r.report_year_id
          AND l.outcome = 'ACCEPTED'
          AND l.is_active = 1
          AND UNIX_TIMESTAMP(l.created_at) >= ?
         ${where.sql}
         GROUP BY month
         ORDER BY month ASC`,
        [fromEpoch, ...where.params],
      );
    return rows.map((row) => ({
      month: String(row.month),
      synced: Number(row.synced),
    }));
  }

  /**
   * Summary footer: DISTINCT monitored results with an ACCEPTED sync attempt in
   * the UTC calendar year of `now`. Cannot be summed from the monthly rows (a
   * result accepted in two months would count twice). Same FROM/WHERE as
   * `findMonthlySyncs`; every value is a bound parameter.
   */
  async countSyncedThisYear(
    scope: PfmRepositoryScope,
    now: Date = new Date(),
  ): Promise<number> {
    const fromEpoch = Math.floor(Date.UTC(now.getUTCFullYear(), 0, 1) / 1000);
    const toEpoch = Math.floor(Date.UTC(now.getUTCFullYear() + 1, 0, 1) / 1000);
    const where = this.monitoredWhere(scope);
    const rows: { synced: string | number }[] = await this.dataSource.query(
      `SELECT COUNT(DISTINCT r.result_id) AS synced
       ${this.monitoredFrom()}
       INNER JOIN result_prms_sync_log l
         ON l.external_reference = ${PRMS_REF_AS_TEXT_SQL}
        AND l.platform_code = ${PLATFORM_AS_TEXT_SQL}
        AND l.result_year = r.report_year_id
        AND l.outcome = 'ACCEPTED'
        AND l.is_active = 1
        AND UNIX_TIMESTAMP(l.created_at) >= ?
        AND UNIX_TIMESTAMP(l.created_at) < ?
       ${where.sql}`,
      [fromEpoch, toEpoch, ...where.params],
    );
    return Number(rows[0]?.synced ?? 0);
  }

  /**
   * R-PFM-002 empty state: is the authenticated user PI (project lead) or an
   * active delegate of at least one CONTRIBUTING project? Project-based, not
   * result-based: a PI whose projects hold no monitored result yet is still a PI.
   * Independent of the scope the page is showing.
   */
  async isPiOfAnyContributingProject(userId: number): Promise<boolean> {
    const pi = this.piPredicate(userId);
    const rows: unknown[] = await this.dataSource.query(
      `SELECT 1 AS ok
       FROM agresso_contracts ac
       WHERE ac.is_active = 1
         AND ${effectivePoolFundingContributorSql('ac')}
         AND ${pi.sql}
       LIMIT 1`,
      pi.params,
    );
    return rows.length > 0;
  }

  /**
   * Access gate for a Contributor-only user: are they PI (project lead) or an
   * active delegate of at least ONE project? Same rule as My PI Delegates, so a
   * user who sees that module also sees this one. Not limited to contributing
   * projects: whether there is anything to show is the page's empty state.
   */
  async managesAnyProject(userId: number): Promise<boolean> {
    const pi = this.piPredicate(userId);
    const rows: unknown[] = await this.dataSource.query(
      `SELECT 1 AS ok
       FROM agresso_contracts ac
       WHERE ${pi.sql}
       LIMIT 1`,
      pi.params,
    );
    return rows.length > 0;
  }

  /** R-PFM-009: options come from the scope's data, never from a hard-coded list. */
  async findFilterOptions(
    scope: PfmRepositoryScope,
  ): Promise<PfmFilterOptions> {
    const where = this.monitoredWhere(scope);
    const [projects, types, sps]: Record<string, unknown>[][] =
      await Promise.all([
        this.dataSource.query(
          `SELECT DISTINCT
             ac.agreement_id AS code,
             COALESCE(NULLIF(TRIM(ac.short_title), ''), ac.description) AS name
           ${this.monitoredFrom()}
           ${where.sql}`,
          where.params,
        ),
        this.dataSource.query(
          `SELECT DISTINCT r.indicator_id AS id, i.name AS name
           ${this.monitoredFrom()}
           LEFT JOIN indicators i ON i.indicator_id = r.indicator_id
           ${where.sql}`,
          where.params,
        ),
        this.dataSource.query(
          `SELECT DISTINCT sp.sp_code AS code, csp.name AS name, csp.category AS category
           ${this.monitoredFrom()}
           INNER JOIN result_pool_funding_alignment pfa
             ON pfa.id = ${ALIGNMENT_ID_SQL}
            AND pfa.has_contribution = 1
           INNER JOIN result_pool_funding_alignment_sp sp
             ON sp.alignment_id = pfa.id
            AND sp.is_active = 1
           ${SP_CATALOG_JOIN_SQL}
           ${where.sql}`,
          where.params,
        ),
      ]);

    const byCode = (a: { code: string }, b: { code: string }) =>
      a.code.localeCompare(b.code);
    const groups = new Map<string, { code: string; name: string }[]>();
    for (const category of [...PFM_SP_CATEGORIES, PFM_SP_OTHER_CATEGORY]) {
      groups.set(category, []);
    }
    for (const sp of sps) {
      const category = (PFM_SP_CATEGORIES as readonly string[]).includes(
        sp.category as string,
      )
        ? (sp.category as string)
        : PFM_SP_OTHER_CATEGORY;
      groups.get(category).push({
        code: String(sp.code),
        name: String(sp.name ?? sp.code),
      });
    }

    return {
      projects: projects
        .map((p) => ({
          code: String(p.code),
          name: String(p.name ?? p.code),
        }))
        .sort(byCode),
      science_programs: [...groups.entries()]
        .filter(([, items]) => items.length > 0)
        .map(([category, items]) => ({
          category,
          items: items.sort(byCode),
        })),
      types: types
        .map((t) => ({ id: Number(t.id), name: String(t.name ?? t.id) }))
        .sort((a, b) => a.id - b.id),
    };
  }

  /** Shared FROM: result -> primary active contract -> its contract row. */
  private monitoredFrom(): string {
    return `FROM results r
      INNER JOIN result_contracts rc
        ON rc.result_id = r.result_id
       AND rc.is_primary = 1
       AND rc.is_active = 1
      INNER JOIN agresso_contracts ac
        ON ac.agreement_id = rc.contract_id
       AND ac.is_active = 1`;
  }

  /**
   * My Projects predicate (agresso-contract.repository), minus created_by:
   * the user is the project lead (carnet resolved through the e-mail join) or an
   * active delegate. Parenthesised as one unit so no AND binds across its OR (KZ-017).
   */
  private piPredicate(userId: number): Fragment {
    return {
      sql: `(
        ac.projectLeadId IN (
          SELECT aus.carnet
          FROM sec_users su
          INNER JOIN alliance_user_staff aus
            ON LOWER(TRIM(aus.email)) = LOWER(TRIM(su.email))
          WHERE su.sec_user_id = ?
            AND aus.carnet IS NOT NULL
        )
        OR EXISTS (
          SELECT 1
          FROM pi_delegates pd
          WHERE pd.project_id = ac.agreement_id
            AND pd.delegate_user_id = ?
            AND pd.is_active = 1
        )
      )`,
      params: [userId, userId],
    };
  }

  /**
   * Shared WHERE (R-PFM-003 + R-PFM-002). Every OR is inside its own parentheses
   * so no AND can bind across it (KZ-017); the integration spec asserts it on rows.
   */
  private monitoredWhere(scope: PfmRepositoryScope): Fragment {
    if (!Number.isInteger(scope.reportYear)) {
      // Never count every year by accident: the year is always bound.
      throw new Error('The monitor scope requires the report year');
    }
    const params: unknown[] = [
      PFM_PLATFORM_CODE,
      PFM_TIP_PLATFORM_CODE,
      PFM_KNOWLEDGE_PRODUCT_INDICATOR_ID,
      scope.reportYear,
    ];
    const clauses = [
      // STAR, or a TIP Knowledge Product (DD-PFM-40). One parenthesised unit (KZ-017).
      `(r.platform_code = ? OR (r.platform_code = ? AND r.indicator_id = ?))`,
      `r.report_year_id = ?`,
      `r.is_snapshot = 0`,
      `r.is_active = 1`,
      `r.deleted_at IS NULL`,
      `r.indicator_id IN (${PFM_MONITORED_INDICATOR_IDS.join(', ')})`,
      // One row per result even if a code was ever duplicated among current rows
      // (2 such STAR codes exist locally): keep the newest OF THE SAME REPORT YEAR,
      // so a newer row of another year cannot hide the monitored-year one.
      `r.result_id = (
        SELECT MAX(rl.result_id)
        FROM results rl
        WHERE rl.platform_code = r.platform_code
          AND rl.result_official_code = r.result_official_code
          AND rl.report_year_id = r.report_year_id
          AND rl.is_snapshot = 0
          AND rl.is_active = 1
      )`,
      effectivePoolFundingContributorSql('ac'),
    ];

    if (scope.scope === PfmScopeEnum.MINE) {
      if (!Number.isInteger(scope.userId)) {
        // Never degrade to the portfolio by accident (R-PFM-002 BUT-clause).
        throw new Error('PI scope requires the authenticated sec_user_id');
      }
      const pi = this.piPredicate(scope.userId);
      clauses.push(pi.sql);
      params.push(...pi.params);
    }

    return { sql: `WHERE ${clauses.join('\n        AND ')}`, params };
  }
}

/** The LEFT JOINed current-year mapping of a project row, or null when there is none. */
const toProjectMapping = (
  row: Record<string, unknown>,
): PfmProjectMapping | null => {
  if (row.mapping_id === null || row.mapping_id === undefined) return null;
  const changedAt = row.mapping_changed_at;
  return {
    id: Number(row.mapping_id),
    is_active: Number(row.mapping_active) === 1,
    justification: String(row.mapping_justification ?? '').trim() || null,
    changed_at:
      changedAt instanceof Date
        ? changedAt.toISOString()
        : ((changedAt as string | null) ?? null),
    changed_by: formatPersonName(String(row.mapping_changed_by ?? '')) || null,
  };
};
