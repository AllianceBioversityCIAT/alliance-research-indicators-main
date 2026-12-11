// @akili-spec institutional-performance/kpi-reporting
import { Injectable } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import { ControlListMetadataService } from '../control-lists/control-list-metadata.service';
import { KpiYearStatus } from '../institutional-kpis/institutional-kpis.types';
import { invalidFields, KpiFieldError } from '../institutional-kpis/kpi-errors';
import { KpiReportingYearResolver } from '../institutional-kpis/kpi-reporting-year.resolver';
import { OrgStructureReadService } from '../organizational-structure/org-structure-read.service';
import { RequestUser } from '../../shared/global-dto/request-with-user.dto';
import { SaveReportDto } from './dto/save-report.dto';
import { ReopenReportDto } from './dto/reopen-report.dto';
import { KpiReport } from './entities/kpi-report.entity';
import { KpiReportHistory } from './entities/kpi-report-history.entity';
import {
  badRequest,
  conflict,
  forbidden,
  notFound,
} from './kpi-reporting.errors';
import {
  KpiReportAction,
  KpiReportCapacity,
  KpiReportStatus,
  KpiReportView,
} from './kpi-reporting.types';
import {
  ReportRuleCode,
  ReportRules,
  ReportSnapshot,
  SubmitMissingKey,
} from './report-rules';
import { ReportingAccessService } from './reporting-access.service';
import { ReportingSwitchResolver } from './reporting-switch.resolver';

type WriteKind = 'SAVE' | 'SUBMIT' | 'REOPEN';

interface YearRow {
  id: number | string;
  kpi_id: number | string;
  year: number | string;
  status: KpiYearStatus;
  unit_value_id: number | string | null;
}

interface ReportRow {
  id: number | string;
  kpi_year_id: number | string;
  org_unit_id: number | string;
  status: KpiReportStatus;
  value: string | null;
  description: string | null;
  row_version: number | string;
  last_saved_by: number | string;
  last_saved_at: Date;
  last_saved_capacity: KpiReportCapacity;
  submitted_by: number | string | null;
  submitted_at: Date | null;
}

interface PersonRow {
  first_name: string | null;
  last_name: string | null;
  email: string | null;
  carnet: string | null;
}

type ReportChanges = Record<string, { old: unknown; new: unknown }>;

const REPORTING_CLOSED = 'Reporting is closed.';
const REPORT_SUBMITTED = 'This report is submitted. Reopen it to make changes.';
const REOPEN_NOT_SUBMITTED = 'Only a submitted report can be reopened.';

const MISSING_TEXT: Record<SubmitMissingKey, string> = {
  value: 'a numeric value',
  description: 'an overall description',
  evidence: 'at least one file or link',
};

/** Decimal columns take a fixed 4-decimal string (never a float's own text). */
const decimal = (value: number | null): string | null =>
  value === null ? null : value.toFixed(4);

const normalize = (value: number | null): number | null =>
  value === null ? null : Number(value.toFixed(4));

/** Blank text is "no text" (child 4 convention). */
const cleanText = (value: string): string | null =>
  value.trim() === '' ? null : value.trim();

const formatClock = (at: Date | null): string => {
  if (!at) return '';
  const date = new Date(at);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
};

const ruleMessage = (
  rule: ReportRuleCode,
  meta: ReportSnapshot['unitMetadata'],
): string => {
  switch (rule) {
    case 'not_a_number':
      return 'value must be a number';
    case 'below_min':
      return `value must be at least ${String(meta.min)}`;
    case 'above_max':
      return `value must be at most ${String(meta.max)}`;
    case 'too_many_decimals':
      return meta.value_type === 'integer'
        ? 'value must be a whole number'
        : `value allows at most ${String(meta.decimals ?? 4)} decimals`;
    case 'not_yes_no':
      return 'value must be Yes (1) or No (0)';
  }
};

/**
 * Write pipeline of a unit's KPI report: save draft (R3), submit (R4) and
 * reopen (R5), with the ODS admin edit as the same calls made by an editor
 * (kpi-reporting design 5.1, 5.2, 5.4, D-RPT-3, D-RPT-4). Each call is ONE
 * transaction that first locks the KPI-year row (step 0), so report writes
 * and KPI-setup writes of the same KPI-year are serialised, two concurrent
 * first saves cannot both insert (the second finds the row and gets the
 * version `409`), and the lock is taken BEFORE the report is read (JD-W2: a
 * report read taken first would hold a gap lock on the missing row and
 * deadlock with the other writer's insert). The report itself is read plain,
 * without `FOR UPDATE` (D-RPT-13).
 *
 * SINGLETON on `DataSource` (as `ReportingAccessService`): the caller is the
 * `RequestUser` parameter, the same effective identity `request.user` holds
 * (the target while an admin simulates a profile), so audit columns, the
 * history snapshot and the access check all read ONE identity. Nothing is
 * cached (D-RPT-6, K-016): the switch, the reporting year and the access
 * rights are read again on every call.
 *
 * Scope: increment I1 (value and description). Shared contributions, evidence
 * and the STAR source arrive with I2 to I4 and extend the snapshot, the field
 * rules and the diff.
 */
@Injectable()
export class ReportWriteService {
  // Pure, no DI (design 5.1 steps 4 and 5).
  private readonly rules = new ReportRules();

  constructor(
    private readonly dataSource: DataSource,
    private readonly access: ReportingAccessService,
    private readonly switchResolver: ReportingSwitchResolver,
    private readonly reportingYear: KpiReportingYearResolver,
    private readonly controlLists: ControlListMetadataService,
    private readonly orgStructure: OrgStructureReadService,
  ) {}

  /** R3: save draft, or save changes when an ODS editor writes a submitted report. */
  save(
    user: RequestUser,
    kpiYearId: number,
    orgUnitId: number,
    dto: SaveReportDto,
  ): Promise<KpiReportView> {
    return this.write('SAVE', user, kpiYearId, orgUnitId, dto);
  }

  /** R4. */
  submit(
    user: RequestUser,
    kpiYearId: number,
    orgUnitId: number,
    dto: SaveReportDto,
  ): Promise<KpiReportView> {
    return this.write('SUBMIT', user, kpiYearId, orgUnitId, dto);
  }

  /** R5. */
  reopen(
    user: RequestUser,
    kpiYearId: number,
    orgUnitId: number,
    dto: ReopenReportDto,
  ): Promise<KpiReportView> {
    return this.write('REOPEN', user, kpiYearId, orgUnitId, dto);
  }

  private write(
    kind: WriteKind,
    user: RequestUser,
    kpiYearId: number,
    orgUnitId: number,
    dto: SaveReportDto | ReopenReportDto,
  ): Promise<KpiReportView> {
    return this.dataSource.transaction(async (manager) => {
      // Step 0. The FIRST statement of the transaction: nothing may read the
      // report, or open a consistent snapshot, before this lock is held.
      const kpiYear = await this.lockKpiYear(manager, kpiYearId);
      const year = Number(kpiYear.year);

      // Step 2: the snapshot.
      const code = await this.codeOf(manager, Number(kpiYear.kpi_id));
      const contributing = await this.contributingUnits(manager, kpiYearId);
      const stored = await this.loadReport(manager, kpiYearId, orgUnitId);
      const reportingYear = await this.reportingYear.resolve();

      // Step 3: the gates, in the design's order.
      if (kpiYear.status !== KpiYearStatus.PUBLISHED) {
        throw conflict(`${code} is not published for ${year}.`);
      }
      if (reportingYear !== year) {
        throw conflict(`${year} is closed for reporting.`);
      }
      if (!contributing.includes(Number(orgUnitId))) {
        throw forbidden(
          `${await this.unitLabel(orgUnitId, year)} does not contribute to this KPI.`,
        );
      }
      const capacity = await this.access.capacityFor(user, orgUnitId, year);
      if (!capacity.allowed) {
        throw forbidden(
          `You are not allowed to write ${await this.unitLabel(orgUnitId, year)}'s report.`,
        );
      }
      const editor = this.access.isEditor(user);
      // ODS editors write while reporting is closed (R-RPT-002); units do not.
      if (!editor && !(await this.switchResolver.isOpen())) {
        throw conflict(REPORTING_CLOSED);
      }
      const expected = (dto as SaveReportDto).rowVersion;
      if (
        stored ? Number(stored.row_version) !== expected : expected !== null
      ) {
        throw await this.versionConflict(manager, stored);
      }
      if (
        !editor &&
        kind !== 'REOPEN' &&
        stored?.status === KpiReportStatus.SUBMITTED
      ) {
        throw conflict(REPORT_SUBMITTED);
      }
      if (kind === 'REOPEN' && stored?.status !== KpiReportStatus.SUBMITTED) {
        throw conflict(REOPEN_NOT_SUBMITTED);
      }

      // Steps 4 to 6: the next state of the report.
      const storedValue =
        stored?.value === null || stored?.value === undefined
          ? null
          : Number(stored.value);
      let nextValue = storedValue;
      let nextDescription = stored?.description ?? null;
      if (kind !== 'REOPEN') {
        const input = dto as SaveReportDto;
        if (input.value !== undefined) nextValue = input.value;
        if (input.description !== undefined) {
          nextDescription =
            input.description === null ? null : cleanText(input.description);
        }
        const snapshot: ReportSnapshot = {
          unitMetadata: await this.unitMetadata(kpiYear.unit_value_id),
          isStar: false,
        };
        this.assertFieldRules(snapshot, nextValue);
        if (kind === 'SUBMIT' || stored?.status === KpiReportStatus.SUBMITTED) {
          // R4, or an ODS editor's edit of a Submitted report, which must stay
          // complete (R-RPT-008 AC.4, D-RPT-14). Before I3 evidence is never
          // required (R-RPT-007).
          const missing = this.rules.missingForSubmit(
            snapshot,
            {
              value: nextValue,
              description: nextDescription,
              evidenceCount: 0,
            },
            { evidenceRequired: false },
          );
          if (missing.length > 0) {
            const items = missing.map((key) => MISSING_TEXT[key]).join(', ');
            throw badRequest(
              kind === 'SUBMIT'
                ? `To submit, add ${items}.`
                : `A submitted report must keep ${items}.`,
              { missing },
            );
          }
        }
      }

      const wasSubmitted = stored?.status === KpiReportStatus.SUBMITTED;
      let nextStatus: KpiReportStatus;
      let action: KpiReportAction;
      if (kind === 'REOPEN') {
        nextStatus = KpiReportStatus.DRAFT;
        action = KpiReportAction.REOPEN;
      } else if (wasSubmitted) {
        // Only an ODS editor reaches here (the gate above): the report stays Submitted.
        nextStatus = KpiReportStatus.SUBMITTED;
        action = KpiReportAction.ADMIN_EDIT;
      } else if (kind === 'SUBMIT') {
        nextStatus = KpiReportStatus.SUBMITTED;
        action = KpiReportAction.SUBMIT;
      } else {
        nextStatus = KpiReportStatus.DRAFT;
        action = KpiReportAction.SAVE_DRAFT;
      }

      // Step 7: the diff. Nothing changed and the status stays: no write, no history.
      const changes: ReportChanges = {};
      if (normalize(storedValue) !== normalize(nextValue)) {
        changes.value = { old: storedValue, new: normalize(nextValue) };
      }
      if ((stored?.description ?? null) !== nextDescription) {
        changes.description = {
          old: stored?.description ?? null,
          new: nextDescription,
        };
      }
      if ((stored?.status ?? null) !== nextStatus) {
        changes.status = { old: stored?.status ?? null, new: nextStatus };
      }
      if (stored && Object.keys(changes).length === 0) {
        return this.view(stored);
      }

      const userId = user.sec_user_id;
      const savedAs = editor ? KpiReportCapacity.ADMIN : KpiReportCapacity.UNIT;
      const submitting = action === KpiReportAction.SUBMIT;
      if (!stored) {
        await manager.insert(KpiReport, {
          kpi_year_id: kpiYearId,
          org_unit_id: orgUnitId,
          status: nextStatus,
          value: decimal(normalize(nextValue)),
          description: nextDescription,
          row_version: 1,
          last_saved_by: userId,
          last_saved_at: () => 'NOW()',
          last_saved_capacity: savedAs,
          submitted_by: submitting ? userId : null,
          submitted_at: submitting ? () => 'NOW()' : null,
          created_by: userId,
          is_active: true,
        });
      } else {
        const result = await manager.update(
          KpiReport,
          { id: Number(stored.id), row_version: Number(stored.row_version) },
          {
            status: nextStatus,
            value: decimal(normalize(nextValue)),
            description: nextDescription,
            row_version: () => 'row_version + 1',
            last_saved_by: userId,
            last_saved_at: () => 'NOW()',
            last_saved_capacity: savedAs,
            ...(submitting
              ? { submitted_by: userId, submitted_at: () => 'NOW()' }
              : {}),
            ...(action === KpiReportAction.REOPEN
              ? { submitted_by: null, submitted_at: null }
              : {}),
            updated_by: userId,
          },
        );
        if (!result.affected) {
          // Unreachable under the KPI-year lock; kept as the version backstop.
          throw conflict(
            'This report was changed by another user. Reload to see it.',
            { field: 'rowVersion' },
          );
        }
      }

      const saved = await this.loadReport(manager, kpiYearId, orgUnitId);
      const actor = await this.person(manager, userId);
      await manager.insert(KpiReportHistory, {
        report_id: Number(saved.id),
        action,
        sec_user_id: userId,
        user_name: this.fullName(actor) ?? actor?.email ?? `User ${userId}`,
        carnet: actor?.carnet ?? null,
        capacity: capacity.capacity,
        changes,
        created_by: userId,
        is_active: true,
      });
      return this.view(saved);
    });
  }

  // ------------------------------------------------------------------ reads

  private async lockKpiYear(
    manager: EntityManager,
    kpiYearId: number,
  ): Promise<YearRow> {
    const rows = (await manager.query(
      `SELECT id, kpi_id, year, status, unit_value_id
         FROM institutional_kpi_years WHERE id = ? FOR UPDATE`,
      [kpiYearId],
    )) as YearRow[];
    if (!rows[0]) throw notFound(`KPI year ${kpiYearId} not found`);
    return rows[0];
  }

  private async codeOf(manager: EntityManager, kpiId: number): Promise<string> {
    const rows = (await manager.query(
      'SELECT code FROM institutional_kpis WHERE id = ?',
      [kpiId],
    )) as Array<{ code: string }>;
    return rows[0]?.code ?? '';
  }

  private async contributingUnits(
    manager: EntityManager,
    kpiYearId: number,
  ): Promise<number[]> {
    const rows = (await manager.query(
      'SELECT org_unit_id FROM institutional_kpi_year_units WHERE kpi_year_id = ?',
      [kpiYearId],
    )) as Array<{ org_unit_id: number | string }>;
    return rows.map((row) => Number(row.org_unit_id));
  }

  /**
   * A PLAIN read, never `FOR UPDATE` (D-RPT-13): under REPEATABLE READ a
   * locking read of a missing key takes a gap lock on `uq_kpi_report_year_unit`,
   * and two first saves on two KPI-years in the same gap then deadlock (1213)
   * on their INSERTs. The KPI-year lock of step 0 already serialises every
   * writer of this KPI-year, and its read view opens after that lock is held.
   * Also used to re-read the row after the write, for its id and clock values.
   */
  private async loadReport(
    manager: EntityManager,
    kpiYearId: number,
    orgUnitId: number,
  ): Promise<ReportRow | null> {
    const rows = (await manager.query(
      `SELECT * FROM institutional_kpi_reports
        WHERE kpi_year_id = ? AND org_unit_id = ?`,
      [kpiYearId, orgUnitId],
    )) as ReportRow[];
    return rows[0] ?? null;
  }

  private async unitMetadata(
    unitValueId: number | string | null,
  ): Promise<ReportSnapshot['unitMetadata']> {
    if (unitValueId === null) return {};
    const id = Number(unitValueId);
    const loaded = await this.controlLists.forValueIds([id]);
    return loaded.get(id)?.metadata ?? {};
  }

  private async person(
    manager: EntityManager,
    userId: number | string,
  ): Promise<PersonRow | null> {
    const rows = (await manager.query(
      'SELECT first_name, last_name, email, carnet FROM sec_users WHERE sec_user_id = ?',
      [userId],
    )) as PersonRow[];
    return rows[0] ?? null;
  }

  private fullName(person: PersonRow | null): string | null {
    const full =
      `${person?.first_name ?? ''} ${person?.last_name ?? ''}`.trim();
    return full === '' ? null : full;
  }

  /** The unit's acronym (or name, or code) in the year, for the refusal texts. */
  private async unitLabel(orgUnitId: number, year: number): Promise<string> {
    const [row] = await this.orgStructure.resolve([orgUnitId], year);
    if (!row || 'missing' in row) return `Unit ${orgUnitId}`;
    return row.version?.acronym ?? row.version?.name ?? row.code;
  }

  // ------------------------------------------------------------- shaping

  private assertFieldRules(
    snapshot: ReportSnapshot,
    value: number | null,
  ): void {
    const failures = this.rules.validate(snapshot, { value });
    if (failures.length === 0) return;
    const errors: KpiFieldError[] = failures.map((failure) => ({
      field: failure.field,
      rule: failure.rule,
      message: ruleMessage(failure.rule, snapshot.unitMetadata),
    }));
    throw invalidFields(errors);
  }

  private async versionConflict(
    manager: EntityManager,
    stored: ReportRow | null,
  ) {
    const person = stored
      ? await this.person(manager, stored.last_saved_by)
      : null;
    const name = this.fullName(person) ?? 'another user';
    const at = stored?.last_saved_at ?? null;
    return conflict(
      `This report was changed by ${name} at ${formatClock(at)}. Reload to see it.`,
      {
        field: 'rowVersion',
        changedBy: name,
        changedAt: at ? new Date(at).toISOString() : null,
      },
    );
  }

  private view(row: ReportRow): KpiReportView {
    return {
      id: Number(row.id),
      kpiYearId: Number(row.kpi_year_id),
      orgUnitId: Number(row.org_unit_id),
      status: row.status,
      value: row.value === null ? null : Number(row.value),
      description: row.description ?? null,
      rowVersion: Number(row.row_version),
      lastSavedBy: Number(row.last_saved_by),
      lastSavedAt: row.last_saved_at,
      lastSavedCapacity: row.last_saved_capacity,
      submittedBy: row.submitted_by === null ? null : Number(row.submitted_by),
      submittedAt: row.submitted_at ?? null,
    };
  }
}
