// @akili-spec institutional-performance/kpi-reporting
import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import {
  KpiTargetMode,
  KpiYearStatus,
} from '../institutional-kpis/institutional-kpis.types';
import { invalidFields } from '../institutional-kpis/kpi-errors';
import { KpiReadService } from '../institutional-kpis/kpi-read.service';
import {
  KpiValueView,
  KpiYearDetail,
} from '../institutional-kpis/kpi-read.types';
import { KpiReportingYearResolver } from '../institutional-kpis/kpi-reporting-year.resolver';
import { OrgStructureReadService } from '../organizational-structure/org-structure-read.service';
import { YearViewRow } from '../organizational-structure/organizational-structure.types';
import { RequestUser } from '../../shared/global-dto/request-with-user.dto';
import {
  KpiAggregation,
  KpiComputation,
  KpiReportCalculator,
} from './kpi-report.calculator';
import { conflict, notFound } from './kpi-reporting.errors';
import {
  AllHomeTiles,
  DashboardKpi,
  HomeRow,
  HomeRowUnit,
  KpiReportPage,
  KpiReportStructureUnit,
  KpiReportStatus,
  PageReport,
  ReportChipStatus,
  ReportContext,
  ReportHome,
  ReportNamedRef,
  ReportProgress,
  ReportUnitRef,
  ReportYearState,
  SelectorUnit,
  EvidenceLinkView,
  SharedContributionView,
  SharedWithMeEntry,
  UnitHomeTiles,
} from './kpi-reporting.types';
import { ReportingAccessService } from './reporting-access.service';
import { ReportingSwitchResolver } from './reporting-switch.resolver';

interface ReportRawRow {
  kpi_year_id: number | string;
  org_unit_id: number | string;
  status: KpiReportStatus;
  value: number | string | null;
  description: string | null;
  row_version: number | string;
  last_saved_at: Date | string | null;
  last_saved_capacity: string | null;
  submitted_at: Date | string | null;
  saved_by_name: string | null;
}

interface StoredReport {
  orgUnitId: number;
  status: KpiReportStatus;
  value: number | null;
  description: string | null;
  rowVersion: number;
  lastSavedAt: string | null;
  lastSavedBy: string | null;
  lastSavedCapacity: string | null;
  submittedAt: string | null;
}

interface EntryRawRow {
  entry_id: number | string;
  report_unit_id: number | string;
  status: KpiReportStatus;
  last_saved_at: Date | string | null;
  value: string;
  description: string;
  position: number | string;
  org_unit_id: number | string;
}

/** An entry with the units it names, as read (one row per entry-unit pair). */
interface StoredEntry {
  reportUnitId: number;
  status: KpiReportStatus;
  lastSavedAt: string | null;
  value: number;
  description: string;
  position: number;
  orgUnitIds: number[];
}

interface PortfolioRow {
  id: number | string;
  name: string;
}

interface Membership {
  /** Unit ids the caller directs or is delegate of in the reporting year. */
  ids: Set<number>;
  /** The org year view of that year, in the order the structure lists it. */
  view: YearViewRow[];
}

const num = (value: number | string): number => Number(value);
const numOrNull = (value: number | string | null | undefined): number | null =>
  value === null || value === undefined ? null : Number(value);
const iso = (at: Date | string | null | undefined): string | null =>
  at === null || at === undefined ? null : new Date(at).toISOString();
const marks = (ids: unknown[]): string => ids.map(() => '?').join(', ');
const nameOrNull = (name: string | null): string | null =>
  name && name.trim() !== '' ? name.trim() : null;

const AGGREGATIONS: KpiAggregation[] = ['SUM', 'AVERAGE', 'ALL_YES'];

/** The `aggregation` system attribute (R-RPT-010); a value without it carries the attribute's default. */
const aggregationOf = (unit: KpiValueView | null): KpiAggregation =>
  AGGREGATIONS.find((a) => a === unit?.metadata?.aggregation) ?? 'SUM';

/** The `lower_is_better` system attribute of the direction value (R-RPT-010). */
const lowerIsBetterOf = (direction: KpiValueView | null): boolean =>
  direction?.metadata?.lower_is_better === true;

const progressOf = (c: KpiComputation): ReportProgress => ({
  value: c.value,
  methodLine: c.methodLine,
  percentOfTarget: c.percentOfTarget,
  targetSet: c.targetSet,
  reachingTarget: c.reachingTarget,
  submitted: c.submitted,
  total: c.total,
  partial: c.partial,
  completenessChip: c.completenessChip,
  draft: c.draft,
  notStarted: c.notStarted,
});

const chipOf = (report: StoredReport | undefined): ReportChipStatus =>
  report === undefined
    ? ReportChipStatus.NOT_STARTED
    : (report.status as unknown as ReportChipStatus);

const unitRef = (unit: {
  orgUnitId: number;
  acronym: string | null;
  name: string;
}): ReportUnitRef => ({
  id: unit.orgUnitId,
  acronym: unit.acronym,
  name: unit.name,
});

/**
 * Read side of KPI reporting (kpi-reporting design 4: R0 context, R1 home, R2
 * KPI page, R6 dashboard read). SINGLETON on singletons only, so child 6 can
 * inject it. EVERY number comes from one `KpiReportCalculator` call per
 * KPI-year (`compute`), so the pages and the dashboard read cannot disagree
 * (R-RPT-010 AC.3, D-RPT-5). Plain reads, no locking reads: every report
 * writer takes the KPI-year lock first (design 5.1 step 0).
 *
 * Only PUBLISHED KPI-years are visible (R-RPT-003): a Draft is absent from R1
 * and R6 and is a 404 on R2. Nothing is cached: the reporting year, the switch
 * and the caller's units are read on every call (K-016, D-RPT-6).
 *
 * The portfolio is the ACTIVE one whose date range contains the REPORTING year
 * (R-RPT-003, A-11, B-20): none or several is a 409, never a guess. R1 and R6
 * read the queried `year` of that same portfolio.
 */
@Injectable()
export class ReportReadService {
  private readonly calculator = new KpiReportCalculator();

  constructor(
    private readonly dataSource: DataSource,
    private readonly kpiRead: KpiReadService,
    private readonly access: ReportingAccessService,
    private readonly reportingSwitch: ReportingSwitchResolver,
    private readonly reportingYear: KpiReportingYearResolver,
    private readonly orgStructure: OrgStructureReadService,
  ) {}

  /** R0: the year strip, the switch, the deadline, and the caller's units and role. */
  async context(user: RequestUser): Promise<ReportContext> {
    const { reportingYear, portfolioId } = await this.scope();
    const [open, deadline, earlier, membership] = await Promise.all([
      this.reportingSwitch.isOpen(),
      this.kpiRead.getReportingDeadline(portfolioId, reportingYear),
      this.earlierPublishedYears(portfolioId, reportingYear),
      this.membership(user, reportingYear),
    ]);
    const state = (year: number): ReportYearState =>
      year < reportingYear ? 'CLOSED' : open ? 'OPEN' : 'CLOSED';
    return {
      reportingYear,
      open,
      portfolioId,
      deadline,
      years: [
        ...earlier.map((year) => ({ year, state: state(year) })),
        { year: reportingYear, state: state(reportingYear) },
        { year: reportingYear + 1, state: 'NOT_OPEN' as ReportYearState },
      ],
      myUnits: membership.view
        .filter((row) => membership.ids.has(row.id))
        .map((row) => ({
          id: row.id,
          acronym: row.version.acronym,
          name: row.version.name,
        })),
      isEditor: this.access.isEditor(user),
    };
  }

  /**
   * R1: tiles, department selector and rows of one year. No `unitId` = all
   * departments and units. Filters and sorting are the client's (design 8.1):
   * each row carries one status chip per contributing unit.
   */
  async home(
    user: RequestUser,
    year: number,
    unitId?: number,
  ): Promise<ReportHome> {
    this.assertYear(year);
    const { reportingYear, portfolioId } = await this.scope();
    const [loaded, membership, deadline] = await Promise.all([
      this.loadPublished(portfolioId, year),
      this.membership(user, reportingYear),
      this.kpiRead.getReportingDeadline(portfolioId, year),
    ]);
    const { details, reports } = loaded;
    const orderOf = new Map(membership.view.map((row, i) => [row.id, i]));
    const rank = (id: number) => orderOf.get(id) ?? Number.MAX_SAFE_INTEGER;

    const selectorById = new Map<number, SelectorUnit>();
    for (const detail of details) {
      for (const unit of detail.units) {
        if (!selectorById.has(unit.orgUnitId)) {
          selectorById.set(unit.orgUnitId, {
            ...unitRef(unit),
            isMine: membership.ids.has(unit.orgUnitId),
          });
        }
      }
    }
    const units = [...selectorById.values()].sort(
      (a, b) =>
        Number(b.isMine) - Number(a.isMine) ||
        rank(a.id) - rank(b.id) ||
        a.id - b.id,
    );
    const defaultUnitId = this.access.isEditor(user)
      ? null
      : (units.find((u) => u.isMine)?.id ?? null);

    const allRows = details.map((detail) =>
      this.toHomeRow(
        detail,
        reports.get(detail.id) ?? new Map(),
        membership.ids,
        unitId ?? null,
      ),
    );
    const rows =
      unitId === undefined
        ? allRows
        : allRows.filter((row) => row.units.some((u) => u.id === unitId));

    return {
      year,
      deadline,
      selectedUnitId: unitId ?? null,
      defaultUnitId,
      tiles:
        unitId === undefined
          ? this.allTiles(allRows)
          : this.unitTiles(unitId, rows, reports),
      units,
      rows,
    };
  }

  /** R2: one KPI-year in full. A Draft KPI-year is a 404, as an unknown id (R-RPT-003). */
  async page(
    user: RequestUser,
    kpiYearId: number,
    unitId?: number,
  ): Promise<KpiReportPage> {
    const detail = await this.kpiRead.getDetail(kpiYearId);
    if (detail.status !== KpiYearStatus.PUBLISHED) {
      throw notFound('KPI year not found');
    }
    const reportingYear = await this.reportingYear.resolve();
    const [reports, membership] = await Promise.all([
      this.loadReports([detail.id]),
      reportingYear === null
        ? Promise.resolve<Membership>({ ids: new Set(), view: [] })
        : this.membership(user, reportingYear),
    ]);
    const stored = reports.get(detail.id) ?? new Map<number, StoredReport>();
    // Entries are read for joint-reporting KPI-years only: a non-joint one
    // cannot hold any (B-7).
    const entries = detail.jointReporting
      ? await this.loadEntries(detail.id)
      : [];
    const evidence = await this.loadEvidence(detail.id);
    const computation = this.compute(detail, stored);
    const progressByUnit = new Map(
      (computation.unitProgress ?? []).map((p) => [p.orgUnitId, p]),
    );
    const isEditor = this.access.isEditor(user);
    const inReportingYear =
      reportingYear !== null && detail.year === reportingYear;
    const byUnit = detail.targetMode === KpiTargetMode.BY_UNIT;

    const pageReports: PageReport[] = detail.units.map((unit) => {
      const report = stored.get(unit.orgUnitId);
      const progress = progressByUnit.get(unit.orgUnitId);
      const isMine = membership.ids.has(unit.orgUnitId);
      return {
        ...unitRef(unit),
        status: chipOf(report),
        value: report?.value ?? null,
        description: report?.description ?? null,
        rowVersion: report?.rowVersion ?? null,
        lastSavedAt: report?.lastSavedAt ?? null,
        lastSavedBy: report?.lastSavedBy ?? null,
        lastSavedCapacity: report?.lastSavedCapacity ?? null,
        submittedAt: report?.submittedAt ?? null,
        unitTarget: byUnit ? unit.unitTarget : null,
        progress:
          byUnit && progress
            ? { value: progress.value, percent: progress.percent }
            : null,
        canEdit: inReportingYear && (isEditor || isMine),
        isMine,
        evidence: evidence.get(unit.orgUnitId) ?? [],
        sharedContributions: entries
          .filter((entry) => entry.reportUnitId === unit.orgUnitId)
          .map(
            (entry): SharedContributionView => ({
              value: entry.value,
              description: entry.description,
              orgUnitIds: entry.orgUnitIds,
            }),
          ),
      };
    });

    const selectedId =
      unitId ??
      detail.units.find((u) => membership.ids.has(u.orgUnitId))?.orgUnitId;
    const sharedWithMe =
      selectedId === undefined || entries.length === 0
        ? []
        : await this.sharedWithMe(detail, entries, selectedId);
    return {
      kpiYearId: detail.id,
      kpiId: detail.kpiId,
      code: detail.code,
      year: detail.year,
      portfolioId: detail.portfolioId,
      statement: detail.statement,
      calculationMethod: detail.calculationMethod,
      ...this.placement(detail),
      unitOfMeasure: detail.unit
        ? {
            id: detail.unit.id,
            code: detail.unit.code,
            label: detail.unit.label,
            metadata: detail.unit.metadata,
          }
        : null,
      direction: this.directionOf(detail),
      owners: detail.owners.map((p) => ({ carnet: p.carnet, name: p.name })),
      custodians: detail.custodians.map((p) => ({
        carnet: p.carnet,
        name: p.name,
      })),
      contributingUnits: detail.units.length,
      targetMode: detail.targetMode,
      cards: {
        target: {
          value: detail.targetValue,
          byUnit: byUnit
            ? detail.units.map((u) => ({
                ...unitRef(u),
                unitTarget: u.unitTarget,
              }))
            : null,
        },
        progress: progressOf(computation),
      },
      reports: pageReports,
      selectedUnit:
        selectedId === undefined
          ? null
          : await this.selectedUnit(detail, selectedId),
      sharedWithMe,
      jointReporting: detail.jointReporting,
      structure: detail.jointReporting
        ? await this.structureOf(detail.year)
        : [],
    };
  }

  /**
   * R2 `structure[]` (R-RPT-020, design 4 R2 amended 2026-12-14): the org units
   * COVERING `year`, each with its parent in that year's version, by the same
   * covering-year rule as `descendants` (B-4). Reuses the org-structure year
   * view (B1, ended units excluded), ordered by unit id ascending.
   */
  private async structureOf(year: number): Promise<KpiReportStructureUnit[]> {
    const view = await this.orgStructure.getYearView(year);
    return view.map((row) => ({
      id: row.id,
      name: row.version.name,
      acronym: row.version.acronym,
      parentId: row.version.parentId,
    }));
  }

  /**
   * R6 (R-RPT-018, B-20): the published KPI-years of `year` with the same
   * numbers the pages show (R-RPT-010 AC.3). `[]` when the year has none.
   */
  async dashboardRead(year: number): Promise<DashboardKpi[]> {
    this.assertYear(year);
    const { portfolioId } = await this.scope();
    const { details, reports } = await this.loadPublished(portfolioId, year);
    return details.map((detail) => {
      const stored = reports.get(detail.id) ?? new Map<number, StoredReport>();
      const computation = this.compute(detail, stored);
      const progressByUnit = new Map(
        (computation.unitProgress ?? []).map((p) => [p.orgUnitId, p]),
      );
      return {
        ...progressOf(computation),
        kpiYearId: detail.id,
        kpiId: detail.kpiId,
        code: detail.code,
        year: detail.year,
        portfolioId: detail.portfolioId,
        statement: detail.statement,
        ...this.placement(detail),
        objective: detail.objective,
        level: detail.level
          ? { code: detail.level.code, label: detail.level.label }
          : null,
        presentToSmt: detail.presentToSmt,
        direction: this.directionOf(detail),
        unitOfMeasure: detail.unit
          ? {
              code: detail.unit.code,
              label: detail.unit.label,
              aggregation: aggregationOf(detail.unit),
            }
          : null,
        targetMode: detail.targetMode,
        targetValue: detail.targetValue,
        units: detail.units.map((unit) => ({
          ...unitRef(unit),
          status: chipOf(stored.get(unit.orgUnitId)),
          // Only SUBMITTED values leave through the dashboard read (R-RPT-010: drafts never count, in the dashboard read either).
          value: this.submittedValue(stored.get(unit.orgUnitId)),
          unitTarget: unit.unitTarget,
          progressPercent: progressByUnit.get(unit.orgUnitId)?.percent ?? null,
        })),
      };
    });
  }

  // ------------------------------------------------------------------ scope

  private assertYear(year: number): void {
    if (!Number.isInteger(year)) {
      throw invalidFields([
        { field: 'year', rule: 'invalid', message: 'year must be an integer' },
      ]);
    }
  }

  /**
   * The reporting year and the one portfolio that contains it (A-11). No
   * portfolio, or several, is a 409 that says so: the page never guesses.
   */
  private async scope(): Promise<{
    reportingYear: number;
    portfolioId: number;
  }> {
    const reportingYear = await this.reportingYear.resolve();
    if (reportingYear === null) {
      throw conflict('The KPI reporting year is not set.');
    }
    const portfolios = (await this.dataSource.query(
      `SELECT id, name FROM portfolios
        WHERE is_active = 1 AND start_year <= ? AND end_year >= ?
        ORDER BY id`,
      [reportingYear, reportingYear],
    )) as PortfolioRow[];
    if (portfolios.length === 0) {
      throw conflict(`No portfolio covers ${reportingYear}.`);
    }
    if (portfolios.length > 1) {
      throw conflict(
        `More than one portfolio covers ${reportingYear}: ${portfolios
          .map((p) => `${p.name} (id ${num(p.id)})`)
          .join(', ')}.`,
        { portfolioIds: portfolios.map((p) => num(p.id)) },
      );
    }
    return { reportingYear, portfolioId: num(portfolios[0].id) };
  }

  private async earlierPublishedYears(
    portfolioId: number,
    reportingYear: number,
  ): Promise<number[]> {
    const rows = (await this.dataSource.query(
      `SELECT DISTINCT year FROM institutional_kpi_years
        WHERE portfolio_id = ? AND status = ? AND year < ?
        ORDER BY year`,
      [portfolioId, KpiYearStatus.PUBLISHED, reportingYear],
    )) as Array<{ year: number | string }>;
    return rows.map((row) => num(row.year));
  }

  private async membership(
    user: RequestUser,
    reportingYear: number,
  ): Promise<Membership> {
    const [ids, view] = await Promise.all([
      this.access.writableUnits(user, reportingYear),
      this.orgStructure.getYearView(reportingYear),
    ]);
    return { ids, view };
  }

  // ------------------------------------------------------------------ loading

  /** Published KPI-years of the portfolio-year, with every stored report of them. */
  private async loadPublished(
    portfolioId: number,
    year: number,
  ): Promise<{
    details: KpiYearDetail[];
    reports: Map<number, Map<number, StoredReport>>;
  }> {
    const all = await this.kpiRead.readYear(portfolioId, year);
    const details = all.filter(
      (detail) => detail.status === KpiYearStatus.PUBLISHED,
    );
    return {
      details,
      reports: await this.loadReports(details.map((detail) => detail.id)),
    };
  }

  /** kpiYearId -> orgUnitId -> report. One query, whatever the row count. */
  private async loadReports(
    kpiYearIds: number[],
  ): Promise<Map<number, Map<number, StoredReport>>> {
    const result = new Map<number, Map<number, StoredReport>>();
    if (kpiYearIds.length === 0) return result;
    const rows = (await this.dataSource.query(
      `SELECT r.kpi_year_id, r.org_unit_id, r.status, r.value, r.description,
              r.row_version, r.last_saved_at, r.last_saved_capacity, r.submitted_at,
              CONCAT_WS(' ', u.first_name, u.last_name) AS saved_by_name
         FROM institutional_kpi_reports r
         LEFT JOIN sec_users u ON u.sec_user_id = r.last_saved_by
        WHERE r.kpi_year_id IN (${marks(kpiYearIds)})
        ORDER BY r.kpi_year_id, r.org_unit_id`,
      kpiYearIds,
    )) as ReportRawRow[];
    for (const row of rows) {
      const byUnit = result.get(num(row.kpi_year_id)) ?? new Map();
      byUnit.set(num(row.org_unit_id), {
        orgUnitId: num(row.org_unit_id),
        status: row.status,
        value: numOrNull(row.value),
        description: row.description,
        rowVersion: num(row.row_version),
        lastSavedAt: iso(row.last_saved_at),
        lastSavedBy: nameOrNull(row.saved_by_name),
        lastSavedCapacity: row.last_saved_capacity,
        submittedAt: iso(row.submitted_at),
      });
      result.set(num(row.kpi_year_id), byUnit);
    }
    return result;
  }

  /**
   * Every evidence link of the KPI-year's reports (one query), by the unit of
   * the report that holds it, in the order they were added (R-RPT-023). Every
   * signed-in user reads them (D-9).
   */
  private async loadEvidence(
    kpiYearId: number,
  ): Promise<Map<number, EvidenceLinkView[]>> {
    const rows = (await this.dataSource.query(
      `SELECT e.id, e.url, e.label, r.org_unit_id AS report_unit_id
         FROM institutional_kpi_reports r
         JOIN institutional_kpi_report_evidence e ON e.report_id = r.id
        WHERE r.kpi_year_id = ?
        ORDER BY r.org_unit_id, e.id`,
      [kpiYearId],
    )) as Array<{
      id: number | string;
      url: string;
      label: string | null;
      report_unit_id: number | string;
    }>;
    const byUnit = new Map<number, EvidenceLinkView[]>();
    for (const row of rows) {
      const unit = num(row.report_unit_id);
      const list = byUnit.get(unit) ?? [];
      list.push({ id: num(row.id), url: row.url, label: row.label ?? null });
      byUnit.set(unit, list);
    }
    return byUnit;
  }

  /**
   * Every shared contribution of the KPI-year's reports, with the units it
   * names (one query), in report-unit then entry order (`position`), units
   * ascending. The page derives both `reports[].sharedContributions` and
   * `sharedWithMe` from this one read.
   */
  private async loadEntries(kpiYearId: number): Promise<StoredEntry[]> {
    const rows = (await this.dataSource.query(
      `SELECT s.id AS entry_id, r.org_unit_id AS report_unit_id, r.status,
              r.last_saved_at, s.value, s.description, s.position, u.org_unit_id
         FROM institutional_kpi_reports r
         JOIN institutional_kpi_shared_contributions s ON s.report_id = r.id
         JOIN institutional_kpi_shared_contribution_units u
           ON u.shared_contribution_id = s.id
        WHERE r.kpi_year_id = ?
        ORDER BY r.org_unit_id, s.position, u.org_unit_id`,
      [kpiYearId],
    )) as EntryRawRow[];
    const entries = new Map<number, StoredEntry>();
    for (const row of rows) {
      const id = num(row.entry_id);
      const entry = entries.get(id) ?? {
        reportUnitId: num(row.report_unit_id),
        status: row.status,
        lastSavedAt: iso(row.last_saved_at),
        value: num(row.value),
        description: row.description,
        position: num(row.position),
        orgUnitIds: [],
      };
      entry.orgUnitIds.push(num(row.org_unit_id));
      entries.set(id, entry);
    }
    return [...entries.values()];
  }

  /**
   * *Shared with <unit>* (R-RPT-021, design 5.7): entries of OTHER units'
   * reports, in any status, that name the selected unit or one of its
   * sub-units in the KPI-year's year (`descendants`, B-4). In KPI setup order
   * of the sharing unit, then entry order. Never added to any value (BR-13).
   */
  private async sharedWithMe(
    detail: KpiYearDetail,
    entries: StoredEntry[],
    unitId: number,
  ): Promise<SharedWithMeEntry[]> {
    const mine = new Set([
      unitId,
      ...(await this.orgStructure.descendants(unitId, detail.year)),
    ]);
    const sharing = new Map(detail.units.map((u) => [u.orgUnitId, u]));
    const order = detail.units.map((u) => u.orgUnitId);
    return entries
      .filter(
        (entry) =>
          entry.reportUnitId !== unitId &&
          entry.orgUnitIds.some((id) => mine.has(id)),
      )
      .sort(
        (a, b) =>
          order.indexOf(a.reportUnitId) - order.indexOf(b.reportUnitId) ||
          a.position - b.position,
      )
      .flatMap((entry) => {
        const from = sharing.get(entry.reportUnitId);
        if (!from) return [];
        return [
          {
            fromUnit: unitRef(from),
            status: entry.status as unknown as ReportChipStatus,
            value: entry.value,
            description: entry.description,
            date: entry.lastSavedAt,
          },
        ];
      });
  }

  // ------------------------------------------------------------------ numbers

  /** THE calculator call (design 5.5): the pages and the dashboard read all come through here. */
  private compute(
    detail: KpiYearDetail,
    stored: Map<number, StoredReport>,
  ): KpiComputation {
    return this.calculator.compute(
      {
        target: detail.targetValue,
        targetMode: detail.targetMode,
        units: detail.units.map((u) => ({
          orgUnitId: u.orgUnitId,
          unitTarget: u.unitTarget,
        })),
        unitOfMeasure: {
          label: detail.unit?.label ?? '',
          code: detail.unit?.code ?? '',
          aggregation: aggregationOf(detail.unit),
        },
        direction: {
          label: detail.direction?.label ?? '',
          code: detail.direction?.code ?? '',
          lowerIsBetter: lowerIsBetterOf(detail.direction),
        },
        starValue: null,
        isStar: false,
      },
      [...stored.values()].map((r) => ({
        orgUnitId: r.orgUnitId,
        status: r.status,
        value: r.value,
      })),
    );
  }

  private toHomeRow(
    detail: KpiYearDetail,
    stored: Map<number, StoredReport>,
    mine: Set<number>,
    selectedUnitId: number | null,
  ): HomeRow {
    const chips: HomeRowUnit[] = detail.units.map((unit) => ({
      ...unitRef(unit),
      status: chipOf(stored.get(unit.orgUnitId)),
      isMine: mine.has(unit.orgUnitId),
    }));
    return {
      ...progressOf(this.compute(detail, stored)),
      kpiYearId: detail.id,
      kpiId: detail.kpiId,
      code: detail.code,
      statement: detail.statement,
      ...this.placement(detail),
      unitOfMeasure: detail.unit
        ? { code: detail.unit.code, label: detail.unit.label }
        : null,
      targetMode: detail.targetMode,
      targetValue: detail.targetValue,
      units: chips,
      unitStatus:
        selectedUnitId === null
          ? null
          : (chips.find((c) => c.id === selectedUnitId)?.status ?? null),
    };
  }

  private unitTiles(
    unitId: number,
    rows: HomeRow[],
    reports: Map<number, Map<number, StoredReport>>,
  ): UnitHomeTiles {
    const status = (row: HomeRow) => row.unitStatus;
    const submitted = rows.filter(
      (r) => status(r) === ReportChipStatus.SUBMITTED,
    ).length;
    const draft = rows.filter(
      (r) => status(r) === ReportChipStatus.DRAFT,
    ).length;
    let lastUpdate: UnitHomeTiles['lastUpdate'] = null;
    for (const row of rows) {
      const report = reports.get(row.kpiYearId)?.get(unitId);
      if (
        report?.lastSavedAt &&
        (lastUpdate === null || report.lastSavedAt > lastUpdate.at)
      ) {
        lastUpdate = {
          at: report.lastSavedAt,
          kpiYearId: row.kpiYearId,
          kpiCode: row.code,
          by: report.lastSavedBy,
        };
      }
    }
    return {
      mode: 'UNIT',
      unitId,
      submitted,
      total: rows.length,
      draft,
      notStarted: rows.length - submitted - draft,
      left: rows.length - submitted,
      lastUpdate,
    };
  }

  private allTiles(rows: HomeRow[]): AllHomeTiles {
    const perUnit = new Map<number, boolean>();
    for (const row of rows) {
      for (const unit of row.units) {
        perUnit.set(
          unit.id,
          (perUnit.get(unit.id) ?? true) &&
            unit.status === ReportChipStatus.SUBMITTED,
        );
      }
    }
    return {
      mode: 'ALL',
      departmentsFullyReported: {
        done: [...perUnit.values()].filter(Boolean).length,
        total: perUnit.size,
      },
      kpisFullyReported: {
        done: rows.filter((r) => !r.partial).length,
        total: rows.length,
      },
      kpisReachingTarget: {
        done: rows.filter((r) => r.reachingTarget).length,
        total: rows.filter((r) => r.targetSet).length,
      },
    };
  }

  // ------------------------------------------------------------------ mapping

  /** A report's value for the dashboard read: SUBMITTED only, `null` for a Draft or no report. */
  private submittedValue(report: StoredReport | undefined): number | null {
    return report?.status === KpiReportStatus.SUBMITTED ? report.value : null;
  }

  /** `area > dimension > indicator`: the indicator's ancestors, area first (child 4 `KpiIndicatorView.path`). */
  private placement(detail: KpiYearDetail): {
    area: ReportNamedRef | null;
    dimension: ReportNamedRef | null;
    indicator: ReportNamedRef;
  } {
    const [area, dimension] = detail.indicator.path;
    return {
      area: area ?? null,
      dimension: dimension ?? null,
      indicator: {
        id: detail.indicator.id,
        code: detail.indicator.code,
        name: detail.indicator.name,
      },
    };
  }

  private directionOf(detail: KpiYearDetail): {
    code: string;
    label: string;
    lowerIsBetter: boolean;
  } | null {
    return detail.direction
      ? {
          code: detail.direction.code,
          label: detail.direction.label,
          lowerIsBetter: lowerIsBetterOf(detail.direction),
        }
      : null;
  }

  /** The unit the form is for. A unit that does not contribute still resolves (R-RPT-014 *Unit not contributing*). */
  private async selectedUnit(
    detail: KpiYearDetail,
    unitId: number,
  ): Promise<NonNullable<KpiReportPage['selectedUnit']>> {
    const contributing = detail.units.find((u) => u.orgUnitId === unitId);
    if (contributing) return { ...unitRef(contributing), contributes: true };
    const [row] = await this.orgStructure.resolve([unitId], detail.year);
    if ('missing' in row && row.missing) throw notFound('Unit not found');
    const version = (
      row as { version: { name: string; acronym: string | null } | null }
    ).version;
    return {
      id: unitId,
      acronym: version?.acronym ?? null,
      name: version?.name ?? (row as { code: string }).code,
      contributes: false,
    };
  }
}
