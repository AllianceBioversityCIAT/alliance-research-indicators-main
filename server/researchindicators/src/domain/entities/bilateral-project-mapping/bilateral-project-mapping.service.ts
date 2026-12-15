import {
  ConflictException,
  ForbiddenException,
  HttpException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { SecRolesEnum } from '../../shared/enum/sec_role.enum';
import {
  PFM_KNOWLEDGE_PRODUCT_INDICATOR_ID,
  PFM_MONITORED_INDICATOR_IDS,
  PFM_PLATFORM_CODE,
  PFM_TIP_PLATFORM_CODE,
} from '../pooled-funding-monitor/repositories/pooled-funding-monitor.repository';
import { DataSource, SelectQueryBuilder } from 'typeorm';
import { User } from '../../complementary-entities/secondary/user/user.entity';
import { BilateralProjectMapping } from './entities/bilateral-project-mapping.entity';
import { BilateralProjectMappingRepository } from './repositories/bilateral-project-mapping.repository';
import { AgressoContract } from '../agresso-contract/entities/agresso-contract.entity';
import { ClarisaProjectsService } from '../../tools/clarisa/projects/clarisa-projects.service';
import { ClarisaProject } from '../../tools/clarisa/projects/dto/clarisa-project.types';
import { CreateBilateralProjectMappingDto } from './dto/create-bilateral-project-mapping.dto';
import { UpdateBilateralProjectMappingDto } from './dto/update-bilateral-project-mapping.dto';
import {
  EnrichedBilateralProjectMapping,
  ListBilateralProjectMappingsQueryDto,
  PaginatedBilateralProjectMappings,
} from './dto/list-bilateral-project-mappings.query.dto';
import { MappingSourceEnum } from './enum/mapping-source.enum';
import { ReportingYearResolver } from '../../shared/utils/reporting-year.resolver';
import { LoggerUtil } from '../../shared/utils/logger.util';
import { sqlErrorsHelper } from '../../shared/const/sql-errors.const';
import { normalizeExternalCode } from './utils/external-code.util';

// @sdd-spec docs/specs/bilateral-module/pending-items — T-15.14 / R-BIL-080 / R-BIL-078
// @sdd-spec docs/specs/changes/bilateral-mapping-table-enhancements — T-BTE-01 / R-BTE-002 / NFR-BTE-003 / DD-1
// @akili-spec docs/specs/bilateral/annualized-project-mapping — T-06 /
// R-APM-004, R-APM-006, R-APM-011, design §6.5, DD-5, DD-6.
//
// SINGLETON-SCOPED BY DESIGN — see ../bilateral/bilateral.service.ts header
// and parent design.md §3.4 Constraint A. Do NOT inject CurrentUserUtil or
// ResultsUtil; the User is passed in from the controller.
//
// create() upserts the current-year row for the agreement (active or not).
// A concurrent insert can still hit 1062, and the row lock can hit 1213 or
// 1205. Those three are retried once in a fresh transaction. A second
// failure is a mapped HTTP error, never the driver text.

export type BilateralProjectMappingUpsertResult = BilateralProjectMapping & {
  outcome: 'created' | 'updated';
};

const RETRYABLE_MYSQL_ERRNOS: ReadonlySet<number> = new Set([1062, 1213, 1205]);

// Non-blank first and last name, blank when neither has text (DD-8, R-MFE-010).
// CONCAT_WS skips NULL, so a blank side is turned into NULL before the join.
const STATUS_CHANGED_BY_NAME_SQL =
  "NULLIF(TRIM(CONCAT_WS(' ', NULLIF(TRIM(su.first_name), ''), NULLIF(TRIM(su.last_name), ''))), '')";

/** CLARISA cohort bound for the export only. list() passes no limit (DD-12). */
const EXPORT_COHORT_LIMIT_MS = 10_000;

export interface BilateralMappingScienceProgram {
  code: string | undefined;
  name: string | undefined;
  portfolio: string | undefined;
  allocation: number | undefined;
}

/** One shape from the mapped export (5a) and the pending export (5b). */
export interface BilateralMappingExportResult<TRow> {
  reportingYear: number;
  rows: TRow[];
  clarisaAvailable: boolean;
  /** True only when CLARISA answered with an empty cohort. */
  clarisaCohortEmpty: boolean;
}

export interface MappedBilateralExportRow
  extends EnrichedBilateralProjectMapping {
  status_changed_by_name: string | null;
  sciencePrograms: BilateralMappingScienceProgram[];
}

const mysqlErrno = (error: unknown): number | undefined => {
  if (!error || typeof error !== 'object') return undefined;
  const candidate = error as {
    errno?: unknown;
    driverError?: { errno?: unknown };
  };
  if (typeof candidate.errno === 'number') return candidate.errno;
  if (typeof candidate.driverError?.errno === 'number') {
    return candidate.driverError.errno;
  }
  return undefined;
};

const isRetryableMysql = (error: unknown): boolean => {
  const errno = mysqlErrno(error);
  return errno !== undefined && RETRYABLE_MYSQL_ERRNOS.has(errno);
};

@Injectable()
export class BilateralProjectMappingService {
  private readonly logger: LoggerUtil = new LoggerUtil({
    name: BilateralProjectMappingService.name,
  });

  constructor(
    private readonly repo: BilateralProjectMappingRepository,
    private readonly dataSource: DataSource,
    private readonly clarisaProjectsService: ClarisaProjectsService,
    private readonly reportingYearResolver: ReportingYearResolver,
  ) {}

  async list(
    query: ListBilateralProjectMappingsQueryDto,
  ): Promise<
    PaginatedBilateralProjectMappings<EnrichedBilateralProjectMapping>
  > {
    const page = query.page ?? 1;
    const limit = query.limit ?? 50;
    const reportingYear = await this.reportingYearResolver.resolve();
    const qb = this.mappingQuery(query, reportingYear, true);

    const [rawAndEntities, total] = await Promise.all([
      qb.getRawAndEntities(),
      qb.getCount(),
    ]);

    const projects = await this.cohortForList(reportingYear);
    const items = this.enrichRows(
      rawAndEntities.entities,
      rawAndEntities.raw,
      projects,
    );

    return {
      items,
      meta: {
        total,
        page,
        limit,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    };
  }

  // @akili-spec docs/specs/bilateral/mapping-filtered-export — T-03 /
  // R-MFE-002, R-MFE-006, R-MFE-010, R-MFE-011, DD-3, DD-8.
  //
  // Mapped and Inactive export (design §2.1 row 5a). Same filters as list(),
  // no page, and the cohort load carries the 10s limit. The year is resolved
  // once and returned even when nothing matches.
  async exportMappings(
    query: ListBilateralProjectMappingsQueryDto = {},
  ): Promise<BilateralMappingExportResult<MappedBilateralExportRow>> {
    const reportingYear = await this.reportingYearResolver.resolve();
    const qb = this.mappingQuery(query, reportingYear, false);
    const { entities, raw } = await qb.getRawAndEntities();
    const { projects, available } =
      await this.clarisaProjectsService.loadBilateralCohort(
        reportingYear,
        EXPORT_COHORT_LIMIT_MS,
      );
    const cohort = Array.isArray(projects) ? projects : [];
    const programs = new Map<number, BilateralMappingScienceProgram[]>();
    for (const project of cohort) {
      if (project.id === undefined || project.id === null) continue;
      programs.set(
        project.id,
        this.clarisaProjectsService.scienceProgramsFor(project),
      );
    }
    const rows = this.enrichRows(entities, raw, cohort).map((row) => ({
      ...row,
      status_changed_by_name: row.status_changed_by_name ?? null,
      sciencePrograms: programs.get(row.clarisa_project_id) ?? [],
    }));

    return {
      reportingYear,
      rows,
      clarisaAvailable: available,
      clarisaCohortEmpty: available && cohort.length === 0,
    };
  }

  /**
   * Shared by list() and exportMappings(). The paged query is the only one
   * that adds the primary-key tie-break and skip/take (design §10).
   */
  private mappingQuery(
    query: ListBilateralProjectMappingsQueryDto,
    reportingYear: number,
    paged: boolean,
  ): SelectQueryBuilder<BilateralProjectMapping> {
    const qb = this.repo
      .createQueryBuilder('bpm')
      .leftJoin(
        AgressoContract,
        'ac',
        'ac.agreement_id = bpm.agresso_agreement_id',
      )
      .leftJoin('sec_users', 'su', 'su.sec_user_id = bpm.status_changed_by')
      .addSelect(['ac.description', 'ac.projectDescription'])
      .addSelect(STATUS_CHANGED_BY_NAME_SQL, 'status_changed_by_name')
      .andWhere('bpm.reporting_year = :reportingYear', { reportingYear })
      .orderBy('bpm.updated_at', 'DESC');

    this.applyMappingFilters(qb, query);

    if (paged) {
      const page = query.page ?? 1;
      const limit = query.limit ?? 50;
      qb.addOrderBy('bpm.id', 'DESC')
        .skip((page - 1) * limit)
        .take(limit);
    }

    return qb;
  }

  private applyMappingFilters(
    qb: SelectQueryBuilder<BilateralProjectMapping>,
    query: ListBilateralProjectMappingsQueryDto,
  ): void {
    if (query.status) {
      const normalizedStatus = query.status.toLowerCase();
      if (normalizedStatus === 'mapped') {
        qb.andWhere('bpm.is_active = :is_active', { is_active: true });
      } else if (normalizedStatus === 'inactive') {
        qb.andWhere('bpm.is_active = :is_active', { is_active: false });
      } else if (normalizedStatus === 'pending') {
        qb.andWhere('1 = 0');
      }
    } else if (query.is_active !== undefined) {
      qb.andWhere('bpm.is_active = :is_active', { is_active: query.is_active });
    }

    if (query.source !== undefined) {
      qb.andWhere('bpm.source = :source', { source: query.source });
    }

    if (query.search?.trim()) {
      qb.andWhere(
        '(bpm.agresso_agreement_id LIKE :s OR bpm.clarisa_project_short_name LIKE :s OR ac.description LIKE :s OR ac.projectDescription LIKE :s)',
        { s: `%${query.search.trim()}%` },
      );
    }
  }

  private async cohortForList(
    reportingYear: number,
  ): Promise<ClarisaProject[]> {
    try {
      const { projects } =
        await this.clarisaProjectsService.loadBilateralCohort(reportingYear);
      return Array.isArray(projects) ? projects : [];
    } catch {
      // Non-blocking if CLARISA service is temporarily unavailable
      return [];
    }
  }

  private enrichRows(
    entities: BilateralProjectMapping[],
    raw: any[],
    clarisaProjects: ClarisaProject[],
  ): EnrichedBilateralProjectMapping[] {
    const clarisaNameMap = new Map<number, string>();
    for (const cp of clarisaProjects) {
      if (cp.id !== undefined && cp.id !== null) {
        clarisaNameMap.set(cp.id, cp.full_name ?? cp.short_name ?? '');
      }
    }

    return entities.map((entity, index) => {
      const rawRow = raw[index];
      const agressoDescription =
        rawRow?.ac_description ??
        rawRow?.ac_projectDescription ??
        rawRow?.description ??
        rawRow?.projectDescription ??
        (entity as any).agresso_description ??
        null;

      const clarisaFullName =
        clarisaNameMap.get(entity.clarisa_project_id) ??
        (entity as any).clarisa_project_full_name ??
        null;

      return {
        ...entity,
        agresso_description: agressoDescription,
        clarisa_project_full_name: clarisaFullName,
        status_changed_by_name: this.statusChangedByName(rawRow),
      };
    });
  }

  private statusChangedByName(rawRow: any): string | null {
    const value = rawRow?.status_changed_by_name;
    if (typeof value !== 'string') return null;
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : null;
  }

  async findById(id: number): Promise<BilateralProjectMapping> {
    return this.loadCurrentYearRow(id);
  }

  /**
   * Lookup helper used by BilateralService.getScienceProgramsForResult (T-15.11).
   * Returns the active current-year mapping for the given AGRESSO agreement_id,
   * or null. Uniqueness is one row per (agreement, reporting_year).
   */
  async findActiveByAgreementId(
    agreementId: string,
  ): Promise<BilateralProjectMapping | null> {
    if (!agreementId?.trim()) return null;
    const reportingYear = await this.reportingYearResolver.resolve();
    return this.repo.findOne({
      where: {
        agresso_agreement_id: agreementId.trim(),
        is_active: true,
        reporting_year: reportingYear,
      },
      order: { updated_at: 'DESC' },
    });
  }

  async create(
    dto: CreateBilateralProjectMappingDto,
    user: User,
  ): Promise<BilateralProjectMappingUpsertResult> {
    try {
      return await this.writeUpsert(dto, user);
    } catch (error) {
      if (!isRetryableMysql(error)) throw error;
      this.logger._warn(
        `bilateral mapping upsert retry after MySQL errno ${mysqlErrno(error)}`,
      );
      try {
        return await this.writeUpsert(dto, user);
      } catch (retryError) {
        if (!isRetryableMysql(retryError)) throw retryError;
        const mapped = sqlErrorsHelper({ errno: mysqlErrno(retryError) });
        throw new HttpException(mapped.message, mapped.status);
      }
    }
  }

  async update(
    id: number,
    dto: UpdateBilateralProjectMappingDto,
    user: User,
  ): Promise<BilateralProjectMapping> {
    const row = await this.loadCurrentYearRow(id);
    const actorUserId = user.sec_user_id;

    await this.applyClarisaProjectChange(row, dto);
    if (dto.confidence_score !== undefined) {
      row.confidence_score = dto.confidence_score;
    }
    if (dto.notes !== undefined) {
      row.notes = dto.notes;
    }
    row.updated_by = actorUserId;

    return this.repo.save(row);
  }

  async deactivate(
    id: number,
    user: User,
    justification?: string,
    notes?: string,
  ): Promise<BilateralProjectMapping> {
    const row = await this.loadCurrentYearRow(id);
    const writeJustification = justification !== undefined;
    const writeNotes = notes !== undefined;
    if (row.is_active === false) {
      if (!writeJustification && !writeNotes) {
        // Idempotent — already deactivated, nothing to record.
        return row;
      }
      if (writeJustification) {
        row.status_justification = justification;
      }
      if (writeNotes) {
        row.notes = notes;
      }
      row.updated_by = user.sec_user_id;
      return this.repo.save(row);
    }
    const statusChangedAt = new Date();
    row.is_active = false;
    row.deleted_at = statusChangedAt;
    row.status_changed_at = statusChangedAt;
    row.status_changed_by = user.sec_user_id;
    row.updated_by = user.sec_user_id;
    if (writeJustification) {
      row.status_justification = justification;
    }
    if (writeNotes) {
      row.notes = notes;
    }
    return this.repo.save(row);
  }

  /**
   * Who may activate / inactivate a mapping. An admin (System or Center) passes unchanged, as in
   * Bilateral Mapping. Anyone else, from the CGIAR Portfolio monitor ("no results this year"),
   * must be the PI or an active delegate of the mapping's project (the My Projects rule), may not
   * change its CLARISA project, and may inactivate only a project with no monitored result of the
   * mapping's year. Activate and deactivate themselves are the same for everyone.
   */
  async assertCanChangeStatus(
    id: number,
    user: { sec_user_id: number; roles?: number[] },
    action: 'activate' | 'deactivate',
    clarisaProjectId?: number,
  ): Promise<void> {
    const roles = Array.isArray(user?.roles) ? user.roles : [];
    if (
      roles.includes(SecRolesEnum.SYSTEM_ADMIN) ||
      roles.includes(SecRolesEnum.CENTER_ADMIN)
    ) {
      return;
    }
    const row = await this.loadCurrentYearRow(id);
    if (clarisaProjectId !== undefined) {
      throw new ForbiddenException(
        'Only an admin can change the CLARISA project of a mapping',
      );
    }
    if (
      !(await this.managesAgreement(user.sec_user_id, row.agresso_agreement_id))
    ) {
      throw new ForbiddenException(
        'Only the PI or an active PI delegate of this project can change its mapping status',
      );
    }
    if (
      action === 'deactivate' &&
      row.is_active !== false &&
      (await this.countMonitoredResults(
        row.agresso_agreement_id,
        row.reporting_year,
      )) > 0
    ) {
      throw new ConflictException(
        `This project already has results for ${row.reporting_year}, so it cannot be marked as reporting no results`,
      );
    }
  }

  /** The user is the project lead (carnet through the e-mail join) or an active delegate. */
  private async managesAgreement(
    userId: number,
    agreementId: string,
  ): Promise<boolean> {
    if (!Number.isInteger(userId)) return false;
    const rows: unknown[] = await this.dataSource.query(
      `SELECT 1 AS ok
       FROM agresso_contracts ac
       WHERE ac.agreement_id = ?
         AND (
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
         )
       LIMIT 1`,
      [agreementId, userId, userId],
    );
    return rows.length > 0;
  }

  /**
   * Results of the project the CGIAR Portfolio monitor counts for the year: same platforms,
   * types and primary-contract link as its query, so the monitor's "no results" and this agree.
   */
  private async countMonitoredResults(
    agreementId: string,
    reportingYear: number,
  ): Promise<number> {
    const rows: { total: string | number }[] = await this.dataSource.query(
      `SELECT COUNT(DISTINCT r.result_official_code, r.platform_code) AS total
       FROM results r
       INNER JOIN result_contracts rc
         ON rc.result_id = r.result_id
        AND rc.is_primary = 1
        AND rc.is_active = 1
       WHERE rc.contract_id = ?
         AND r.report_year_id = ?
         AND r.is_active = 1
         AND r.is_snapshot = 0
         AND r.deleted_at IS NULL
         AND (r.platform_code = ? OR (r.platform_code = ? AND r.indicator_id = ?))
         AND r.indicator_id IN (${PFM_MONITORED_INDICATOR_IDS.join(', ')})`,
      [
        agreementId,
        reportingYear,
        PFM_PLATFORM_CODE,
        PFM_TIP_PLATFORM_CODE,
        PFM_KNOWLEDGE_PRODUCT_INDICATOR_ID,
      ],
    );
    return Number(rows[0]?.total ?? 0);
  }

  async activate(
    id: number,
    user: User,
    notes?: string,
    clarisaProjectId?: number,
    justification?: string,
  ): Promise<BilateralProjectMapping> {
    const row = await this.loadCurrentYearRow(id);
    const projectDiffers =
      clarisaProjectId !== undefined &&
      clarisaProjectId !== row.clarisa_project_id;
    const trimmedJustification =
      typeof justification === 'string' ? justification.trim() : undefined;
    const writeJustification =
      trimmedJustification !== undefined && trimmedJustification.length > 0;
    if (row.is_active === true) {
      if (notes === undefined && !projectDiffers && !writeJustification) {
        return row;
      }
    } else {
      row.is_active = true;
      row.deleted_at = null;
      row.status_changed_at = new Date();
      row.status_changed_by = user.sec_user_id;
    }
    row.updated_by = user.sec_user_id;
    if (notes !== undefined) {
      row.notes = notes;
    }
    if (writeJustification) {
      row.status_justification = trimmedJustification;
    }
    if (projectDiffers) {
      await this.applyClarisaProjectChange(row, {
        clarisa_project_id: clarisaProjectId,
      });
    }
    return this.repo.save(row);
  }

  /**
   * Project-change half of update(). A supplied short name is copied; a
   * changed clarisa_project_id refreshes clarisa_external_code from CLARISA.
   * Source becomes MANUAL on every call, matching update() (R-APM-006 AC.5).
   * Activate calls this only when the supplied project id differs.
   */
  private async applyClarisaProjectChange(
    row: BilateralProjectMapping,
    dto: {
      clarisa_project_id?: number;
      clarisa_project_short_name?: string;
    },
  ): Promise<void> {
    const previousProjectId = row.clarisa_project_id;
    if (dto.clarisa_project_id !== undefined) {
      row.clarisa_project_id = dto.clarisa_project_id;
    }
    if (dto.clarisa_project_short_name !== undefined) {
      row.clarisa_project_short_name = dto.clarisa_project_short_name;
    }
    const projectChanged =
      dto.clarisa_project_id !== undefined &&
      dto.clarisa_project_id !== previousProjectId;
    if (projectChanged) {
      row.clarisa_external_code = await this.externalCodeFor(
        dto.clarisa_project_id,
      );
    }
    // Every human PATCH stores MANUAL. A submitted source is ignored
    // (R-APM-006 AC.5), whether or not the project changed.
    row.source = MappingSourceEnum.MANUAL;
  }

  private async loadCurrentYearRow(
    id: number,
  ): Promise<BilateralProjectMapping> {
    const row = await this.repo.findOne({ where: { id } });
    if (!row) {
      throw new NotFoundException('Bilateral project mapping not found');
    }
    const reportingYear = await this.reportingYearResolver.resolve();
    if (row.reporting_year !== reportingYear) {
      throw new NotFoundException('Bilateral project mapping not found');
    }
    return row;
  }

  private async writeUpsert(
    dto: CreateBilateralProjectMappingDto,
    user: User,
  ): Promise<BilateralProjectMappingUpsertResult> {
    const actorUserId = user.sec_user_id;
    const agreementId = dto.agresso_agreement_id.trim();
    const reportingYear = await this.reportingYearResolver.resolve();
    // Resolved before the transaction so no CLARISA call (possibly a cold
    // full-feed fetch) runs while the pessimistic_write row lock is held.
    // Used only when the row is created or its project changes.
    const externalCode = await this.externalCodeFor(dto.clarisa_project_id);

    return this.dataSource.transaction(async (manager) => {
      const txRepo = manager.getRepository(BilateralProjectMapping);
      const existing = await txRepo
        .createQueryBuilder('bpm')
        .setLock('pessimistic_write')
        .where('bpm.agresso_agreement_id = :id', { id: agreementId })
        .andWhere('bpm.reporting_year = :reportingYear', { reportingYear })
        .getOne();

      if (!existing) {
        const row = txRepo.create({
          agresso_agreement_id: agreementId,
          reporting_year: reportingYear,
          clarisa_project_id: dto.clarisa_project_id,
          clarisa_project_short_name: dto.clarisa_project_short_name ?? null,
          clarisa_external_code: externalCode,
          // A person submitted this insert. A submitted source is ignored
          // (R-APM-006 AC.5).
          source: MappingSourceEnum.MANUAL,
          confidence_score: dto.confidence_score ?? null,
          notes: dto.notes ?? null,
          is_active: true,
          created_by: actorUserId,
          updated_by: actorUserId,
        });
        const saved = await txRepo.save(row);
        return { ...saved, outcome: 'created' };
      }

      const projectChanged =
        existing.clarisa_project_id !== dto.clarisa_project_id;
      existing.clarisa_project_id = dto.clarisa_project_id;
      if (dto.clarisa_project_short_name !== undefined) {
        existing.clarisa_project_short_name = dto.clarisa_project_short_name;
      }
      // A person submitted this branch, including a resubmit of the same
      // project. Submitted source is ignored (FB-1).
      existing.source = MappingSourceEnum.MANUAL;
      if (projectChanged) {
        existing.clarisa_external_code = externalCode;
      }
      if (dto.confidence_score !== undefined) {
        existing.confidence_score = dto.confidence_score;
      }
      if (dto.notes !== undefined) {
        existing.notes = dto.notes;
      }
      existing.updated_by = actorUserId;
      const saved = await txRepo.save(existing);
      return { ...saved, outcome: 'updated' };
    });
  }

  private async externalCodeFor(projectId: number): Promise<string | null> {
    try {
      const project =
        await this.clarisaProjectsService.findProjectById(projectId);
      if (!project) return null;
      const normalized = normalizeExternalCode(
        project.external_code,
      ).normalized;
      return normalized || null;
    } catch (error) {
      const detail = error instanceof Error ? error.message : 'unknown error';
      this.logger._warn(
        `CLARISA feed error while refreshing clarisa_external_code for project ${projectId}: ${detail}`,
      );
      return null;
    }
  }
}
