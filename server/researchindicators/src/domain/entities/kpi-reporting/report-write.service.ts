// @akili-spec institutional-performance/kpi-reporting
import { Injectable } from '@nestjs/common';
import { DataSource, EntityManager, In } from 'typeorm';
import { ControlListMetadataService } from '../control-lists/control-list-metadata.service';
import { KpiYearStatus } from '../institutional-kpis/institutional-kpis.types';
import { invalidFields, KpiFieldError } from '../institutional-kpis/kpi-errors';
import { KpiReportingYearResolver } from '../institutional-kpis/kpi-reporting-year.resolver';
import { OrgStructureReadService } from '../organizational-structure/org-structure-read.service';
import { RequestUser } from '../../shared/global-dto/request-with-user.dto';
import { SaveReportDto } from './dto/save-report.dto';
import { ReopenReportDto } from './dto/reopen-report.dto';
import { KpiReport } from './entities/kpi-report.entity';
import {
  KpiReportEvidence,
  KpiEvidenceKind,
} from './entities/kpi-report-evidence.entity';
import { KpiReportHistory } from './entities/kpi-report-history.entity';
import { KpiSharedContribution } from './entities/kpi-shared-contribution.entity';
import { KpiSharedContributionUnit } from './entities/kpi-shared-contribution-unit.entity';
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
  ReciprocalWarning,
} from './kpi-reporting.types';
import {
  ReciprocalCandidate,
  EvidenceLinkInput,
  ReportRuleCode,
  ReportRuleError,
  ReportRules,
  ReportSnapshot,
  SharedContributionInput,
  SubmitMissingKey,
  sumOfEntries,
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
  joint_reporting: number | boolean;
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

/** A shared contribution as stored and as the history snapshots it (units sorted). */
interface EntrySnapshot {
  value: number;
  description: string;
  orgUnitIds: number[];
}

interface EntryRow {
  id: number | string;
  value: string;
  description: string;
  position: number | string;
  org_unit_id: number | string;
}

/** An evidence link as stored (`id`) or about to be added (`id` null); the history snapshots `{ url, label }` only. */
interface EvidenceItem {
  id: number | null;
  url: string;
  label: string | null;
}

interface EvidenceRow {
  id: number | string;
  url: string;
  label: string | null;
}

type ReportChanges = Record<string, { old: unknown; new: unknown }>;

const REPORTING_CLOSED = 'Reporting is closed.';
const REPORT_SUBMITTED = 'This report is submitted. Reopen it to make changes.';
const REOPEN_NOT_SUBMITTED = 'Only a submitted report can be reopened.';

const MISSING_TEXT: Record<SubmitMissingKey, string> = {
  value: 'a numeric value',
  description: 'an overall description',
  evidence: 'at least one link',
};

/** Decimal columns take a fixed 4-decimal string (never a float's own text). */
/** The evidence item as the history and the diff compare it (the id is not part of the snapshot). */
const evidenceSnapshot = (item: EvidenceItem) => ({
  url: item.url,
  label: item.label,
});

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
    case 'out_of_range':
      return 'the sum of the shared contributions is too large';
    case 'value_with_entries':
      return 'value is the sum of the shared contributions and cannot be typed';
    case 'entries_not_joint':
      return 'shared contributions are not allowed: joint reporting is not enabled for this KPI';
    case 'unit_required':
      return 'choose at least one unit';
    case 'own_unit':
      return "a report's own unit cannot be named in its shared contributions";
    case 'unit_not_in_structure':
      return 'a unit named is not in the organizational structure of the reporting year';
    case 'duplicate_unit':
      return 'a unit is named more than once';
    case 'entry_value_required':
      return 'value is required';
    case 'description_required':
      return 'description is required';
    case 'link_url_invalid':
      return 'the link must be a web address starting with http:// or https://';
    case 'link_url_too_long':
      return 'the link is too long: at most 2048 characters';
    case 'link_label_too_long':
      return 'the label is too long: at most 255 characters';
    case 'too_many_links':
      return 'a report holds at most 10 evidence links';
  }
};

/** The field path of a rule error: `sharedContributions[i].<part>` for an entry (the client puts the message there). */
const ENTRY_FIELD: Partial<Record<ReportRuleCode, string>> = {
  unit_required: 'orgUnitIds',
  own_unit: 'orgUnitIds',
  unit_not_in_structure: 'orgUnitIds',
  duplicate_unit: 'orgUnitIds',
  description_required: 'description',
};

const toFieldError = (
  failure: ReportRuleError,
  meta: ReportSnapshot['unitMetadata'],
): KpiFieldError & { index?: number } => {
  const message = ruleMessage(failure.rule, meta);
  if (failure.index === undefined) {
    return {
      field: failure.field,
      rule: failure.rule,
      message: failure.ofSum
        ? message.replace(/^value/, 'the sum of the shared contributions')
        : message,
    };
  }
  if (failure.field === 'links') {
    const linkPart = failure.rule === 'link_label_too_long' ? 'label' : 'url';
    return {
      field: `links[${failure.index}].${linkPart}`,
      rule: failure.rule,
      index: failure.index,
      message: `link ${failure.index + 1}: ${message}`,
    };
  }
  const part = ENTRY_FIELD[failure.rule] ?? 'value';
  return {
    field: `sharedContributions[${failure.index}].${part}`,
    rule: failure.rule,
    index: failure.index,
    message:
      part === 'value'
        ? `shared contribution ${failure.index + 1}: ${message}`
        : message,
  };
};

/** The entry as the history and the diff compare it: value at storage scale, units sorted, text trimmed. */
const snapshotOf = (entry: {
  value: number;
  description: string;
  orgUnitIds: number[];
}): EntrySnapshot => ({
  value: normalize(entry.value) as number,
  description: entry.description,
  orgUnitIds: [...entry.orgUnitIds].sort((a, b) => a - b),
});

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
 * Scope: increments I1 (value and description) and I2 (shared contributions:
 * the whole entry list is validated by `ReportRules`, replaces the stored set,
 * is summed into the value (step 6) and is snapshotted whole in the history).
 * I3 (evidence LINKS, scope change 2026-12-15): `links` is the whole list
 * (omitted = unchanged, `[]` = remove all; a stored row matching a sent item is
 * kept, the rest are deleted), the submit rule counts the list left AFTER the
 * replace (JD-N4), and the history snapshots the whole list. The
 * STAR source arrives with I4 and extends the snapshot, the field rules and
 * the diff.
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
      const storedEntries = stored
        ? await this.loadEntries(manager, Number(stored.id))
        : [];
      let nextValue = storedValue;
      let nextDescription = stored?.description ?? null;
      let nextEntries = storedEntries;
      const storedEvidence = stored
        ? await this.loadEvidence(manager, Number(stored.id))
        : [];
      let nextEvidence = storedEvidence;
      if (kind !== 'REOPEN') {
        const input = dto as SaveReportDto;
        if (input.description !== undefined) {
          nextDescription =
            input.description === null ? null : cleanText(input.description);
        }
        // Entries omitted = the stored ones stay; given = the new set (R-RPT-020).
        const sent: SharedContributionInput[] | undefined =
          input.sharedContributions?.map((entry) => ({
            value: entry.value,
            description: entry.description,
            orgUnitIds: entry.orgUnitIds,
          }));
        const rulesEntries: SharedContributionInput[] =
          sent ??
          storedEntries.map((entry) => ({
            value: entry.value,
            description: entry.description,
            orgUnitIds: entry.orgUnitIds,
          }));
        const snapshot: ReportSnapshot = {
          unitMetadata: await this.unitMetadata(kpiYear.unit_value_id),
          isStar: false,
          jointReporting: Boolean(Number(kpiYear.joint_reporting)),
          ownUnitId: Number(orgUnitId),
          // Units the entries name that the reporting year structure covers
          // (B-7); carried-over entries were checked when they were saved.
          structureUnitIds: await this.unitsInStructure(
            sent ?? [],
            storedEntries,
            sent === undefined,
            year,
          ),
        };
        if (rulesEntries.length > 0) {
          // The value is the sum of the entries (step 6); only a typed value
          // is checked against the "no typed value with entries" rule.
          this.assertFieldRules(snapshot, {
            value: input.value,
            sharedContributions: rulesEntries,
          });
          nextValue = sumOfEntries(rulesEntries);
          nextEntries = rulesEntries.map((entry) =>
            snapshotOf({
              value: entry.value as number,
              description: cleanText(entry.description ?? '') as string,
              orgUnitIds: entry.orgUnitIds,
            }),
          );
        } else {
          if (input.value !== undefined) nextValue = input.value;
          // The sum of removed entries was derived, not typed: it goes with them.
          else if (storedEntries.length > 0 && sent !== undefined) {
            nextValue = null;
          }
          this.assertFieldRules(snapshot, { value: nextValue });
          nextEntries = [];
        }
        // Evidence (I3): `links` is the WHOLE list. Omitted = the stored list
        // stays; given = it replaces the stored one (R-RPT-023). A stored row
        // whose url + label match a sent item is kept as it is; the submit rule
        // below reads THIS next list (JD-N4).
        if (input.links !== undefined) {
          const sentLinks: EvidenceLinkInput[] = input.links.map((link) => ({
            url: link.url,
            label: link.label ?? null,
          }));
          const evidenceFailures = this.rules.validateEvidence(
            sentLinks,
            sentLinks.length,
          );
          if (evidenceFailures.length > 0) {
            throw invalidFields(
              evidenceFailures.map((failure) =>
                toFieldError(failure, snapshot.unitMetadata),
              ),
            );
          }
          // Kept rows keep their stored order; new rows follow in the order
          // sent (design 5.1 R3). Storage reads back in id order, so this is
          // the list the database will hold and the history must show.
          const available = [...storedEvidence];
          const keptIds = new Set<number>();
          const fresh: EvidenceItem[] = [];
          for (const link of sentLinks) {
            const url = link.url.trim();
            const label = cleanText(link.label ?? '');
            const at = available.findIndex(
              (item) => item.url === url && item.label === label,
            );
            if (at >= 0) keptIds.add(Number(available.splice(at, 1)[0].id));
            else fresh.push({ id: null, url, label });
          }
          nextEvidence = [
            ...storedEvidence.filter((item) => keptIds.has(Number(item.id))),
            ...fresh,
          ];
        }
        if (kind === 'SUBMIT' || stored?.status === KpiReportStatus.SUBMITTED) {
          // R4, or an ODS editor's edit of a Submitted report, which must stay
          // complete (R-RPT-008 AC.4, D-RPT-14). Evidence is counted on the set
          // left after the detach (R-RPT-007, JD-N4).
          const missing = this.rules.missingForSubmit(
            snapshot,
            {
              value: nextValue,
              description: nextDescription,
              evidenceCount: nextEvidence.length,
            },
            { evidenceRequired: true },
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
      const entriesChanged =
        JSON.stringify(storedEntries) !== JSON.stringify(nextEntries);
      if (entriesChanged) {
        changes.sharedContributions = { old: storedEntries, new: nextEntries };
      }
      const evidenceChanged =
        JSON.stringify(storedEvidence.map(evidenceSnapshot)) !==
        JSON.stringify(nextEvidence.map(evidenceSnapshot));
      if (evidenceChanged) {
        changes.evidence = {
          old: storedEvidence.map(evidenceSnapshot),
          new: nextEvidence.map(evidenceSnapshot),
        };
      }
      if (stored && Object.keys(changes).length === 0) {
        return this.withWarnings(
          kind,
          this.view(stored),
          manager,
          kpiYearId,
          year,
          nextEntries,
        );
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
      if (entriesChanged) {
        await this.replaceEntries(
          manager,
          Number(saved.id),
          nextEntries,
          userId,
        );
      }
      if (evidenceChanged) {
        await this.replaceEvidence(
          manager,
          Number(saved.id),
          storedEvidence,
          nextEvidence,
          userId,
        );
      }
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
      return this.withWarnings(
        kind,
        this.view(saved),
        manager,
        kpiYearId,
        year,
        nextEntries,
      );
    });
  }

  // ------------------------------------------------------------------ reads

  private async lockKpiYear(
    manager: EntityManager,
    kpiYearId: number,
  ): Promise<YearRow> {
    const rows = (await manager.query(
      `SELECT id, kpi_id, year, status, unit_value_id, joint_reporting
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

  /** The stored entries of a report, in position order, units sorted (the history snapshot shape). */
  private async loadEntries(
    manager: EntityManager,
    reportId: number,
  ): Promise<EntrySnapshot[]> {
    const rows = (await manager.query(
      `SELECT s.id, s.value, s.description, s.position, u.org_unit_id
         FROM institutional_kpi_shared_contributions s
         JOIN institutional_kpi_shared_contribution_units u
           ON u.shared_contribution_id = s.id
        WHERE s.report_id = ?
        ORDER BY s.position, u.org_unit_id`,
      [reportId],
    )) as EntryRow[];
    const entries = new Map<number, EntrySnapshot>();
    for (const row of rows) {
      const id = Number(row.id);
      const entry = entries.get(id) ?? {
        value: normalize(Number(row.value)) as number,
        description: row.description,
        orgUnitIds: [],
      };
      entry.orgUnitIds.push(Number(row.org_unit_id));
      entries.set(id, entry);
    }
    return [...entries.values()];
  }

  /** The stored evidence links of a report, in id order (the order they were added). */
  private async loadEvidence(
    manager: EntityManager,
    reportId: number,
  ): Promise<EvidenceItem[]> {
    const rows = (await manager.query(
      `SELECT id, url, label
         FROM institutional_kpi_report_evidence
        WHERE report_id = ?
        ORDER BY id`,
      [reportId],
    )) as EvidenceRow[];
    return rows.map((row) => ({
      id: Number(row.id),
      url: row.url,
      label: row.label ?? null,
    }));
  }

  /**
   * Replaces the report's evidence as a set (design 5.1 step 7): the stored
   * items dropped from the sent list are deleted, the
   * new links are inserted in order.
   */
  private async replaceEvidence(
    manager: EntityManager,
    reportId: number,
    stored: EvidenceItem[],
    next: EvidenceItem[],
    userId: number,
  ): Promise<void> {
    const kept = new Set(next.map((item) => item.id));
    const detached = stored
      .filter((item) => !kept.has(item.id))
      .map((item) => item.id as number);
    if (detached.length > 0) {
      await manager.delete(KpiReportEvidence, { id: In(detached) });
    }
    const fresh = next.filter((item) => item.id === null);
    if (fresh.length > 0) {
      await manager.insert(
        KpiReportEvidence,
        fresh.map((item) => ({
          report_id: reportId,
          kind: KpiEvidenceKind.LINK,
          url: item.url,
          label: item.label,
          added_by: userId,
          created_by: userId,
          is_active: true,
        })),
      );
    }
  }

  /**
   * The units named by `sent` entries that have a version covering the
   * reporting year (B-7); carried-over entries are trusted as they were
   * validated when saved. Reads the structure through the singleton read
   * service, outside the transaction (reference data, not report state).
   */
  private async unitsInStructure(
    sent: SharedContributionInput[],
    storedEntries: EntrySnapshot[],
    carriedOver: boolean,
    year: number,
  ): Promise<number[]> {
    const named = [...new Set(sent.flatMap((entry) => entry.orgUnitIds))];
    const covered: number[] = carriedOver
      ? storedEntries.flatMap((entry) => entry.orgUnitIds)
      : [];
    if (named.length === 0) return covered;
    const resolved = await this.orgStructure.resolve(named, year);
    for (const row of resolved) {
      if (!('missing' in row) && row.version) covered.push(row.id);
    }
    return covered;
  }

  /** Replaces the report's entries as a set: delete, then insert in position order (design 5.1 step 7). */
  private async replaceEntries(
    manager: EntityManager,
    reportId: number,
    entries: EntrySnapshot[],
    userId: number,
  ): Promise<void> {
    await manager.delete(KpiSharedContribution, { report_id: reportId });
    for (const [index, entry] of entries.entries()) {
      const inserted = await manager.insert(KpiSharedContribution, {
        report_id: reportId,
        value: decimal(entry.value) as string,
        description: entry.description,
        position: index + 1,
        created_by: userId,
        is_active: true,
      });
      const entryId = Number(inserted.identifiers[0].id);
      await manager.insert(
        KpiSharedContributionUnit,
        entry.orgUnitIds.map((orgUnitId) => ({
          shared_contribution_id: entryId,
          org_unit_id: orgUnitId,
          created_by: userId,
          is_active: true,
        })),
      );
    }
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

  /**
   * R3 and R4 carry `warnings[]` (B-6); R5 does not. A save that changes
   * nothing still warns: the warning describes the report, not the write.
   */
  private async withWarnings(
    kind: WriteKind,
    view: KpiReportView,
    manager: EntityManager,
    kpiYearId: number,
    year: number,
    entries: EntrySnapshot[],
  ): Promise<KpiReportView> {
    if (kind === 'REOPEN') return view;
    return {
      ...view,
      warnings: await this.reciprocalWarnings(
        manager,
        kpiYearId,
        view.orgUnitId,
        year,
        entries,
      ),
    };
  }

  /**
   * Design 5.6: for each unit X the saved entries name, X's entries (any
   * status) that name this unit or one of its sub-units in the reporting year.
   * ONE query over the entries of the same KPI-year; non-blocking, so a
   * report that has no entries runs no query. The rule itself is
   * `ReportRules.reciprocalWarnings` (pure).
   */
  private async reciprocalWarnings(
    manager: EntityManager,
    kpiYearId: number,
    orgUnitId: number,
    year: number,
    entries: EntrySnapshot[],
  ): Promise<ReciprocalWarning[]> {
    const named = [...new Set(entries.flatMap((entry) => entry.orgUnitIds))];
    if (named.length === 0) return [];
    const ownUnitIds = [
      orgUnitId,
      ...(await this.orgStructure.descendants(orgUnitId, year)),
    ];
    const rows = (await manager.query(
      `SELECT r.org_unit_id AS report_unit_id, s.id, s.value, s.position, u.org_unit_id
         FROM institutional_kpi_reports r
         JOIN institutional_kpi_shared_contributions s ON s.report_id = r.id
         JOIN institutional_kpi_shared_contribution_units u
           ON u.shared_contribution_id = s.id
        WHERE r.kpi_year_id = ?
          AND r.org_unit_id IN (${named.map(() => '?').join(', ')})
        ORDER BY r.org_unit_id, s.position, u.org_unit_id`,
      [kpiYearId, ...named],
    )) as Array<{
      report_unit_id: number | string;
      id: number | string;
      value: string;
      org_unit_id: number | string;
    }>;
    const candidates = new Map<number, ReciprocalCandidate>();
    for (const row of rows) {
      const id = Number(row.id);
      const candidate = candidates.get(id) ?? {
        reportUnitId: Number(row.report_unit_id),
        entryId: id,
        value: normalize(Number(row.value)) as number,
        orgUnitIds: [] as number[],
      };
      (candidate.orgUnitIds as number[]).push(Number(row.org_unit_id));
      candidates.set(id, candidate);
    }
    const hits = this.rules.reciprocalWarnings({
      ownUnitIds,
      entries,
      candidates: [...candidates.values()],
    });
    if (hits.length === 0) return [];
    const labels = new Map<number, string>();
    for (const row of await this.orgStructure.resolve(
      [...new Set(hits.map((hit) => hit.unitId))],
      year,
    )) {
      if ('missing' in row) continue;
      labels.set(row.id, row.version?.acronym ?? row.version?.name ?? row.code);
    }
    return hits.map((hit) => ({
      unitId: hit.unitId,
      unitName: labels.get(hit.unitId) ?? `Unit ${hit.unitId}`,
      value: hit.value,
    }));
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
    input: Parameters<ReportRules['validate']>[1],
  ): void {
    const failures = this.rules.validate(snapshot, input);
    if (failures.length === 0) return;
    throw invalidFields(
      failures.map((failure) => toFieldError(failure, snapshot.unitMetadata)),
    );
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
