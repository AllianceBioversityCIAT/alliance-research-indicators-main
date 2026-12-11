// @akili-spec institutional-performance/institutional-indicators
import { Injectable } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import { CurrentUserUtil } from '../../shared/utils/current-user.util';
import { ControlListMetadataService } from '../control-lists/control-list-metadata.service';
import { OrgStructureReadService } from '../organizational-structure/org-structure-read.service';
import { CreateKpiDto } from './dto/create-kpi.dto';
import { KPI_TARGET_LIMIT } from './dto/kpi-target-number.decorator';
import { KpiFieldsDto } from './dto/kpi-fields.dto';
import { UpdateKpiDto } from './dto/update-kpi.dto';
import {
  diffFields,
  EMPTY_KPI_FIELDS,
  KpiFieldDiff,
  snapshotChanges,
} from './kpi-diff.util';
import {
  conflict,
  invalidFields,
  KpiFieldError,
  notFound,
  yearReadOnly,
} from './kpi-errors';
import { completenessLabel } from './kpi-completeness.labels';
import { formatKpiCode } from './kpi-code.util';
import {
  KpiCarryForwardResult,
  KpiChangeMap,
  KpiDeadlineResult,
  KpiDeleteResult,
  KpiFields,
  KpiUnitField,
  KpiWriteResult,
} from './kpi-fields.types';
import { KpiReportCountRegistry } from './kpi-report-count.registry';
import { KpiReportLookup } from './kpi-report-lookup';
import { KpiReportingYearResolver } from './kpi-reporting-year.resolver';
import { yearPhase } from './kpi-year-phase.util';
import {
  KpiCoercion,
  KpiRulesInput,
  KpiCompletenessState,
  KpiRulesService,
  KpiRulesState,
  KpiValueRef,
} from './kpi-rules.service';
import { InstitutionalKpi } from './entities/institutional-kpi.entity';
import { InstitutionalKpiChangeLog } from './entities/institutional-kpi-change-log.entity';
import { InstitutionalKpiYear } from './entities/institutional-kpi-year.entity';
import { InstitutionalKpiYearPerson } from './entities/institutional-kpi-year-person.entity';
import { InstitutionalKpiYearUnit } from './entities/institutional-kpi-year-unit.entity';
import { InstitutionalKpiYearSetting } from './entities/institutional-kpi-year-setting.entity';
import {
  KpiChangeAction,
  KpiPersonRole,
  KpiTargetMode,
  KpiYearStatus,
} from './institutional-kpis.types';
import { LoggerUtil } from '../../shared/utils/logger.util';

/** At most this many KPI years per indicator, portfolio and year go to the SMT (R-KPI-010). */
export const SMT_CAP = 2;

interface PortfolioRange {
  id: number;
  start_year: number;
  end_year: number;
}

interface RawYearRow {
  id: number | string;
  kpi_id: number | string;
  portfolio_id: number | string;
  year: number | string;
  indicator_element_id: number | string;
  objective_id: number | string | null;
  statement: string;
  calculation_method: string | null;
  unit_value_id: number | string | null;
  direction_value_id: number | string | null;
  frequency_value_id: number | string | null;
  level_value_id: number | string | null;
  baseline: string | null;
  target_value: number | string | null;
  previous_target?: number | string | null;
  target_mode: KpiTargetMode;
  present_to_smt: number | boolean | null;
  joint_reporting: number | boolean;
  status?: KpiYearStatus;
  data_source: string | null;
  evidence: string | null;
  comments: string | null;
  readiness?: string | null;
  legacy_owner_text?: string | null;
  row_version: number | string;
  created_by: number | string | null;
  created_at: Date | null;
  updated_by: number | string | null;
  updated_at: Date | null;
}

const num = (value: number | string): number => Number(value);
const numOrNull = (value: number | string | null | undefined): number | null =>
  value === null || value === undefined ? null : Number(value);
const boolOrNull = (value: number | boolean | null): boolean | null =>
  value === null ? null : value === true || Number(value) === 1;

/** Blank text is "no value". `undefined` stays "not sent". */
const text = (value: string | null | undefined): string | null | undefined =>
  value === undefined || value === null
    ? value
    : value.trim() === ''
      ? null
      : value.trim();

/** Decimal columns take a fixed 4-decimal string (never a float's own text). */
const decimal = (value: number | null): string | null =>
  value === null ? null : value.toFixed(4);

const SCALAR_COLUMNS = {
  indicatorElementId: 'indicator_element_id',
  objectiveId: 'objective_id',
  statement: 'statement',
  calculationMethod: 'calculation_method',
  unitValueId: 'unit_value_id',
  directionValueId: 'direction_value_id',
  frequencyValueId: 'frequency_value_id',
  levelValueId: 'level_value_id',
  baseline: 'baseline',
  targetValue: 'target_value',
  targetMode: 'target_mode',
  presentToSmt: 'present_to_smt',
  jointReporting: 'joint_reporting',
  dataSource: 'data_source',
  evidence: 'evidence',
  comments: 'comments',
} as const;

const VALUE_FIELDS = [
  'unitValueId',
  'directionValueId',
  'frequencyValueId',
  'levelValueId',
] as const;

const formatClock = (at: Date | null): string => {
  if (!at) return '';
  const date = new Date(at);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
};

/** The reporting deadline is free text of at most this length (R-KPI-017). */
const DEADLINE_MAX = 200;

/**
 * Objective of the next year with the same CODE as the source row's objective
 * (design 5.4, D-KPI-13): the one definition both the unmatched count and the
 * copy use. It takes one parameter, the target year.
 */
const OBJECTIVE_BY_CODE = `
  LEFT JOIN institutional_objectives sobj ON sobj.id = s.objective_id
  LEFT JOIN institutional_objectives tobj
         ON tobj.portfolio_id = s.portfolio_id AND tobj.year = ? AND tobj.code = sobj.code`;

/**
 * Create (K4), update (K5), delete (K6) and carry forward (K7) of a KPI year
 * and the reporting deadline per year (design 5.1, 5.3, 5.4, R-KPI-017). Every write is one
 * transaction that first locks the `portfolios` row (D-KPI-17), so the number
 * allocation, the SMT cap and the version check are serialised per portfolio.
 * Request-scoped through `CurrentUserUtil` (audit from the caller).
 */
@Injectable()
export class KpiWriteService {
  private readonly logger = new LoggerUtil({ name: KpiWriteService.name });

  constructor(
    private readonly dataSource: DataSource,
    private readonly currentUser: CurrentUserUtil,
    private readonly rules: KpiRulesService,
    private readonly controlLists: ControlListMetadataService,
    private readonly orgStructure: OrgStructureReadService,
    private readonly reportCounts: KpiReportCountRegistry,
    private readonly reportingYear: KpiReportingYearResolver,
    private readonly reportLookup: KpiReportLookup,
  ) {}

  /** K4. */
  async create(dto: CreateKpiDto): Promise<KpiWriteResult> {
    return this.dataSource.transaction(async (manager) => {
      const range = await this.lockPortfolio(manager, dto.portfolioId);
      this.assertYearInRange(dto.year, range);
      await this.assertYearWritable(dto.year);
      const userId = this.currentUser.user_id;

      const input = this.inputFromDto(dto);
      input.indicatorElementId = dto.indicatorElementId;
      input.statement = text(dto.statement) ?? '';
      const base: KpiFields = {
        ...EMPTY_KPI_FIELDS,
        indicatorElementId: dto.indicatorElementId,
        statement: '',
      };
      const { next } = await this.resolveWrite(manager, {
        portfolioId: range.id,
        year: dto.year,
        stored: null,
        base,
        input,
      });

      await this.assertSmtCap(manager, {
        portfolioId: range.id,
        year: dto.year,
        indicatorId: next.indicatorElementId,
        excludeYearId: 0,
        applies: next.presentToSmt === true,
      });

      const [{ next_number }] = (await manager.query(
        `SELECT COALESCE(MAX(number), 0) + 1 AS next_number
           FROM institutional_kpis
          WHERE portfolio_id = ?`,
        [range.id],
      )) as Array<{ next_number: number | string }>;
      const number = num(next_number);
      const code = formatKpiCode(number);
      const kpi = await manager.insert(InstitutionalKpi, {
        portfolio_id: range.id,
        number,
        code,
        created_by: userId,
        is_active: true,
      });
      const kpiId = num(kpi.identifiers[0].id as number | string);

      const year = await manager.insert(InstitutionalKpiYear, {
        kpi_id: kpiId,
        portfolio_id: range.id,
        year: dto.year,
        ...this.columnsOf(next, Object.keys(SCALAR_COLUMNS) as never),
        row_version: 1,
        created_by: userId,
        is_active: true,
      });
      const kpiYearId = num(year.identifiers[0].id as number | string);
      await this.replacePeople(
        manager,
        kpiYearId,
        KpiPersonRole.OWNER,
        next.owners,
      );
      await this.replacePeople(
        manager,
        kpiYearId,
        KpiPersonRole.CUSTODIAN,
        next.custodians,
      );
      await this.replaceUnits(manager, kpiYearId, next.units);

      await this.writeLog(manager, {
        kpiId,
        portfolioId: range.id,
        year: dto.year,
        action: 'create',
        changes: {
          code: { old: null, new: code },
          ...this.changesFromNothing(next),
        },
      });
      return { kpiYearId, kpiId, code, rowVersion: 1, changed: true };
    });
  }

  /** K5. */
  async update(kpiYearId: number, dto: UpdateKpiDto): Promise<KpiWriteResult> {
    // Outside the transaction on purpose: a consistent read here would pin the
    // snapshot BEFORE the portfolio lock and hide a writer that committed meanwhile.
    const heads = (await this.dataSource.query(
      'SELECT portfolio_id FROM institutional_kpi_years WHERE id = ?',
      [kpiYearId],
    )) as Array<{ portfolio_id: number | string }>;
    if (!heads[0]) throw notFound(`KPI year ${kpiYearId} not found`);

    return this.dataSource.transaction(async (manager) => {
      const range = await this.lockPortfolio(
        manager,
        num(heads[0].portfolio_id),
      );
      const rows = (await manager.query(
        'SELECT * FROM institutional_kpi_years WHERE id = ? FOR UPDATE',
        [kpiYearId],
      )) as RawYearRow[];
      const row = rows[0];
      if (!row) throw notFound(`KPI year ${kpiYearId} not found`);
      await this.assertYearWritable(num(row.year));
      if (num(row.row_version) !== dto.rowVersion) {
        throw await this.versionConflict(manager, row);
      }
      const userId = this.currentUser.user_id;
      const year = num(row.year);
      const stored = await this.loadStored(manager, row);
      const kpiId = num(row.kpi_id);
      const code = await this.codeOf(manager, kpiId);

      const input = this.inputFromDto(dto);
      if (dto.indicatorElementId !== undefined) {
        input.indicatorElementId = dto.indicatorElementId;
      }
      if (dto.statement !== undefined) {
        input.statement = text(dto.statement) ?? '';
      }
      const { next, coercions } = await this.resolveWrite(manager, {
        portfolioId: range.id,
        year,
        stored,
        base: stored,
        input,
      });
      const diff = diffFields(stored, next);

      if (stored.jointReporting && !next.jointReporting) {
        const counts = await this.reportCounts.countByKpiYearIds([kpiYearId]);
        const shared = counts[kpiYearId]?.sharedContributions ?? 0;
        if (shared > 0) {
          throw conflict(
            `This KPI has ${shared} shared contributions in ${year}. Remove them in Report KPIs first.`,
            { field: 'jointReporting', sharedContributions: shared },
          );
        }
      }

      const indicatorChanged =
        next.indicatorElementId !== stored.indicatorElementId;
      await this.assertSmtCap(manager, {
        portfolioId: range.id,
        year,
        indicatorId: next.indicatorElementId,
        excludeYearId: kpiYearId,
        applies:
          next.presentToSmt === true &&
          (stored.presentToSmt !== true || indicatorChanged),
      });

      await this.assertNoReportOnRemovedUnits(kpiYearId, year, stored, next);

      if (Object.keys(diff.changes).length === 0) {
        return {
          kpiYearId,
          kpiId,
          code,
          rowVersion: num(row.row_version),
          changed: false,
        };
      }

      // A Published KPI year must stay reportable (R-RPT-001): the NEW state,
      // not the stored one, has to be complete.
      if (row.status === KpiYearStatus.PUBLISHED) {
        const missing = await this.missingItems(next, year, manager);
        if (missing.length > 0) {
          throw conflict(
            `${code} is published for ${year} and this change would leave it incomplete: ${missing.join(', ')}. Complete these items, or move it back to draft first.`,
            { rule: 'published_incomplete', missing },
          );
        }
      }

      await this.persistUpdate(manager, {
        kpiYearId,
        rowVersion: dto.rowVersion,
        next,
        diff,
        userId,
      });
      const changes: KpiChangeMap = { ...diff.changes };
      if (coercions.length > 0) {
        changes.coercions = { old: null, new: coercions };
      }
      await this.writeLog(manager, {
        kpiId,
        portfolioId: range.id,
        year,
        action: indicatorChanged ? 'move' : 'update',
        changes,
      });
      return {
        kpiYearId,
        kpiId,
        code,
        rowVersion: dto.rowVersion + 1,
        changed: true,
      };
    });
  }

  /**
   * K6 (design 5.3, R-KPI-013). Order inside the transaction: portfolio lock,
   * year row lock, version check, seam read, snapshot into the change log,
   * physical delete (people and units cascade). Only the year row goes: the
   * identity row in `institutional_kpis` is never deleted.
   *
   * The seam read happens INSIDE the transaction callback, under the portfolio
   * and year-row locks, but on the provider's own connection (the provider
   * interface takes no manager), so it sees committed data only.
   */
  async delete(
    kpiYearId: number,
    rowVersion: number,
  ): Promise<KpiDeleteResult> {
    // Outside the transaction on purpose, as in `update`.
    const heads = (await this.dataSource.query(
      'SELECT portfolio_id FROM institutional_kpi_years WHERE id = ?',
      [kpiYearId],
    )) as Array<{ portfolio_id: number | string }>;
    if (!heads[0]) throw notFound(`KPI year ${kpiYearId} not found`);

    return this.dataSource.transaction(async (manager) => {
      const range = await this.lockPortfolio(
        manager,
        num(heads[0].portfolio_id),
      );
      const rows = (await manager.query(
        'SELECT * FROM institutional_kpi_years WHERE id = ? FOR UPDATE',
        [kpiYearId],
      )) as RawYearRow[];
      const row = rows[0];
      if (!row) throw notFound(`KPI year ${kpiYearId} not found`);
      await this.assertYearWritable(num(row.year));
      if (num(row.row_version) !== rowVersion) {
        throw await this.versionConflict(manager, row);
      }
      const counts = await this.reportCounts.countByKpiYearIds([kpiYearId]);
      const reports = counts[kpiYearId]?.reports ?? 0;
      if (reports > 0) {
        throw conflict('Reports exist. Delete is not possible for this year.', {
          reports,
        });
      }

      const year = num(row.year);
      const kpiId = num(row.kpi_id);
      const code = await this.codeOf(manager, kpiId);
      const stored = await this.loadStored(manager, row);
      // The snapshot is written BEFORE the row goes: once deleted, the row and
      // its people and units cannot be read again.
      await this.writeLog(manager, {
        kpiId,
        portfolioId: range.id,
        year,
        action: 'delete',
        changes: {
          code: { old: code, new: null },
          ...snapshotChanges(stored),
          previousTarget: { old: numOrNull(row.previous_target), new: null },
          readiness: { old: row.readiness ?? null, new: null },
          legacyOwnerText: { old: row.legacy_owner_text ?? null, new: null },
          rowVersion: { old: num(row.row_version), new: null },
        },
      });
      await manager.delete(InstitutionalKpiYear, { id: kpiYearId });
      return { kpiYearId, kpiId, code, year };
    });
  }

  /**
   * K7 (design 5.4, R-KPI-016). One transaction, set-based: the copy is an
   * `INSERT ... SELECT`, so every decimal travels as stored text and never
   * through a float. The checks run BEFORE any write, and everything written
   * (years, people, units, change log) commits or rolls back together.
   */
  async carryForward(
    portfolioId: number,
    fromYear: number,
  ): Promise<KpiCarryForwardResult> {
    const result = await this.dataSource.transaction(async (manager) => {
      const range = await this.lockPortfolio(manager, portfolioId);
      this.assertYearInRange(fromYear, range, 'fromYear');
      if (fromYear >= range.end_year) {
        throw invalidFields([
          {
            field: 'fromYear',
            rule: 'last_year',
            message: `${fromYear} is the last year of the portfolio: there is no next year to carry forward to`,
          },
        ]);
      }
      const toYear = fromYear + 1;
      await this.assertYearWritable(toYear);
      const userId = this.currentUser.user_id;

      const yearsOf = async (year: number): Promise<number> =>
        num(
          (
            (await manager.query(
              `SELECT COUNT(*) AS n FROM institutional_kpi_years
                WHERE portfolio_id = ? AND year = ?`,
              [range.id, year],
            )) as Array<{ n: number | string }>
          )[0].n,
        );
      if ((await yearsOf(fromYear)) === 0) {
        throw invalidFields([
          {
            field: 'fromYear',
            rule: 'no_kpis',
            message: `${fromYear} has no KPIs to carry forward`,
          },
        ]);
      }
      // Shared lock on the next year's objectives until commit, so child 3 cannot
      // delete or change one between this check and the copy. It reads `statement`
      // (not in any index) on purpose: a bare COUNT(*) is answered from the
      // secondary index and would lock index entries only, not the rows that child
      // 3's `lockObjective` takes first.
      const objectives = (await manager.query(
        `SELECT id, statement FROM institutional_objectives
          WHERE portfolio_id = ? AND year = ? FOR SHARE`,
        [range.id, toYear],
      )) as Array<{ id: number | string }>;
      if (objectives.length === 0) {
        throw conflict(
          `Add the ${toYear} Institutional Objectives first (ODS Admin › Institutional Objectives).`,
          { field: 'toYear', toYear },
        );
      }
      if ((await yearsOf(toYear)) > 0) {
        throw conflict(
          `${toYear} already has KPIs. A carry forward only fills a year that has none.`,
          { field: 'toYear', toYear },
        );
      }

      await manager.query(
        `INSERT INTO institutional_kpi_years
           (kpi_id, portfolio_id, year, indicator_element_id, objective_id, statement,
            calculation_method, unit_value_id, direction_value_id, frequency_value_id,
            level_value_id, baseline, target_value, previous_target, target_mode,
            present_to_smt, joint_reporting, data_source, evidence, comments,
            readiness, legacy_owner_text, row_version, created_by, is_active)
         SELECT s.kpi_id, s.portfolio_id, ?, s.indicator_element_id, tobj.id, s.statement,
                s.calculation_method, s.unit_value_id, s.direction_value_id, s.frequency_value_id,
                s.level_value_id, s.baseline, NULL, s.target_value, s.target_mode,
                s.present_to_smt, s.joint_reporting, s.data_source, s.evidence, s.comments,
                s.readiness, s.legacy_owner_text, 1, ?, 1
           FROM institutional_kpi_years s ${OBJECTIVE_BY_CODE}
          WHERE s.portfolio_id = ? AND s.year = ?
          ORDER BY s.id`,
        [toYear, userId, toYear, range.id, fromYear],
      );
      await manager.query(
        `INSERT INTO institutional_kpi_year_people
           (kpi_year_id, role, staff_carnet, position, created_by, is_active)
         SELECT n.id, p.role, p.staff_carnet, p.position, ?, 1
           FROM institutional_kpi_year_people p
           JOIN institutional_kpi_years s ON s.id = p.kpi_year_id
           JOIN institutional_kpi_years n ON n.kpi_id = s.kpi_id AND n.year = ?
          WHERE s.portfolio_id = ? AND s.year = ?`,
        [userId, toYear, range.id, fromYear],
      );
      await manager.query(
        `INSERT INTO institutional_kpi_year_units
           (kpi_year_id, org_unit_id, unit_target, position, created_by, is_active)
         SELECT n.id, u.org_unit_id, NULL, u.position, ?, 1
           FROM institutional_kpi_year_units u
           JOIN institutional_kpi_years s ON s.id = u.kpi_year_id
           JOIN institutional_kpi_years n ON n.kpi_id = s.kpi_id AND n.year = ?
          WHERE s.portfolio_id = ? AND s.year = ?`,
        [userId, toYear, range.id, fromYear],
      );

      // From the rows actually written, not from a read taken before the copy:
      // source rows that HAVE an objective whose copy got none.
      const [{ n: withoutObjective }] = (await manager.query(
        `SELECT COUNT(*) AS n
           FROM institutional_kpi_years t
           JOIN institutional_kpi_years s ON s.kpi_id = t.kpi_id AND s.year = ?
          WHERE t.portfolio_id = ? AND t.year = ?
            AND s.objective_id IS NOT NULL AND t.objective_id IS NULL`,
        [fromYear, range.id, toYear],
      )) as Array<{ n: number | string }>;

      const entries = await this.carryForwardEntries(manager, {
        portfolioId: range.id,
        fromYear,
        toYear,
      });
      await manager.insert(InstitutionalKpiChangeLog, entries);
      return {
        portfolioId: range.id,
        fromYear,
        toYear,
        copied: entries.length,
        withoutObjective: num(withoutObjective),
      };
    });
    this.logger._log(
      `institutional_kpis.carry_forward portfolio=${result.portfolioId} fromYear=${result.fromYear} toYear=${result.toYear} copied=${result.copied} withoutObjective=${result.withoutObjective} user=${this.currentUser.user_id}`,
    );
    return result;
  }

  /** One `carry_forward` entry per new KPI year, built from what was just written. */
  private async carryForwardEntries(
    manager: EntityManager,
    ctx: { portfolioId: number; fromYear: number; toYear: number },
  ) {
    const params = [ctx.portfolioId, ctx.toYear];
    const created = (await manager.query(
      `SELECT y.*, k.code AS kpi_code
         FROM institutional_kpi_years y
         JOIN institutional_kpis k ON k.id = y.kpi_id
        WHERE y.portfolio_id = ? AND y.year = ?
        ORDER BY k.number`,
      params,
    )) as Array<RawYearRow & { kpi_code: string }>;
    const people = (await manager.query(
      `SELECT p.kpi_year_id, p.role, p.staff_carnet
         FROM institutional_kpi_year_people p
         JOIN institutional_kpi_years y ON y.id = p.kpi_year_id
        WHERE y.portfolio_id = ? AND y.year = ?
        ORDER BY p.kpi_year_id, p.role, p.position`,
      params,
    )) as Array<{
      kpi_year_id: number | string;
      role: KpiPersonRole;
      staff_carnet: string;
    }>;
    const units = (await manager.query(
      `SELECT u.kpi_year_id, u.org_unit_id, u.unit_target
         FROM institutional_kpi_year_units u
         JOIN institutional_kpi_years y ON y.id = u.kpi_year_id
        WHERE y.portfolio_id = ? AND y.year = ?
        ORDER BY u.kpi_year_id, u.position`,
      params,
    )) as Array<{
      kpi_year_id: number | string;
      org_unit_id: number | string;
      unit_target: string | null;
    }>;
    return created.map((row) => {
      const id = num(row.id);
      const next = this.fieldsOf(
        row,
        people.filter((p) => num(p.kpi_year_id) === id),
        units.filter((u) => num(u.kpi_year_id) === id),
      );
      const changes: KpiChangeMap = {
        code: { old: null, new: row.kpi_code },
        carriedFromYear: { old: null, new: ctx.fromYear },
        ...this.changesFromNothing(next),
      };
      const previous = numOrNull(row.previous_target);
      if (previous !== null)
        changes.previousTarget = { old: null, new: previous };
      if (row.readiness != null) {
        changes.readiness = { old: null, new: row.readiness };
      }
      if (row.legacy_owner_text != null) {
        changes.legacyOwnerText = { old: null, new: row.legacy_owner_text };
      }
      return {
        kpi_id: num(row.kpi_id),
        portfolio_id: ctx.portfolioId,
        year: ctx.toYear,
        action: 'carry_forward' as const,
        changes,
        created_by: this.currentUser.user_id,
        is_active: true,
      };
    });
  }

  /** R-KPI-017: save or clear (blank) the deadline text of a portfolio-year. The read is `KpiReadService.getReportingDeadline`. */
  async setReportingDeadline(
    portfolioId: number,
    year: number,
    deadline: string | null,
  ): Promise<KpiDeadlineResult> {
    const next = text(deadline) ?? null;
    if (next !== null && next.length > DEADLINE_MAX) {
      throw invalidFields([
        {
          field: 'reportingDeadline',
          rule: 'too_long',
          message: `reportingDeadline must be at most ${DEADLINE_MAX} characters`,
        },
      ]);
    }
    return this.dataSource.transaction(async (manager) => {
      const range = await this.lockPortfolio(manager, portfolioId);
      this.assertYearInRange(year, range);
      await this.assertYearWritable(year);
      const rows = (await manager.query(
        `SELECT id, reporting_deadline FROM institutional_kpi_year_settings
          WHERE portfolio_id = ? AND year = ? FOR UPDATE`,
        [range.id, year],
      )) as Array<{ id: number | string; reporting_deadline: string | null }>;
      const old = rows[0]?.reporting_deadline ?? null;
      const base = { portfolioId: range.id, year, reportingDeadline: next };
      if (old === next) return { ...base, changed: false };

      const userId = this.currentUser.user_id;
      if (rows[0]) {
        await manager.update(
          InstitutionalKpiYearSetting,
          { id: num(rows[0].id) },
          { reporting_deadline: next, updated_by: userId },
        );
      } else {
        await manager.insert(InstitutionalKpiYearSetting, {
          portfolio_id: range.id,
          year,
          reporting_deadline: next,
          created_by: userId,
          is_active: true,
        });
      }
      await this.writeLog(manager, {
        kpiId: null,
        portfolioId: range.id,
        year,
        action: 'deadline',
        changes: { reportingDeadline: { old, new: next } },
      });
      return { ...base, changed: true };
    });
  }

  /**
   * K12 (design 5.3, R-RPT-001). Lock order as K5 and K6: the `portfolios` row
   * first, then the KPI-year row, so it cannot deadlock with them or with the
   * reporting pipeline (which locks only the KPI-year). Gates: year writable,
   * version, not already published, then `completeness` of the stored state
   * empty. The check is server-side: it never trusts what the client showed.
   */
  async publish(
    kpiYearId: number,
    rowVersion: number,
  ): Promise<KpiWriteResult> {
    return this.changeStatus(kpiYearId, rowVersion, 'publish');
  }

  /**
   * K13 (design 5.3, R-RPT-001). Same lock order as K12. Gates: year writable,
   * version, currently published, then the report-count seam `reports` is 0
   * (a Draft or Submitted report in any unit blocks it). Nothing is written
   * when a gate fails.
   */
  async unpublish(
    kpiYearId: number,
    rowVersion: number,
  ): Promise<KpiWriteResult> {
    return this.changeStatus(kpiYearId, rowVersion, 'unpublish');
  }

  private async changeStatus(
    kpiYearId: number,
    rowVersion: number,
    action: 'publish' | 'unpublish',
  ): Promise<KpiWriteResult> {
    // Outside the transaction on purpose, as in `update`.
    const heads = (await this.dataSource.query(
      'SELECT portfolio_id FROM institutional_kpi_years WHERE id = ?',
      [kpiYearId],
    )) as Array<{ portfolio_id: number | string }>;
    if (!heads[0]) throw notFound(`KPI year ${kpiYearId} not found`);

    const result = await this.dataSource.transaction(async (manager) => {
      const range = await this.lockPortfolio(
        manager,
        num(heads[0].portfolio_id),
      );
      const rows = (await manager.query(
        'SELECT * FROM institutional_kpi_years WHERE id = ? FOR UPDATE',
        [kpiYearId],
      )) as RawYearRow[];
      const row = rows[0];
      if (!row) throw notFound(`KPI year ${kpiYearId} not found`);
      const year = num(row.year);
      await this.assertYearWritable(year);
      if (num(row.row_version) !== rowVersion) {
        throw await this.versionConflict(manager, row);
      }
      const kpiId = num(row.kpi_id);
      const code = await this.codeOf(manager, kpiId);
      const published = row.status === KpiYearStatus.PUBLISHED;

      if (action === 'publish') {
        if (published) {
          throw conflict(`${code} is already published for ${year}.`, {
            rule: 'already_published',
          });
        }
        const stored = await this.loadStored(manager, row);
        const missing = await this.missingItems(stored, year, manager);
        if (missing.length > 0) {
          throw conflict(
            `${code} cannot be published for ${year}: it is missing ${missing.join(', ')}.`,
            { rule: 'incomplete', missing },
          );
        }
      } else {
        if (!published) {
          throw conflict(`${code} is not published for ${year}.`, {
            rule: 'not_published',
          });
        }
        const counts = await this.reportCounts.countByKpiYearIds([kpiYearId]);
        const reports = counts[kpiYearId]?.reports ?? 0;
        if (reports > 0) {
          throw conflict(
            `${reports} ${reports === 1 ? 'report exists' : 'reports exist'} for this KPI in ${year}. Back to draft is only possible when no unit has a Draft or Submitted report.`,
            { rule: 'reports_exist', reports },
          );
        }
      }

      const from = published ? KpiYearStatus.PUBLISHED : KpiYearStatus.DRAFT;
      const to =
        action === 'publish' ? KpiYearStatus.PUBLISHED : KpiYearStatus.DRAFT;
      const updated = await manager
        .createQueryBuilder()
        .update(InstitutionalKpiYear)
        .set({
          status: to,
          row_version: () => 'row_version + 1',
          updated_by: this.currentUser.user_id,
        })
        .where('id = :id AND row_version = :version', {
          id: kpiYearId,
          version: rowVersion,
        })
        .execute();
      if (!updated.affected) {
        // Unreachable under the portfolio and row locks; kept as the D-KPI-6 backstop.
        throw conflict(
          'This KPI was changed by another user. Reload to see their changes.',
          { field: 'rowVersion' },
        );
      }
      await this.writeLog(manager, {
        kpiId,
        portfolioId: range.id,
        year,
        action,
        changes: { status: { old: from, new: to } },
      });
      return {
        write: {
          kpiYearId,
          kpiId,
          code,
          rowVersion: rowVersion + 1,
          changed: true,
        },
        year,
      };
    });
    this.logger._log(
      `institutional_kpis.${action} kpiYear=${kpiYearId} code=${result.write.code} year=${result.year} user=${this.currentUser.user_id}`,
    );
    return result.write;
  }

  /**
   * The labels of every item `completeness` finds missing in a state (the same
   * words the reads show). Membership in the year's structure comes from the
   * year view, the definition the reads use for `inYearStructure`.
   */
  private async missingItems(
    fields: KpiFields,
    year: number,
    manager: EntityManager,
  ): Promise<string[]> {
    const unitIds = fields.units.map((u) => u.orgUnitId);
    const inYear = new Set<number>();
    if (unitIds.length > 0) {
      for (const row of await this.orgStructure.getYearView(year)) {
        inYear.add(row.id);
      }
    }
    const outside = unitIds.filter((id) => !inYear.has(id));
    const state: KpiCompletenessState = {
      ...this.rulesStateOf(fields),
      objectiveId: fields.objectiveId,
      baseline: fields.baseline,
      ownerCount: fields.owners.length,
      custodianCount: fields.custodians.length,
      unitsOutsideStructure: outside,
    };
    const items = this.rules.completeness(state);
    if (items.length === 0) return [];
    const names = new Map<number, string>();
    if (outside.length > 0) {
      const found = (await manager.query(
        `SELECT u.id, u.code, v.name
           FROM org_units u
           LEFT JOIN org_unit_versions v
                  ON v.org_unit_id = u.id
                 AND v.valid_from_year = (
                       SELECT MAX(x.valid_from_year) FROM org_unit_versions x
                        WHERE x.org_unit_id = u.id)
          WHERE u.id IN (${outside.map(() => '?').join(', ')})`,
        outside,
      )) as Array<{ id: number | string; code: string; name: string | null }>;
      for (const unit of found) names.set(num(unit.id), unit.name ?? unit.code);
    }
    return items.map((item) =>
      completenessLabel(
        item,
        year,
        (id) => (id === undefined ? undefined : names.get(id)) ?? `unit ${id}`,
      ),
    );
  }

  /**
   * R-RPT-016: a unit removed from the KPI year may not have a Draft or
   * Submitted report. The lookup is the port child 4 owns (D-RPT-7); with no
   * provider registered it is empty and nothing is refused. Like the count
   * seam it reads on the provider's own connection, under the locks.
   */
  private async assertNoReportOnRemovedUnits(
    kpiYearId: number,
    year: number,
    stored: KpiFields,
    next: KpiFields,
  ): Promise<void> {
    const kept = new Set(next.units.map((u) => u.orgUnitId));
    const removed = stored.units
      .map((u) => u.orgUnitId)
      .filter((id) => !kept.has(id));
    if (removed.length === 0) return;
    const blocking = await this.reportLookup.findByKpiYearUnits(
      kpiYearId,
      removed,
    );
    if (blocking.length === 0) return;
    const resolved = await this.orgStructure.resolve(
      blocking.map((b) => b.orgUnitId),
      year,
    );
    const nameOf = (id: number): string => {
      const row = resolved.find((r) => r.id === id);
      if (!row || 'missing' in row) return `Unit ${id}`;
      return row.version?.name ?? row.code;
    };
    const units = blocking.map((b) => ({
      orgUnitId: b.orgUnitId,
      name: nameOf(b.orgUnitId),
      status: b.status,
    }));
    const sentences = units.map(
      (u) =>
        `${u.name} has a ${u.status === 'SUBMITTED' ? 'Submitted' : 'Draft'} report for this KPI in ${year}.`,
    );
    throw conflict(
      `${sentences.join(' ')} A unit with a report cannot be removed from the KPI.`,
      { field: 'units', rule: 'unit_has_report', units },
    );
  }

  // ---------------------------------------------------------------- pipeline

  /** Design 5.1 steps 2-4: load the references, validate, reject or coerce. */
  private async resolveWrite(
    manager: EntityManager,
    ctx: {
      portfolioId: number;
      year: number;
      stored: KpiFields | null;
      base: KpiFields;
      input: Partial<KpiFields>;
    },
  ): Promise<{ next: KpiFields; coercions: KpiCoercion[] }> {
    const { input, stored, base } = ctx;
    const errors: KpiFieldError[] = [];
    const fail = (field: string, rule: string, message: string) =>
      errors.push({ field, rule, message });

    if (input.statement !== undefined && input.statement === '') {
      fail('statement', 'required', 'statement is required');
    }

    if (input.indicatorElementId !== undefined) {
      const ok = await this.isIndicatorOfPortfolio(
        manager,
        input.indicatorElementId,
        ctx.portfolioId,
      );
      if (!ok) {
        fail(
          'indicatorElementId',
          'not_an_indicator',
          'indicatorElementId must be an indicator-level element of the KPI portfolio',
        );
      }
    }
    if (input.objectiveId !== undefined && input.objectiveId !== null) {
      const ok = await this.isObjectiveOfPortfolioYear(
        manager,
        input.objectiveId,
        ctx.portfolioId,
        ctx.year,
      );
      if (!ok) {
        fail(
          'objectiveId',
          'wrong_portfolio_or_year',
          'objectiveId must be an institutional objective of the same portfolio and year',
        );
      }
    }

    await this.checkPeople(
      manager,
      'owners',
      input.owners,
      stored?.owners,
      errors,
    );
    await this.checkPeople(
      manager,
      'custodians',
      input.custodians,
      stored?.custodians,
      errors,
    );
    await this.checkUnits(input.units, stored?.units, ctx.year, errors);

    const effectiveIds = VALUE_FIELDS.map(
      (key) => (input[key] !== undefined ? input[key] : base[key]) ?? null,
    ).filter((id): id is number => id !== null);
    const loaded = await this.controlLists.forValueIds([
      ...new Set(effectiveIds),
    ]);
    const values: Record<number, KpiValueRef> = Object.fromEntries(loaded);

    const rulesInput: KpiRulesInput = {};
    for (const key of [
      ...VALUE_FIELDS,
      'targetValue',
      'targetMode',
      'presentToSmt',
    ] as const) {
      if (input[key] !== undefined) {
        (rulesInput as Record<string, unknown>)[key] = input[key];
      }
    }
    if (input.units !== undefined) {
      rulesInput.units = input.units.map((u) => ({
        orgUnitId: u.orgUnitId,
        unitTarget: u.unitTarget,
      }));
    }
    const resolution = this.rules.resolve(
      {
        stored: stored ? this.rulesStateOf(stored) : null,
        values,
      },
      rulesInput,
    );
    errors.push(...resolution.errors);

    const state = resolution.state;
    const targetValue = this.toNumber(state.targetValue);
    if (targetValue !== null && Math.abs(targetValue) >= KPI_TARGET_LIMIT) {
      fail('target', 'out_of_range', 'target does not fit the storage range');
    }
    if (errors.length > 0) throw invalidFields(errors);

    const next: KpiFields = {
      indicatorElementId: input.indicatorElementId ?? base.indicatorElementId,
      objectiveId:
        input.objectiveId !== undefined ? input.objectiveId : base.objectiveId,
      statement: input.statement ?? base.statement,
      calculationMethod: this.pickText(
        input.calculationMethod,
        base.calculationMethod,
      ),
      unitValueId: state.unitValueId,
      directionValueId: state.directionValueId,
      frequencyValueId: state.frequencyValueId,
      levelValueId: state.levelValueId,
      baseline: this.pickText(input.baseline, base.baseline),
      targetValue,
      targetMode: state.targetMode as KpiTargetMode,
      presentToSmt: state.presentToSmt,
      jointReporting: input.jointReporting ?? base.jointReporting,
      dataSource: this.pickText(input.dataSource, base.dataSource),
      evidence: this.pickText(input.evidence, base.evidence),
      comments: this.pickText(input.comments, base.comments),
      owners: input.owners ?? base.owners,
      custodians: input.custodians ?? base.custodians,
      units: state.units.map(
        (u): KpiUnitField => ({
          orgUnitId: u.orgUnitId,
          unitTarget: this.toNumber(u.unitTarget),
        }),
      ),
    };
    return { next, coercions: resolution.coercions };
  }

  private pickText(
    sent: string | null | undefined,
    kept: string | null,
  ): string | null {
    return sent !== undefined ? sent : kept;
  }

  private toNumber(value: number | string | null): number | null {
    if (value === null || value === undefined || value === '') return null;
    return Number(value);
  }

  private rulesStateOf(fields: KpiFields): KpiRulesState {
    return {
      unitValueId: fields.unitValueId,
      directionValueId: fields.directionValueId,
      frequencyValueId: fields.frequencyValueId,
      levelValueId: fields.levelValueId,
      targetValue: fields.targetValue,
      targetMode: fields.targetMode,
      presentToSmt: fields.presentToSmt,
      units: fields.units.map((u) => ({
        orgUnitId: u.orgUnitId,
        unitTarget: u.unitTarget,
      })),
    };
  }

  /** The request, normalised: blank text is null, an unsent field is absent. */
  private inputFromDto(dto: KpiFieldsDto): Partial<KpiFields> {
    const input: Partial<KpiFields> = {};
    const copy = <K extends keyof KpiFields>(
      key: K,
      value: KpiFields[K] | undefined,
    ) => {
      if (value !== undefined) input[key] = value;
    };
    copy('objectiveId', dto.objectiveId);
    copy('unitValueId', dto.unitValueId);
    copy('directionValueId', dto.directionValueId);
    copy('frequencyValueId', dto.frequencyValueId);
    copy('levelValueId', dto.levelValueId);
    copy('baseline', text(dto.baseline));
    copy('targetValue', dto.targetValue);
    copy('targetMode', dto.targetMode);
    copy('presentToSmt', dto.presentToSmt);
    copy('jointReporting', dto.jointReporting);
    copy('dataSource', text(dto.dataSource));
    copy('evidence', text(dto.evidence));
    copy('calculationMethod', text(dto.calculationMethod));
    copy('comments', text(dto.comments));
    copy('owners', dto.owners);
    copy('custodians', dto.custodians);
    if (dto.units !== undefined) {
      input.units = dto.units.map((u) => ({
        orgUnitId: u.orgUnitId,
        unitTarget: u.unitTarget ?? null,
      }));
    }
    return input;
  }

  // ------------------------------------------------------------ reference checks

  private async isIndicatorOfPortfolio(
    manager: EntityManager,
    elementId: number,
    portfolioId: number,
  ): Promise<boolean> {
    const rows = (await manager.query(
      `SELECT e.portfolio_id AS portfolio_id, l.is_indicator_level AS is_indicator
         FROM framework_elements e
         JOIN framework_levels l ON l.id = e.level_id
        WHERE e.id = ?`,
      [elementId],
    )) as Array<{
      portfolio_id: number | string;
      is_indicator: number | boolean;
    }>;
    return (
      rows.length === 1 &&
      num(rows[0].portfolio_id) === portfolioId &&
      Number(rows[0].is_indicator) === 1
    );
  }

  private async isObjectiveOfPortfolioYear(
    manager: EntityManager,
    objectiveId: number,
    portfolioId: number,
    year: number,
  ): Promise<boolean> {
    const rows = (await manager.query(
      'SELECT portfolio_id, year FROM institutional_objectives WHERE id = ?',
      [objectiveId],
    )) as Array<{ portfolio_id: number | string; year: number | string }>;
    return (
      rows.length === 1 &&
      num(rows[0].portfolio_id) === portfolioId &&
      num(rows[0].year) === year
    );
  }

  /** Duplicate per role is `400`; only NEW carnets must exist and be active (R-KPI-011). */
  private async checkPeople(
    manager: EntityManager,
    field: 'owners' | 'custodians',
    sent: string[] | undefined,
    kept: string[] | undefined,
    errors: KpiFieldError[],
  ): Promise<void> {
    if (sent === undefined) return;
    if (new Set(sent).size !== sent.length) {
      errors.push({
        field,
        rule: 'duplicate',
        message: `${field} lists a person more than once`,
      });
    }
    const known = new Set(kept ?? []);
    const added = [...new Set(sent)].filter((carnet) => !known.has(carnet));
    if (added.length === 0) return;
    const rows = (await manager.query(
      `SELECT carnet FROM alliance_user_staff
        WHERE is_active = 1 AND carnet IN (${added.map(() => '?').join(', ')})`,
      added,
    )) as Array<{ carnet: string }>;
    const active = new Set(rows.map((r) => r.carnet));
    for (const carnet of added) {
      if (!active.has(carnet)) {
        errors.push({
          field,
          rule: 'unknown_or_inactive_person',
          message: `${field}: ${carnet} is not an active staff member`,
        });
      }
    }
  }

  /** Duplicate is `400`; only NEW units must be in the KPI year's structure (R-KPI-012). */
  private async checkUnits(
    sent: KpiUnitField[] | undefined,
    kept: KpiUnitField[] | undefined,
    year: number,
    errors: KpiFieldError[],
  ): Promise<void> {
    if (sent === undefined) return;
    const ids = sent.map((u) => u.orgUnitId);
    if (new Set(ids).size !== ids.length) {
      errors.push({
        field: 'units',
        rule: 'duplicate',
        message: 'units lists a unit more than once',
      });
    }
    const known = new Set((kept ?? []).map((u) => u.orgUnitId));
    const added = [...new Set(ids)].filter((id) => !known.has(id));
    if (added.length === 0) return;
    const resolved = await this.orgStructure.resolve(added, year);
    for (const row of resolved) {
      if ('missing' in row || row.version === null) {
        errors.push({
          field: 'units',
          rule: 'not_in_year_structure',
          message: `units: ${row.id} is not in the ${year} structure`,
        });
      }
    }
  }

  // --------------------------------------------------------------- the 409s

  /** Design 5.1 / invariant 5: at most 2 SMT KPI years per indicator, portfolio and year. */
  private async assertSmtCap(
    manager: EntityManager,
    ctx: {
      portfolioId: number;
      year: number;
      indicatorId: number;
      excludeYearId: number;
      applies: boolean;
    },
  ): Promise<void> {
    if (!ctx.applies) return;
    const [{ n }] = (await manager.query(
      `SELECT COUNT(*) AS n
         FROM institutional_kpi_years
        WHERE portfolio_id = ? AND year = ? AND indicator_element_id = ?
          AND present_to_smt = 1 AND id <> ?`,
      [ctx.portfolioId, ctx.year, ctx.indicatorId, ctx.excludeYearId],
    )) as Array<{ n: number | string }>;
    if (num(n) >= SMT_CAP) {
      throw conflict('This indicator already has 2 KPIs for the SMT', {
        field: 'presentToSmt',
      });
    }
  }

  private async versionConflict(manager: EntityManager, row: RawYearRow) {
    const userId = row.updated_by ?? row.created_by;
    let name = 'another user';
    if (userId !== null) {
      const users = (await manager.query(
        'SELECT first_name, last_name FROM sec_users WHERE sec_user_id = ?',
        [userId],
      )) as Array<{ first_name: string | null; last_name: string | null }>;
      const full =
        `${users[0]?.first_name ?? ''} ${users[0]?.last_name ?? ''}`.trim();
      if (full !== '') name = full;
    }
    const at = row.updated_at ?? row.created_at;
    return conflict(
      `This KPI was changed by ${name} at ${formatClock(at)}. Reload to see their changes.`,
      {
        field: 'rowVersion',
        changedBy: name,
        changedAt: at ? new Date(at).toISOString() : null,
        rowVersion: num(row.row_version),
      },
    );
  }

  // ------------------------------------------------------------------ storage

  private async lockPortfolio(
    manager: EntityManager,
    portfolioId: number,
  ): Promise<PortfolioRange> {
    const rows = (await manager.query(
      `SELECT id, start_year, end_year FROM portfolios WHERE id = ? FOR UPDATE`,
      [portfolioId],
    )) as Array<{
      id: number | string;
      start_year: number | string;
      end_year: number | string;
    }>;
    if (!rows[0]) throw notFound('Portfolio not found', 'portfolioId');
    return {
      id: num(rows[0].id),
      start_year: num(rows[0].start_year),
      end_year: num(rows[0].end_year),
    };
  }

  private assertYearInRange(
    year: number,
    range: PortfolioRange,
    field = 'year',
  ): void {
    if (year < range.start_year || year > range.end_year) {
      throw invalidFields([
        {
          field,
          rule: 'out_of_range',
          message: `${field} must be between ${range.start_year} and ${range.end_year}`,
        },
      ]);
    }
  }

  // @akili-spec changes/kpi-reporting-year
  /**
   * R-KRY-004: a year before the reporting year is read-only. RY is resolved
   * inside each write (no cache); unset -> no lock; a resolver failure
   * propagates (500) so no write passes without a known year (D-KRY-8).
   * No role branch: System Admin is locked too.
   */
  private async assertYearWritable(year: number): Promise<void> {
    const ry = await this.reportingYear.resolve();
    if (ry !== null && yearPhase(year, ry) === 'past') {
      throw yearReadOnly(year, ry);
    }
  }

  private async codeOf(manager: EntityManager, kpiId: number): Promise<string> {
    const rows = (await manager.query(
      'SELECT code FROM institutional_kpis WHERE id = ?',
      [kpiId],
    )) as Array<{ code: string }>;
    return rows[0]?.code ?? '';
  }

  private async loadStored(
    manager: EntityManager,
    row: RawYearRow,
  ): Promise<KpiFields> {
    const id = num(row.id);
    const people = (await manager.query(
      `SELECT role, staff_carnet FROM institutional_kpi_year_people
        WHERE kpi_year_id = ? ORDER BY role, position`,
      [id],
    )) as Array<{ role: KpiPersonRole; staff_carnet: string }>;
    const units = (await manager.query(
      `SELECT org_unit_id, unit_target FROM institutional_kpi_year_units
        WHERE kpi_year_id = ? ORDER BY position`,
      [id],
    )) as Array<{ org_unit_id: number | string; unit_target: string | null }>;
    return this.fieldsOf(row, people, units);
  }

  /** The normalised fields of a stored KPI year from its raw row and child rows. */
  private fieldsOf(
    row: RawYearRow,
    people: Array<{ role: KpiPersonRole; staff_carnet: string }>,
    units: Array<{ org_unit_id: number | string; unit_target: string | null }>,
  ): KpiFields {
    return {
      indicatorElementId: num(row.indicator_element_id),
      objectiveId: numOrNull(row.objective_id),
      statement: row.statement,
      calculationMethod: row.calculation_method,
      unitValueId: numOrNull(row.unit_value_id),
      directionValueId: numOrNull(row.direction_value_id),
      frequencyValueId: numOrNull(row.frequency_value_id),
      levelValueId: numOrNull(row.level_value_id),
      baseline: row.baseline,
      targetValue: numOrNull(row.target_value),
      targetMode: row.target_mode,
      presentToSmt: boolOrNull(row.present_to_smt),
      jointReporting: boolOrNull(row.joint_reporting) === true,
      dataSource: row.data_source,
      evidence: row.evidence,
      comments: row.comments,
      owners: people
        .filter((p) => p.role === KpiPersonRole.OWNER)
        .map((p) => p.staff_carnet),
      custodians: people
        .filter((p) => p.role === KpiPersonRole.CUSTODIAN)
        .map((p) => p.staff_carnet),
      units: units.map((u) => ({
        orgUnitId: num(u.org_unit_id),
        unitTarget: numOrNull(u.unit_target),
      })),
    };
  }

  /** Diffed against "nothing": every set field is a `{old: null, new}` entry. */
  private changesFromNothing(next: KpiFields): KpiChangeMap {
    return diffFields(
      {
        ...EMPTY_KPI_FIELDS,
        indicatorElementId: null,
        statement: null,
      } as unknown as KpiFields,
      next,
    ).changes;
  }

  /** Entity-property columns for the named scalar fields. */
  private columnsOf(
    fields: KpiFields,
    keys: Array<keyof typeof SCALAR_COLUMNS>,
  ): Record<string, unknown> {
    const columns: Record<string, unknown> = {};
    for (const key of keys) {
      const value = fields[key];
      columns[SCALAR_COLUMNS[key]] =
        key === 'targetValue' ? decimal(fields.targetValue) : value;
    }
    return columns;
  }

  private async persistUpdate(
    manager: EntityManager,
    ctx: {
      kpiYearId: number;
      rowVersion: number;
      next: KpiFields;
      diff: KpiFieldDiff;
      userId: number;
    },
  ): Promise<void> {
    const { next, diff, kpiYearId } = ctx;
    const columns = this.columnsOf(next, diff.scalars);
    const result = await manager
      .createQueryBuilder()
      .update(InstitutionalKpiYear)
      .set({
        ...columns,
        row_version: () => 'row_version + 1',
        updated_by: ctx.userId,
      })
      .where('id = :id AND row_version = :version', {
        id: kpiYearId,
        version: ctx.rowVersion,
      })
      .execute();
    if (!result.affected) {
      // Unreachable under the portfolio and row locks; kept as the D-KPI-6 backstop.
      throw conflict(
        'This KPI was changed by another user. Reload to see their changes.',
        { field: 'rowVersion' },
      );
    }
    if (diff.owners) {
      await this.replacePeople(
        manager,
        kpiYearId,
        KpiPersonRole.OWNER,
        next.owners,
      );
    }
    if (diff.custodians) {
      await this.replacePeople(
        manager,
        kpiYearId,
        KpiPersonRole.CUSTODIAN,
        next.custodians,
      );
    }
    if (diff.units) await this.replaceUnits(manager, kpiYearId, next.units);
  }

  /** Replace = physical delete + re-insert, after the audit diff was computed (JD-11). */
  private async replacePeople(
    manager: EntityManager,
    kpiYearId: number,
    role: KpiPersonRole,
    carnets: string[],
  ): Promise<void> {
    await manager.delete(InstitutionalKpiYearPerson, {
      kpi_year_id: kpiYearId,
      role,
    });
    if (carnets.length === 0) return;
    await manager.insert(
      InstitutionalKpiYearPerson,
      carnets.map((carnet, index) => ({
        kpi_year_id: kpiYearId,
        role,
        staff_carnet: carnet,
        position: index + 1,
        created_by: this.currentUser.user_id,
        is_active: true,
      })),
    );
  }

  private async replaceUnits(
    manager: EntityManager,
    kpiYearId: number,
    units: KpiUnitField[],
  ): Promise<void> {
    await manager.delete(InstitutionalKpiYearUnit, { kpi_year_id: kpiYearId });
    if (units.length === 0) return;
    await manager.insert(
      InstitutionalKpiYearUnit,
      units.map((unit, index) => ({
        kpi_year_id: kpiYearId,
        org_unit_id: unit.orgUnitId,
        unit_target: decimal(unit.unitTarget),
        position: index + 1,
        created_by: this.currentUser.user_id,
        is_active: true,
      })),
    );
  }

  private async writeLog(
    manager: EntityManager,
    entry: {
      kpiId: number | null;
      portfolioId: number;
      year: number;
      action: KpiChangeAction;
      changes: KpiChangeMap;
    },
  ): Promise<void> {
    await manager.insert(InstitutionalKpiChangeLog, {
      kpi_id: entry.kpiId,
      portfolio_id: entry.portfolioId,
      year: entry.year,
      action: entry.action,
      changes: entry.changes,
      created_by: this.currentUser.user_id,
      is_active: true,
    });
  }
}
