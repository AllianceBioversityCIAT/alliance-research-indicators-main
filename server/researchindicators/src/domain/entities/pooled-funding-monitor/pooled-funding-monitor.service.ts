import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { LoggerUtil } from '../../shared/utils/logger.util';
import {
  applyPfmChip,
  applyPfmFilters,
  buildPfmQueue,
  buildPfmSummary,
  buildSyncedResults,
  deriveMonitoredRows,
  PfmDerivedMonitoredRow,
  PfmQueueAggregate,
  PfmQueueFilters,
  PfmSummary,
  rankPfmRows,
} from './derivation/pfm-aggregation';
import {
  buildSciencePrograms,
  PfmScienceProgramItem,
} from './derivation/pfm-derivation';
import { PfmScopeEnum } from './enum/pfm-scope.enum';
import {
  PfmFilterOptions,
  PfmRepositoryScope,
  PfmSpRef,
  PfmStarStatusConfig,
  PooledFundingMonitorRepository,
} from './repositories/pooled-funding-monitor.repository';
import {
  PfmQueueQueryDto,
  PfmSyncedResultsQueryDto,
} from './dto/pfm-query.dto';

// @akili-spec docs/specs/bilateral/prms-sync/pooled-funding-monitor — T-05

export type PfmQueueResponse = PfmQueueAggregate & {
  filter_options: PfmFilterOptions;
};

export interface PfmResultRow {
  result_code: string;
  platform_code: string;
  /** Reported in TIP (DD-PFM-40); its mapping counts like a STAR one (DD-PFM-43). */
  is_external: boolean;
  official_code: number;
  report_year: number;
  snapshot_years: number[];
  title: string | null;
  type: string | null;
  creator: string | null;
  star_label: string;
  star_status_id: number;
  star_status_name: string | null;
  star_status_description: string | null;
  star_status_config: PfmStarStatusConfig | null;
  pi_line: string;
  star_approved_label: string | null;
  mapping_state: string;
  mapping_note: string;
  sp_line: string;
  science_programs: PfmScienceProgramItem[];
  primary_sp: { code: string; name: string; color: string | null } | null;
  contributing: { code: string; name: string; color: string | null }[];
  prms_status: string;
  prms_hint: string;
  /** Server-formatted "dd Mon, HH:mm" (UTC); "—" when `results.updated_at` is NULL. */
  updated_at: string;
  /** Same instant as ISO-8601 UTC, for sorting; null when `results.updated_at` is NULL. */
  updated_at_iso: string | null;
}

/** One row of "Results sent to CGIAR": already in PRMS, so `prms_status` is never "Not sent". */
export interface PfmSyncedResultRow {
  result_code: string;
  platform_code: string;
  is_external: boolean;
  official_code: number;
  report_year: number;
  snapshot_years: number[];
  star_status_id: number;
  title: string | null;
  indicator_id: number;
  type: string | null;
  project_code: string;
  project_name: string | null;
  primary_sp: { code: string; name: string; color: string | null } | null;
  prms_status: 'Pending Review' | 'Approved' | 'Rejected';
}

export interface PfmSyncedResultsPage {
  items: PfmSyncedResultRow[];
  total: number;
  page: number;
  limit: number;
}

const spRef = (sp: PfmSpRef) => ({
  code: sp.code,
  name: sp.name,
  color: sp.color,
});

/**
 * Pooled Funding Contribution Monitor: read-only orchestration (design §5).
 * One request = one scope resolution + one base query + one derivation, so every
 * number of a response comes from the same dataset (R-PFM-002, NFR-PFM-006).
 * Nothing is written; no transactions, audit, socket or queue side effects.
 */
@Injectable()
export class PooledFundingMonitorService {
  constructor(private readonly repository: PooledFundingMonitorRepository) {}

  async getSummary(
    userId: number,
    scope: PfmScopeEnum = PfmScopeEnum.MINE,
    now: Date = new Date(),
  ): Promise<PfmSummary> {
    const startedAt = performance.now();
    const repoScope = await this.resolveScope(userId, scope);
    const [
      monitored,
      projectsTotal,
      monthlySyncs,
      syncedThisYear,
      isPiOfAny,
      managesAnyProject,
      contributingProjects,
    ] = await Promise.all([
      this.repository.findMonitoredResults(repoScope),
      this.repository.countContributingProjects(),
      this.repository.findMonthlySyncs(repoScope, now),
      this.repository.countSyncedThisYear(repoScope, now),
      this.repository.isPiOfAnyContributingProject(userId),
      this.repository.managesAnyProject(userId),
      this.repository.findContributingProjects(repoScope),
    ]);
    const rows = deriveMonitoredRows(monitored);
    const summary = buildPfmSummary({
      scope,
      rows,
      projectsTotal,
      monthlySyncs,
      contributingProjects,
      syncedThisYear,
      reportYear: repoScope.reportYear,
      isPiOfAny,
      managesAnyProject,
      now,
    });
    this.logRequest('summary', userId, scope, [], rows.length, startedAt);
    return summary;
  }

  async getQueue(
    userId: number,
    query: PfmQueueQueryDto,
  ): Promise<PfmQueueResponse> {
    const startedAt = performance.now();
    const scope = query.scope ?? PfmScopeEnum.MINE;
    const repoScope = await this.resolveScope(userId, scope);
    const [monitored, filterOptions] = await Promise.all([
      this.repository.findMonitoredResults(repoScope),
      this.repository.findFilterOptions(repoScope),
    ]);
    const rows = deriveMonitoredRows(monitored);
    const filters = this.toFilters(query);
    const aggregate = buildPfmQueue(rows, filters);
    this.logRequest(
      'queue',
      userId,
      scope,
      Object.keys(filters),
      rows.length,
      startedAt,
    );
    return { filter_options: filterOptions, ...aggregate };
  }

  /**
   * Stats tab list: results already in PRMS, filtered by the card that was clicked (rules in
   * `buildSyncedResults`), searched, sorted and paged. Same scope rules as the summary.
   */
  async getSyncedResults(
    userId: number,
    query: PfmSyncedResultsQueryDto,
  ): Promise<PfmSyncedResultsPage> {
    const startedAt = performance.now();
    const scope = query.scope ?? PfmScopeEnum.MINE;
    const repoScope = await this.resolveScope(userId, scope);
    const rows = deriveMonitoredRows(
      await this.repository.findMonitoredResults(repoScope),
    );
    const filters = {
      ...(query.sp ? { sp: query.sp } : {}),
      ...(query.type != null ? { type: query.type } : {}),
      ...(query.status ? { status: query.status } : {}),
      ...(query.search ? { search: query.search } : {}),
    };
    const matched = buildSyncedResults(rows, filters);
    const page = query.page ?? 1;
    const limit = query.limit ?? 10;
    const items = matched
      .slice((page - 1) * limit, page * limit)
      .map(this.toSyncedRow);
    this.logRequest(
      'synced-results',
      userId,
      scope,
      Object.keys(filters),
      matched.length,
      startedAt,
    );
    return { items, total: matched.length, page, limit };
  }

  private toSyncedRow = ({
    row,
    d,
  }: PfmDerivedMonitoredRow): PfmSyncedResultRow => ({
    result_code: `${row.platform_code}-${row.result_official_code}`,
    platform_code: row.platform_code,
    is_external: d.isExternal,
    official_code: row.result_official_code,
    report_year: row.report_year,
    snapshot_years: row.snapshot_years,
    star_status_id: row.result_status_id,
    title: row.title,
    indicator_id: row.indicator_id,
    type: row.indicator_name,
    project_code: row.project_code,
    project_name: row.project_name,
    primary_sp: row.primary_sp ? spRef(row.primary_sp) : null,
    prms_status: d.prmsStatus as PfmSyncedResultRow['prms_status'],
  });

  /**
   * Rows of one project group, filtered + chipped like the queue and ranked.
   * 404 when the project is not among the viewer's scope rows, whether it does
   * not exist or belongs to someone else: the answer must not reveal which.
   */
  async getProjectResults(
    userId: number,
    projectCode: string,
    query: PfmQueueQueryDto,
  ): Promise<PfmResultRow[]> {
    const startedAt = performance.now();
    const scope = query.scope ?? PfmScopeEnum.MINE;
    const repoScope = await this.resolveScope(userId, scope);
    const rows = deriveMonitoredRows(
      await this.repository.findMonitoredResults(repoScope),
    );
    if (!rows.some(({ row }) => row.project_code === projectCode)) {
      throw new NotFoundException('Project not found');
    }
    const filters = this.toFilters(query);
    const shown = rankPfmRows(
      applyPfmChip(applyPfmFilters(rows, filters), filters.chip).filter(
        ({ row }) => row.project_code === projectCode,
      ),
    );
    this.logRequest(
      'project-results',
      userId,
      scope,
      Object.keys(filters),
      shown.length,
      startedAt,
    );
    return shown.map(this.toResultRow);
  }

  private toResultRow = ({ row, d }: PfmDerivedMonitoredRow): PfmResultRow => ({
    result_code: `${row.platform_code}-${row.result_official_code}`,
    platform_code: row.platform_code,
    is_external: d.isExternal,
    official_code: row.result_official_code,
    report_year: row.report_year,
    snapshot_years: row.snapshot_years,
    title: row.title,
    type: row.indicator_name,
    creator: d.creator,
    star_label: d.starLabel,
    star_status_id: row.result_status_id,
    star_status_name: row.star_status_name ?? null,
    star_status_description: row.star_status_description ?? null,
    star_status_config: row.star_status_config ?? null,
    pi_line: d.piLine,
    star_approved_label: d.approvedLabel,
    mapping_state: d.mappingState,
    mapping_note: d.mappingNote,
    sp_line: d.spLine,
    science_programs: buildSciencePrograms(
      row.primary_sp,
      row.contributing_sps,
    ),
    primary_sp: row.primary_sp ? spRef(row.primary_sp) : null,
    contributing: row.contributing_sps.map(spRef),
    prms_status: d.prmsStatus,
    prms_hint: d.prmsHint,
    updated_at: d.updatedLabel,
    updated_at_iso: row.updated_at ? row.updated_at.toISOString() : null,
  });

  /**
   * `mine` always carries the AUTHENTICATED user's id. The repository throws a
   * raw Error when it is missing; that must never surface on the HTTP path, and
   * must never fall through to the portfolio (R-PFM-002).
   */
  private async resolveScope(
    userId: number,
    scope: PfmScopeEnum,
  ): Promise<PfmRepositoryScope> {
    if (!Number.isInteger(userId)) {
      throw new ForbiddenException(
        'CGIAR Portfolio Contribution Monitor requires an authenticated user',
      );
    }
    // Read once per request, so every number of one response uses the same year.
    const reportYear = await this.repository.findReportYear();
    return scope === PfmScopeEnum.ALL
      ? { scope: PfmScopeEnum.ALL, reportYear }
      : { scope: PfmScopeEnum.MINE, userId, reportYear };
  }

  private toFilters(query: PfmQueueQueryDto): PfmQueueFilters {
    const filters: PfmQueueFilters = {};
    if (query.project) filters.project = query.project;
    if (query.sp) filters.sp = query.sp;
    if (query.type != null) filters.type = query.type;
    if (query.synced_month) filters.synced_month = query.synced_month;
    if (query.chip) filters.chip = query.chip;
    return filters;
  }

  private logRequest(
    endpoint: string,
    userId: number,
    scope: PfmScopeEnum,
    filterKeys: string[],
    rowCount: number,
    startedAt: number,
  ): void {
    new LoggerUtil({
      custom: { class: PooledFundingMonitorService.name, function: endpoint },
    })._debug(
      `scope=${scope} filters=[${filterKeys.join(',')}] rows=${rowCount} duration_ms=${Math.round(performance.now() - startedAt)}`,
      { userId: String(userId) },
    );
  }
}
