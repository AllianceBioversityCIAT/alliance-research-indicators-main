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
import { diffFields, EMPTY_KPI_FIELDS, KpiFieldDiff } from './kpi-diff.util';
import { conflict, invalidFields, KpiFieldError, notFound } from './kpi-errors';
import { formatKpiCode } from './kpi-code.util';
import {
  KpiChangeMap,
  KpiFields,
  KpiUnitField,
  KpiWriteResult,
} from './kpi-fields.types';
import { KpiReportCountRegistry } from './kpi-report-count.registry';
import {
  KpiCoercion,
  KpiRulesInput,
  KpiRulesService,
  KpiRulesState,
  KpiValueRef,
} from './kpi-rules.service';
import { InstitutionalKpi } from './entities/institutional-kpi.entity';
import { InstitutionalKpiChangeLog } from './entities/institutional-kpi-change-log.entity';
import { InstitutionalKpiYear } from './entities/institutional-kpi-year.entity';
import { InstitutionalKpiYearPerson } from './entities/institutional-kpi-year-person.entity';
import { InstitutionalKpiYearUnit } from './entities/institutional-kpi-year-unit.entity';
import { KpiPersonRole, KpiTargetMode } from './institutional-kpis.types';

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
  target_mode: KpiTargetMode;
  present_to_smt: number | boolean | null;
  joint_reporting: number | boolean;
  data_source: string | null;
  evidence: string | null;
  comments: string | null;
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

/**
 * Create (K4) and update (K5) of a KPI year (design 5.1). Every write is one
 * transaction that first locks the `portfolios` row (D-KPI-17), so the number
 * allocation, the SMT cap and the version check are serialised per portfolio.
 * Request-scoped through `CurrentUserUtil` (audit from the caller).
 */
@Injectable()
export class KpiWriteService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly currentUser: CurrentUserUtil,
    private readonly rules: KpiRulesService,
    private readonly controlLists: ControlListMetadataService,
    private readonly orgStructure: OrgStructureReadService,
    private readonly reportCounts: KpiReportCountRegistry,
  ) {}

  /** K4. */
  async create(dto: CreateKpiDto): Promise<KpiWriteResult> {
    return this.dataSource.transaction(async (manager) => {
      const range = await this.lockPortfolio(manager, dto.portfolioId);
      this.assertYearInRange(dto.year, range);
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

      // Diffed against "nothing": every set field is a `{old: null, new}` entry.
      const { changes } = diffFields(
        {
          ...EMPTY_KPI_FIELDS,
          indicatorElementId: null,
          statement: null,
        } as unknown as KpiFields,
        next,
      );
      await this.writeLog(manager, {
        kpiId,
        portfolioId: range.id,
        year: dto.year,
        action: 'create',
        changes: { code: { old: null, new: code }, ...changes },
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

      if (Object.keys(diff.changes).length === 0) {
        return {
          kpiYearId,
          kpiId,
          code,
          rowVersion: num(row.row_version),
          changed: false,
        };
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

  private assertYearInRange(year: number, range: PortfolioRange): void {
    if (year < range.start_year || year > range.end_year) {
      throw invalidFields([
        {
          field: 'year',
          rule: 'out_of_range',
          message: `year must be between ${range.start_year} and ${range.end_year}`,
        },
      ]);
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
      kpiId: number;
      portfolioId: number;
      year: number;
      action: 'create' | 'update' | 'move';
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
