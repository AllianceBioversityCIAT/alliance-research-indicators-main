// @akili-spec institutional-performance/institutional-indicators
import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { ControlListMetadataService } from '../control-lists/control-list-metadata.service';
import { OrgStructureReadService } from '../organizational-structure/org-structure-read.service';
import { invalidFields, notFound } from './kpi-errors';
import { formatKpiCode } from './kpi-code.util';
import {
  KpiCards,
  KpiChangeEntry,
  KpiContext,
  KpiIndicatorView,
  KpiListRow,
  KpiObjectiveView,
  KpiPersonView,
  KpiUnitOption,
  KpiUnitView,
  KpiValueView,
  KpiYearDetail,
  KpiYearList,
} from './kpi-read.types';
import { KpiReportCountRegistry } from './kpi-report-count.registry';
import { KpiReportingYearResolver } from './kpi-reporting-year.resolver';
import { yearPhase } from './kpi-year-phase.util';
import {
  KpiCompletenessItem,
  KpiCompletenessState,
  KpiRulesService,
} from './kpi-rules.service';
import {
  KpiChangeAction,
  KpiPersonRole,
  KpiTargetMode,
} from './institutional-kpis.types';

interface PortfolioRange {
  id: number;
  start_year: number;
  end_year: number;
}

interface YearRawRow {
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
  previous_target: number | string | null;
  target_mode: KpiTargetMode;
  present_to_smt: number | boolean | null;
  joint_reporting: number | boolean;
  data_source: string | null;
  evidence: string | null;
  comments: string | null;
  readiness: string | null;
  legacy_owner_text: string | null;
  row_version: number | string;
  created_at: Date | null;
  updated_at: Date | null;
  code: string;
  number: number | string;
  objective_code: string | null;
  objective_statement: string | null;
  updated_by_name: string | null;
}

interface PersonRawRow {
  kpi_year_id: number | string;
  role: KpiPersonRole;
  staff_carnet: string;
  first_name: string | null;
  last_name: string | null;
  email: string | null;
  is_active: number | boolean | string | null;
}

interface UnitRawRow {
  kpi_year_id: number | string;
  org_unit_id: number | string;
  unit_target: number | string | null;
}

interface ElementRawRow {
  id: number | string;
  parent_id: number | string | null;
  code: string;
  name: string;
  is_indicator_level: number | boolean | string | null;
}

interface ElementInfo {
  id: number;
  parentId: number | null;
  code: string;
  name: string;
  isIndicator: boolean;
}

interface UnitName {
  code: string | null;
  name: string;
  acronym: string | null;
}

const num = (value: number | string): number => Number(value);
const numOrNull = (value: number | string | null | undefined): number | null =>
  value === null || value === undefined ? null : Number(value);
const flag = (value: number | boolean | string | null | undefined): boolean =>
  value === true || Number(value) === 1;
const boolOrNull = (
  value: number | boolean | string | null | undefined,
): boolean | null =>
  value === null || value === undefined ? null : flag(value);

/** The history fields that hold a control-list value id. */
const HISTORY_VALUE_FIELDS = [
  'unitValueId',
  'directionValueId',
  'frequencyValueId',
  'levelValueId',
] as const;

const compareCodes = (left: string, right: string): number =>
  left.localeCompare(right, undefined, { numeric: true, sensitivity: 'base' });

const personName = (first: string | null, last: string | null): string =>
  `${first ?? ''} ${last ?? ''}`.trim();

const iso = (at: Date | string | null | undefined): string | null =>
  at === null || at === undefined ? null : new Date(at).toISOString();

/** Placeholders for an `IN (...)` list. */
const marks = (ids: unknown[]): string => ids.map(() => '?').join(', ');

/**
 * The three cards are computed over EVERY row of the year (R-KPI-018 AC.1):
 * never over the rows a client shows on its current page.
 */
export const buildCards = (
  rows: KpiListRow[],
  indicatorsInPortfolio: number,
): KpiCards => {
  const smtByIndicator = new Map<number, number>();
  for (const row of rows) {
    smtByIndicator.set(
      row.indicator.id,
      (smtByIndicator.get(row.indicator.id) ?? 0) +
        (row.presentToSmt === true ? 1 : 0),
    );
  }
  return {
    kpisDefined: {
      count: rows.length,
      indicatorsWithKpis: smtByIndicator.size,
      indicatorsWithoutKpis: Math.max(
        indicatorsInPortfolio - smtByIndicator.size,
        0,
      ),
    },
    kpisToSmt: {
      count: rows.filter((row) => row.presentToSmt === true).length,
      indicatorsWithKpisNoneSelected: [...smtByIndicator.values()].filter(
        (count) => count === 0,
      ).length,
    },
    requiredDataMissing: {
      itemCount: rows.reduce((sum, row) => sum + row.completeness.length, 0),
      kpisAffected: rows.filter((row) => row.completeness.length > 0).length,
    },
  };
};

/**
 * Read side of the KPI module (design 2.1, section 4: K0, K1, K2, K3, K8,
 * K10, K11, plus the reporting deadline of R-KPI-017). A SINGLETON: it injects
 * singletons only, never `CurrentUserUtil`, so the controller, child 5 and the
 * dashboard can inject it. Every list-shaped read costs a fixed number of SQL
 * round trips whatever the row count (one per table, no N+1; NFR-KPI-001).
 */
@Injectable()
export class KpiReadService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly rules: KpiRulesService,
    private readonly controlLists: ControlListMetadataService,
    private readonly orgStructure: OrgStructureReadService,
    private readonly reportCounts: KpiReportCountRegistry,
    private readonly reportingYear: KpiReportingYearResolver,
  ) {}

  /** K0: the year selector with a KPI count per portfolio year (JD-3). */
  async getContext(
    portfolioId: number,
    asOf: Date = new Date(),
  ): Promise<KpiContext> {
    const portfolio = await this.requirePortfolio(portfolioId);
    // @akili-spec changes/kpi-reporting-year
    // Resolved once per request, never cached (D-KRY-1); a failure is a 500.
    const reportingYear = await this.reportingYear.resolve();
    const counts = (await this.dataSource.query(
      `SELECT year, COUNT(*) AS n FROM institutional_kpi_years
        WHERE portfolio_id = ? GROUP BY year`,
      [portfolio.id],
    )) as Array<{ year: number | string; n: number | string }>;
    const byYear = new Map(counts.map((r) => [num(r.year), num(r.n)]));
    const years: KpiContext['years'] = [];
    for (let year = portfolio.start_year; year <= portfolio.end_year; year++) {
      years.push({
        year,
        count: byYear.get(year) ?? 0,
        phase: yearPhase(year, reportingYear),
      });
    }
    const currentYear = asOf.getUTCFullYear();
    return {
      currentYear,
      startYear: portfolio.start_year,
      endYear: portfolio.end_year,
      years,
      reportingYear,
      defaultYear:
        reportingYear !== null &&
        reportingYear >= portfolio.start_year &&
        reportingYear <= portfolio.end_year
          ? reportingYear
          : currentYear >= portfolio.start_year &&
              currentYear <= portfolio.end_year
            ? currentYear
            : portfolio.start_year,
    };
  }

  /** K1: rows with completeness, the year's cards, the SMT count per indicator. */
  async getYearList(portfolioId: number, year: number): Promise<KpiYearList> {
    const portfolio = await this.requirePortfolio(portfolioId);
    this.assertYearInRange(year, portfolio);
    const [loaded, deadline] = await Promise.all([
      this.loadYear({ portfolioId: portfolio.id, year }),
      this.getReportingDeadline(portfolio.id, year),
    ]);
    const rows = loaded.details.map((detail) => this.toRow(detail));
    const smt = new Map<number, number>();
    for (const row of rows) {
      smt.set(
        row.indicator.id,
        (smt.get(row.indicator.id) ?? 0) + (row.presentToSmt === true ? 1 : 0),
      );
    }
    return {
      year,
      deadline,
      rows,
      cards: buildCards(rows, loaded.indicatorCount),
      indicatorSmt: [...smt.entries()].map(([indicatorId, smtCount]) => ({
        indicatorId,
        smtCount,
      })),
    };
  }

  /**
   * K2: one KPI year in full. Also what K4/K5 return after a write, so it is
   * callable by id from the controller (a no-op update included).
   */
  async getDetail(kpiYearId: number): Promise<KpiYearDetail> {
    const { details } = await this.loadYear({ kpiYearId });
    if (details.length === 0) {
      throw notFound('KPI year not found', 'kpiYearId');
    }
    await this.attachSeam(details);
    return details[0];
  }

  /** K11: the consumer read of R-KPI-021; a year with no KPIs is `[]`. */
  async readYear(portfolioId: number, year: number): Promise<KpiYearDetail[]> {
    const portfolio = await this.requirePortfolio(portfolioId);
    this.assertYearInRange(year, portfolio);
    const { details } = await this.loadYear({
      portfolioId: portfolio.id,
      year,
    });
    await this.attachSeam(details);
    return details;
  }

  /** K3: the code the next create would get (a preview, nothing is reserved). */
  async getNextCode(portfolioId: number): Promise<{ code: string }> {
    const portfolio = await this.requirePortfolio(portfolioId);
    const rows = (await this.dataSource.query(
      `SELECT COALESCE(MAX(number), 0) + 1 AS next_number
         FROM institutional_kpis WHERE portfolio_id = ?`,
      [portfolio.id],
    )) as Array<{ next_number: number | string }>;
    return { code: formatKpiCode(num(rows[0].next_number)) };
  }

  /**
   * K8: the change log of a portfolio-year, newest first. Keyed by portfolio
   * and year, not by the live KPI years, so a KPI deleted in the year stays
   * reachable (JD-20). `kpiId` is the KPI identity id (the log's `kpi_id`).
   */
  async getHistory(
    portfolioId: number,
    year: number,
    kpiId?: number,
  ): Promise<KpiChangeEntry[]> {
    const portfolio = await this.requirePortfolio(portfolioId);
    this.assertYearInRange(year, portfolio);
    const params: unknown[] = [portfolio.id, year];
    let filter = '';
    if (kpiId !== undefined) {
      filter = ' AND cl.kpi_id = ?';
      params.push(kpiId);
    }
    const rows = (await this.dataSource.query(
      `SELECT cl.id, cl.kpi_id, cl.action, cl.changes, cl.created_at,
              k.code AS code,
              CONCAT_WS(' ', u.first_name, u.last_name) AS user_name
         FROM institutional_kpi_change_log cl
         LEFT JOIN institutional_kpis k ON k.id = cl.kpi_id
         LEFT JOIN sec_users u ON u.sec_user_id = cl.created_by
        WHERE cl.portfolio_id = ? AND cl.year = ?${filter}
        ORDER BY cl.id DESC`,
      params,
    )) as Array<{
      id: number | string;
      kpi_id: number | string | null;
      action: KpiChangeAction;
      changes: KpiChangeEntry['changes'] | string;
      created_at: Date | string;
      code: string | null;
      user_name: string | null;
    }>;
    const entries = rows.map((row) => ({
      id: num(row.id),
      kpiId: numOrNull(row.kpi_id),
      code: row.code ?? null,
      action: row.action,
      by: row.user_name && row.user_name.trim() !== '' ? row.user_name : null,
      at: iso(row.created_at),
      // As stored: `coercions`, `code`, snapshots and unknown keys pass through.
      changes:
        typeof row.changes === 'string'
          ? (JSON.parse(row.changes) as KpiChangeEntry['changes'])
          : row.changes,
      display: {} as KpiChangeEntry['display'],
    }));
    await this.attachDisplay(portfolio.id, year, entries);
    return entries;
  }

  /**
   * R-KPI-014: name every id the log holds, as the editor would show it. One
   * query per reference type for ALL entries (a reference-free log costs
   * none); the stored `changes` are read, never rewritten.
   */
  private async attachDisplay(
    portfolioId: number,
    year: number,
    entries: KpiChangeEntry[],
  ): Promise<void> {
    const sides = (entry: KpiChangeEntry, keys: string[]): unknown[] =>
      keys.flatMap((key) => {
        const change = entry.changes?.[key];
        return change ? [change.old, change.new] : [];
      });
    const ids = (keys: string[]): number[] => [
      ...new Set(
        entries
          .flatMap((e) => sides(e, keys))
          .filter((v): v is number => typeof v === 'number'),
      ),
    ];
    const listed = (keys: string[]): unknown[] =>
      entries.flatMap((e) =>
        sides(e, keys).flatMap((v) => (Array.isArray(v) ? v : [])),
      );

    const valueIds = ids([...HISTORY_VALUE_FIELDS]);
    const objectiveIds = ids(['objectiveId']);
    const unitIds = [
      ...new Set([
        ...listed(['units']).filter((v): v is number => typeof v === 'number'),
        ...listed(['unitTargets'])
          .map((v) => (v as { orgUnitId?: unknown } | null)?.orgUnitId)
          .filter((v): v is number => typeof v === 'number'),
      ]),
    ];
    const carnets = [
      ...new Set(
        listed(['owners', 'custodians']).filter(
          (v): v is string => typeof v === 'string',
        ),
      ),
    ];
    const needsIndicator = entries.some(
      (e) => e.changes?.['indicatorElementId'] !== undefined,
    );

    const [elements, objectives, values, structure, people] = await Promise.all(
      [
        needsIndicator
          ? this.loadElements(portfolioId)
          : Promise.resolve(new Map<number, ElementInfo>()),
        this.loadObjectiveLabels(objectiveIds),
        this.loadValueLabels(valueIds),
        this.loadStructure(year, unitIds),
        this.loadPersonNames(carnets),
      ],
    );

    const removed = (id: number | string) => `#${String(id)} (removed)`;
    const unit = (id: unknown): UnitName | null =>
      typeof id === 'number'
        ? (structure.inYear.get(id) ?? structure.outside.get(id) ?? null)
        : null;
    const unitLabel = (id: unknown): string => {
      const known = unit(id);
      if (!known) return removed(String(id));
      return known.acronym ? `${known.acronym} · ${known.name}` : known.name;
    };
    const lookups: Record<string, (value: unknown) => string> = {
      indicatorElementId: (v) => {
        const found = typeof v === 'number' ? elements.get(v) : undefined;
        return found ? `${found.code} · ${found.name}` : removed(String(v));
      },
      objectiveId: (v) =>
        (typeof v === 'number' ? objectives.get(v) : undefined) ??
        removed(String(v)),
      targetMode: (v) =>
        v === KpiTargetMode.BY_UNIT
          ? 'Targets by unit'
          : v === KpiTargetMode.ORGANIZATION
            ? 'Organization target'
            : String(v),
    };
    for (const field of HISTORY_VALUE_FIELDS) {
      lookups[field] = (v) =>
        (typeof v === 'number' ? values.get(v) : undefined) ??
        removed(String(v));
    }
    const peopleLabel = (v: unknown) =>
      Array.isArray(v)
        ? v.map((c) => people.get(String(c)) ?? removed(String(c))).join(', ')
        : String(v);
    const listLookups: Record<string, (value: unknown) => string> = {
      owners: peopleLabel,
      custodians: peopleLabel,
      units: (v) =>
        Array.isArray(v) ? v.map((id) => unitLabel(id)).join(', ') : String(v),
      unitTargets: (v) =>
        Array.isArray(v)
          ? v
              .map((item: { orgUnitId?: unknown; unitTarget?: unknown }) => {
                const known = unit(item?.orgUnitId);
                const name = known
                  ? known.acronym || known.name
                  : removed(String(item?.orgUnitId));
                return `${name}: ${String(item?.unitTarget)}`;
              })
              .join(', ')
          : String(v),
    };
    const side = (
      resolve: (value: unknown) => string,
      value: unknown,
    ): string | null =>
      value === null || value === undefined || value === ''
        ? null
        : Array.isArray(value) && value.length === 0
          ? null
          : resolve(value);

    for (const entry of entries) {
      for (const [key, change] of Object.entries(entry.changes ?? {})) {
        const resolve = lookups[key] ?? listLookups[key];
        if (!resolve || !change) continue;
        entry.display[key] = {
          old: side(resolve, change.old),
          new: side(resolve, change.new),
        };
      }
    }
  }

  private async loadObjectiveLabels(
    ids: number[],
  ): Promise<Map<number, string>> {
    if (ids.length === 0) return new Map();
    const rows = (await this.dataSource.query(
      `SELECT id, code, statement FROM institutional_objectives WHERE id IN (${marks(ids)})`,
      ids,
    )) as Array<{ id: number | string; code: string; statement: string }>;
    return new Map(rows.map((r) => [num(r.id), `${r.code} · ${r.statement}`]));
  }

  private async loadValueLabels(ids: number[]): Promise<Map<number, string>> {
    if (ids.length === 0) return new Map();
    const rows = (await this.dataSource.query(
      `SELECT id, code, value FROM control_list_values WHERE id IN (${marks(ids)})`,
      ids,
    )) as Array<{ id: number | string; code: string; value: string }>;
    return new Map(rows.map((r) => [num(r.id), r.value]));
  }

  private async loadPersonNames(
    carnets: string[],
  ): Promise<Map<string, string>> {
    if (carnets.length === 0) return new Map();
    const rows = (await this.dataSource.query(
      `SELECT carnet, first_name, last_name FROM alliance_user_staff WHERE carnet IN (${marks(carnets)})`,
      carnets,
    )) as Array<{
      carnet: string;
      first_name: string | null;
      last_name: string | null;
    }>;
    return new Map(
      rows.map((r) => [
        String(r.carnet),
        personName(r.first_name, r.last_name) || String(r.carnet),
      ]),
    );
  }

  /** K10: a projection of the org year view (P-9, D-KPI-11). */
  async getUnits(year: number): Promise<KpiUnitOption[]> {
    const view = await this.orgStructure.getYearView(year);
    return view.map((row) => ({
      id: row.id,
      code: row.code,
      name: row.version.name,
      acronym: row.version.acronym,
      level: row.version.levelName,
      levelCode: row.version.levelCode,
      parentId: row.version.parentId,
    }));
  }

  /** R-KPI-017: the deadline text of a portfolio-year, `null` when none is saved. */
  async getReportingDeadline(
    portfolioId: number,
    year: number,
  ): Promise<string | null> {
    const rows = (await this.dataSource.query(
      `SELECT reporting_deadline FROM institutional_kpi_year_settings
        WHERE portfolio_id = ? AND year = ?`,
      [portfolioId, year],
    )) as Array<{ reporting_deadline: string | null }>;
    return rows[0]?.reporting_deadline ?? null;
  }

  // ------------------------------------------------------------------ loading

  private async requirePortfolio(portfolioId: number): Promise<PortfolioRange> {
    const rows = (await this.dataSource.query(
      'SELECT id, start_year, end_year FROM portfolios WHERE id = ?',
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
    if (
      !Number.isInteger(year) ||
      year < range.start_year ||
      year > range.end_year
    ) {
      throw invalidFields([
        {
          field: 'year',
          rule: 'out_of_range',
          message: `year must be between ${range.start_year} and ${range.end_year}`,
        },
      ]);
    }
  }

  /**
   * Every KPI year of a portfolio-year (or one by id) with its people, units,
   * labels, completeness and last update: one query per table, whatever the
   * row count. The seam counts are attached by the callers that need them.
   */
  private async loadYear(
    scope: { portfolioId: number; year: number } | { kpiYearId: number },
  ): Promise<{ details: KpiYearDetail[]; indicatorCount: number }> {
    const [where, params] =
      'kpiYearId' in scope
        ? ['y.id = ?', [scope.kpiYearId]]
        : [
            'y.portfolio_id = ? AND y.year = ?',
            [scope.portfolioId, scope.year],
          ];

    const rows = (await this.dataSource.query(
      `SELECT y.id, y.kpi_id, y.portfolio_id, y.year, y.indicator_element_id,
              y.objective_id, y.statement, y.calculation_method,
              y.unit_value_id, y.direction_value_id, y.frequency_value_id,
              y.level_value_id, y.baseline, y.target_value, y.previous_target,
              y.target_mode, y.present_to_smt, y.joint_reporting,
              y.data_source, y.evidence, y.comments, y.readiness,
              y.legacy_owner_text, y.row_version, y.created_at, y.updated_at,
              k.code AS code, k.number AS number,
              o.code AS objective_code, o.statement AS objective_statement,
              CONCAT_WS(' ', u.first_name, u.last_name) AS updated_by_name
         FROM institutional_kpi_years y
         JOIN institutional_kpis k ON k.id = y.kpi_id
         LEFT JOIN institutional_objectives o ON o.id = y.objective_id
         LEFT JOIN sec_users u ON u.sec_user_id = COALESCE(y.updated_by, y.created_by)
        WHERE ${where}
        ORDER BY k.number`,
      params,
    )) as YearRawRow[];
    if (rows.length === 0) {
      // An empty year still reports the portfolio's indicators (cards: "j without KPIs").
      const empty =
        'portfolioId' in scope
          ? await this.loadElements(scope.portfolioId)
          : new Map<number, ElementInfo>();
      return { details: [], indicatorCount: this.indicatorsIn(empty) };
    }

    const portfolioId = num(rows[0].portfolio_id);
    const year = num(rows[0].year);

    const [people, units, elements] = await Promise.all([
      this.dataSource.query(
        `SELECT p.kpi_year_id, p.role, p.staff_carnet,
                s.first_name, s.last_name, s.email, s.is_active
           FROM institutional_kpi_year_people p
           JOIN institutional_kpi_years y ON y.id = p.kpi_year_id
           JOIN alliance_user_staff s ON s.carnet = p.staff_carnet
          WHERE ${where}
          ORDER BY p.kpi_year_id, p.role, p.position`,
        params,
      ) as Promise<PersonRawRow[]>,
      this.dataSource.query(
        `SELECT ku.kpi_year_id, ku.org_unit_id, ku.unit_target
           FROM institutional_kpi_year_units ku
           JOIN institutional_kpi_years y ON y.id = ku.kpi_year_id
          WHERE ${where}
          ORDER BY ku.kpi_year_id, ku.position`,
        params,
      ) as Promise<UnitRawRow[]>,
      this.loadElements(portfolioId),
    ]);

    const valueIds = [
      ...new Set(
        rows.flatMap((r) =>
          [
            r.unit_value_id,
            r.direction_value_id,
            r.frequency_value_id,
            r.level_value_id,
          ]
            .map(numOrNull)
            .filter((id): id is number => id !== null),
        ),
      ),
    ];
    const values = await this.loadValues(valueIds);
    const unitIds = [...new Set(units.map((u) => num(u.org_unit_id)))];
    const structure = await this.loadStructure(year, unitIds);

    const peopleByYear = new Map<number, PersonRawRow[]>();
    for (const p of people) {
      const list = peopleByYear.get(num(p.kpi_year_id)) ?? [];
      list.push(p);
      peopleByYear.set(num(p.kpi_year_id), list);
    }
    const unitsByYear = new Map<number, UnitRawRow[]>();
    for (const u of units) {
      const list = unitsByYear.get(num(u.kpi_year_id)) ?? [];
      list.push(u);
      unitsByYear.set(num(u.kpi_year_id), list);
    }

    const details = rows.map((row) => {
      const id = num(row.id);
      return this.toDetail(row, {
        year,
        people: peopleByYear.get(id) ?? [],
        units: unitsByYear.get(id) ?? [],
        elements,
        values,
        structure,
      });
    });
    details.sort(
      (a, b) =>
        compareCodes(a.indicator.code, b.indicator.code) || a.number - b.number,
    );
    return {
      details,
      indicatorCount: this.indicatorsIn(elements),
    };
  }

  private indicatorsIn(elements: Map<number, ElementInfo>): number {
    return [...elements.values()].filter((e) => e.isIndicator).length;
  }

  private async loadElements(
    portfolioId: number,
  ): Promise<Map<number, ElementInfo>> {
    const rows = (await this.dataSource.query(
      `SELECT e.id, e.parent_id, e.code, e.name, l.is_indicator_level
         FROM framework_elements e
         JOIN framework_levels l ON l.id = e.level_id
        WHERE e.portfolio_id = ?`,
      [portfolioId],
    )) as ElementRawRow[];
    return new Map(
      rows.map((r) => [
        num(r.id),
        {
          id: num(r.id),
          parentId: numOrNull(r.parent_id),
          code: r.code,
          name: r.name,
          isIndicator: flag(r.is_indicator_level),
        },
      ]),
    );
  }

  /** Labels plus typed metadata of every referenced value: two queries in all. */
  private async loadValues(
    valueIds: number[],
  ): Promise<Map<number, KpiValueView>> {
    const result = new Map<number, KpiValueView>();
    if (valueIds.length === 0) return result;
    const [labels, meta] = await Promise.all([
      this.dataSource.query(
        `SELECT id, code, value FROM control_list_values WHERE id IN (${marks(valueIds)})`,
        valueIds,
      ) as Promise<Array<{ id: number | string; code: string; value: string }>>,
      this.controlLists.forValueIds(valueIds),
    ]);
    for (const row of labels) {
      const id = num(row.id);
      const found = meta.get(id);
      result.set(id, {
        id,
        listKey: found?.listKey ?? '',
        code: row.code,
        label: row.value,
        isActive: found?.isActive ?? true,
        metadata: found?.metadata ?? {},
      });
    }
    return result;
  }

  /**
   * The units of the KPI year's structure (one year-view read) and, for stored
   * units outside it, their last known name (one more query, only when needed).
   */
  private async loadStructure(
    year: number,
    unitIds: number[],
  ): Promise<{
    inYear: Map<number, UnitName>;
    outside: Map<number, UnitName>;
  }> {
    const inYear = new Map<number, UnitName>();
    const outside = new Map<number, UnitName>();
    if (unitIds.length === 0) return { inYear, outside };
    const view = await this.orgStructure.getYearView(year);
    for (const row of view) {
      inYear.set(row.id, {
        code: row.code,
        name: row.version.name,
        acronym: row.version.acronym,
      });
    }
    const missing = unitIds.filter((id) => !inYear.has(id));
    if (missing.length > 0) {
      const names = (await this.dataSource.query(
        `SELECT u.id, u.code, v.name, v.acronym
           FROM org_units u
           LEFT JOIN org_unit_versions v
                  ON v.org_unit_id = u.id
                 AND v.valid_from_year = (
                       SELECT MAX(x.valid_from_year) FROM org_unit_versions x
                        WHERE x.org_unit_id = u.id)
          WHERE u.id IN (${marks(missing)})`,
        missing,
      )) as Array<{
        id: number | string;
        code: string;
        name: string | null;
        acronym: string | null;
      }>;
      for (const row of names) {
        outside.set(num(row.id), {
          code: row.code,
          name: row.name ?? row.code,
          acronym: row.acronym ?? null,
        });
      }
    }
    return { inYear, outside };
  }

  private async attachSeam(details: KpiYearDetail[]): Promise<void> {
    if (details.length === 0) return;
    const counts = await this.reportCounts.countByKpiYearIds(
      details.map((d) => d.id),
    );
    for (const detail of details) {
      detail.reports = counts[detail.id]?.reports ?? 0;
      detail.sharedContributions = counts[detail.id]?.sharedContributions ?? 0;
    }
  }

  // ------------------------------------------------------------------ mapping

  private toDetail(
    row: YearRawRow,
    ctx: {
      year: number;
      people: PersonRawRow[];
      units: UnitRawRow[];
      elements: Map<number, ElementInfo>;
      values: Map<number, KpiValueView>;
      structure: {
        inYear: Map<number, UnitName>;
        outside: Map<number, UnitName>;
      };
    },
  ): KpiYearDetail {
    const value = (id: number | string | null): KpiValueView | null => {
      const n = numOrNull(id);
      return n === null ? null : (ctx.values.get(n) ?? null);
    };
    const person = (p: PersonRawRow): KpiPersonView => ({
      carnet: p.staff_carnet,
      name: personName(p.first_name, p.last_name),
      email: p.email ?? null,
      isActive: flag(p.is_active),
    });
    const owners = ctx.people
      .filter((p) => p.role === KpiPersonRole.OWNER)
      .map(person);
    const custodians = ctx.people
      .filter((p) => p.role === KpiPersonRole.CUSTODIAN)
      .map(person);
    const units: KpiUnitView[] = ctx.units.map((u) => {
      const id = num(u.org_unit_id);
      const inYear = ctx.structure.inYear.get(id);
      const known = inYear ?? ctx.structure.outside.get(id);
      return {
        orgUnitId: id,
        code: known?.code ?? null,
        name: known?.name ?? `Unit ${id}`,
        acronym: known?.acronym ?? null,
        inYearStructure: inYear !== undefined,
        unitTarget: numOrNull(u.unit_target),
      };
    });

    const targetMode = row.target_mode;
    const presentToSmt = boolOrNull(row.present_to_smt);
    const state: KpiCompletenessState = {
      unitValueId: numOrNull(row.unit_value_id),
      directionValueId: numOrNull(row.direction_value_id),
      frequencyValueId: numOrNull(row.frequency_value_id),
      levelValueId: numOrNull(row.level_value_id),
      targetValue: numOrNull(row.target_value),
      targetMode,
      presentToSmt,
      units: units.map((u) => ({
        orgUnitId: u.orgUnitId,
        unitTarget: u.unitTarget,
      })),
      objectiveId: numOrNull(row.objective_id),
      baseline: row.baseline,
      ownerCount: owners.length,
      custodianCount: custodians.length,
      unitsOutsideStructure: units
        .filter((u) => !u.inYearStructure)
        .map((u) => u.orgUnitId),
    };
    const nameOf = (orgUnitId: number | undefined): string =>
      units.find((u) => u.orgUnitId === orgUnitId)?.name ?? `unit ${orgUnitId}`;
    const completeness = this.rules
      .completeness(state)
      .map((item) => this.labelOf(item, ctx.year, nameOf));

    return {
      id: num(row.id),
      kpiId: num(row.kpi_id),
      code: row.code,
      number: num(row.number),
      portfolioId: num(row.portfolio_id),
      year: ctx.year,
      indicator: this.indicatorOf(num(row.indicator_element_id), ctx.elements),
      objective: this.objectiveOf(row),
      statement: row.statement,
      calculationMethod: row.calculation_method,
      unit: value(row.unit_value_id),
      direction: value(row.direction_value_id),
      frequency: value(row.frequency_value_id),
      level: value(row.level_value_id),
      baseline: row.baseline,
      targetValue: numOrNull(row.target_value),
      previousTarget: numOrNull(row.previous_target),
      targetMode,
      presentToSmt,
      jointReporting: flag(row.joint_reporting),
      dataSource: row.data_source,
      evidence: row.evidence,
      comments: row.comments,
      readiness: row.readiness,
      legacyOwnerText: row.legacy_owner_text,
      owners,
      custodians,
      units,
      completeness,
      rowVersion: num(row.row_version),
      lastUpdated: {
        by:
          row.updated_by_name && row.updated_by_name.trim() !== ''
            ? row.updated_by_name
            : null,
        at: iso(row.updated_at ?? row.created_at),
      },
      reports: 0,
      sharedContributions: 0,
    };
  }

  private toRow(detail: KpiYearDetail): KpiListRow {
    return {
      id: detail.id,
      kpiId: detail.kpiId,
      code: detail.code,
      number: detail.number,
      statement: detail.statement,
      indicator: {
        id: detail.indicator.id,
        code: detail.indicator.code,
        name: detail.indicator.name,
      },
      objective: detail.objective,
      unit: detail.unit,
      level: detail.level,
      targetMode: detail.targetMode,
      targetValue: detail.targetValue,
      presentToSmt: detail.presentToSmt,
      jointReporting: detail.jointReporting,
      owners: detail.owners,
      custodians: detail.custodians,
      units: detail.units,
      completeness: detail.completeness,
    };
  }

  private indicatorOf(
    id: number,
    elements: Map<number, ElementInfo>,
  ): KpiIndicatorView {
    const self = elements.get(id);
    const path: KpiIndicatorView['path'] = [];
    const seen = new Set<number>([id]);
    let parent = self?.parentId ?? null;
    while (parent !== null && !seen.has(parent)) {
      seen.add(parent);
      const ancestor = elements.get(parent);
      if (!ancestor) break;
      path.unshift({
        id: ancestor.id,
        code: ancestor.code,
        name: ancestor.name,
      });
      parent = ancestor.parentId;
    }
    return {
      id,
      code: self?.code ?? '',
      name: self?.name ?? '',
      path,
    };
  }

  private objectiveOf(row: YearRawRow): KpiObjectiveView | null {
    const id = numOrNull(row.objective_id);
    return id === null
      ? null
      : {
          id,
          code: row.objective_code ?? '',
          statement: row.objective_statement ?? '',
        };
  }

  /** The labels of design 5.2 / R-KPI-006 (the target label uses the row's year). */
  private labelOf(
    item: KpiCompletenessItem,
    year: number,
    unitName: (orgUnitId: number | undefined) => string,
  ): string {
    switch (item.key) {
      case 'objective':
        return 'objective';
      case 'unit_of_measure':
        return 'unit of measure';
      case 'baseline':
        return 'baseline';
      case 'target':
        return `${year} target`;
      case 'unit_target':
        return `Target missing for ${item.count} unit(s)`;
      case 'direction':
        return 'direction';
      case 'frequency':
        return 'frequency';
      case 'owner':
        return 'KPI owner';
      case 'custodian':
        return 'KPI custodian';
      case 'level':
        return 'KPI level';
      case 'smt':
        return 'To present to SMT';
      case 'contributing_unit':
        return 'contributing unit';
      case 'unit_not_in_structure':
        return `${unitName(item.orgUnitId)} (not in the ${year} structure)`;
    }
  }
}
