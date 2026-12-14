// @akili-spec institutional-performance/institutional-indicators
import 'reflect-metadata';
import 'dotenv/config';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { TestingModule } from '@nestjs/testing';
import { DataSource } from 'typeorm';
import { CreateKpiDto } from '../src/domain/entities/institutional-kpis/dto/create-kpi.dto';
import { UpdateKpiDto } from '../src/domain/entities/institutional-kpis/dto/update-kpi.dto';
import { KpiYearStatus } from '../src/domain/entities/institutional-kpis/institutional-kpis.types';
import { KpiReadService } from '../src/domain/entities/institutional-kpis/kpi-read.service';
import { KpiReportCountRegistry } from '../src/domain/entities/institutional-kpis/kpi-report-count.registry';
import { KpiWriteService } from '../src/domain/entities/institutional-kpis/kpi-write.service';
import {
  createStfDataSource,
  StrategyFrameworkFixtures,
} from './support/strategy-framework-fixtures';
import { OrgFixtures } from './support/org-structure-fixtures';
import {
  bootKpiModule,
  bulkSeedKpis,
  countQueries,
  createKpiWorld,
  deleteKpiRows,
  DIRECTION,
  FREQUENCY,
  KpiWorld,
  LEVEL_STRATEGIC,
  UOM_COUNT,
} from './support/kpi-read-fixtures';

/**
 * T-09: the read side of the KPI module on the real scratch schema (K0, K1,
 * K2, K3, K8, K10, K11; R-KPI-011, 012, 014, 018, 019, 021). KZ-001: every
 * property is asserted on database rows or on the statements the DataSource
 * sent, never on a mocked call sequence.
 *
 * KZ-017, what this file cannot reach: it boots `InstitutionalKpisModule`
 * through the Nest container with `CurrentUserUtil` replaced, not the HTTP
 * stack or `GlobalExceptions` (T-11). The seeded 2026 year does not exist on
 * this scratch schema (the seed migration is a later task), so "returns the
 * seeded 2026 year" is not asserted here. Only `__T10_` portfolios and
 * `__T09_` org rows are written. Jest config: `test/jest-integration.json`.
 */
describe('KPI read service on the scratch schema (T-09)', () => {
  let dataSource: DataSource;
  let fixtures: StrategyFrameworkFixtures;
  let orgFixtures: OrgFixtures;
  let moduleRef: TestingModule;
  let writer: KpiWriteService;
  let reader: KpiReadService;
  let registry: KpiReportCountRegistry;
  let staff: string[] = [];
  // changes/kpi-reporting-year: the scratch KPI.REPORTING_YEAR row as found,
  // restored in afterAll (value AND is_active; re-inserted if it was absent).
  const RY_KEY = 'KPI.REPORTING_YEAR';
  let ryOriginal: { simple_value: string | null; is_active: number } | null =
    null;
  const setReportingYear = async (
    value: string | null,
    active = true,
  ): Promise<void> => {
    await dataSource.query(
      'UPDATE app_config SET simple_value = ?, is_active = ? WHERE `key` = ?',
      [value, active ? 1 : 0, RY_KEY],
    );
  };
  let seam: Record<number, { reports: number; sharedContributions: number }> =
    {};

  beforeAll(async () => {
    dataSource = await createStfDataSource('institutional-kpis-read');
    fixtures = new StrategyFrameworkFixtures(dataSource);
    orgFixtures = new OrgFixtures(dataSource, '__T09_');
    const [ryRow] = (await dataSource.query(
      'SELECT simple_value, is_active FROM app_config WHERE `key` = ?',
      [RY_KEY],
    )) as Array<{ simple_value: string | null; is_active: number }>;
    ryOriginal = ryRow ?? null;
    moduleRef = await bootKpiModule(dataSource);
    writer = moduleRef.get(KpiWriteService, { strict: false });
    reader = moduleRef.get(KpiReadService, { strict: false });
    registry = moduleRef.get(KpiReportCountRegistry, { strict: false });
    registry.register({
      consumerName: 't09-test-provider',
      countByKpiYearIds: async (ids) =>
        Object.fromEntries(
          ids.map((id) => [
            id,
            seam[id] ?? { reports: 0, sharedContributions: 0 },
          ]),
        ),
    });
    const rows = (await dataSource.query(
      'SELECT carnet FROM alliance_user_staff WHERE is_active = 1 ORDER BY carnet LIMIT 3',
    )) as Array<{ carnet: string }>;
    staff = rows.map((r) => r.carnet);
  }, 120000);

  afterEach(() => {
    seam = {};
  });

  afterAll(async () => {
    try {
      if (ryOriginal) {
        await setReportingYear(
          ryOriginal.simple_value,
          ryOriginal.is_active === 1,
        );
      }
      await deleteKpiRows(dataSource, fixtures?.portfolioIds ?? []);
      await orgFixtures?.cleanup();
      await fixtures?.cleanup();
    } finally {
      if (moduleRef) await moduleRef.close();
      if (dataSource?.isInitialized) await dataSource.destroy();
    }
  });

  const dtoOf = <T>(value: Record<string, unknown>) => value as unknown as T;
  const create = (w: KpiWorld, over: Record<string, unknown> = {}) =>
    writer.create(
      dtoOf<CreateKpiDto>({
        portfolioId: w.portfolioId,
        year: 2026,
        indicatorElementId: w.indicatorA,
        statement: 'Statement',
        ...over,
      }),
    );
  const fullKpi = (w: KpiWorld, over: Record<string, unknown> = {}) =>
    create(w, {
      statement: 'Full statement',
      calculationMethod: 'Calculation text',
      unitValueId: UOM_COUNT,
      directionValueId: DIRECTION,
      frequencyValueId: FREQUENCY,
      levelValueId: LEVEL_STRATEGIC,
      baseline: '5',
      targetMode: 'BY_UNIT',
      units: [
        { orgUnitId: 1, unitTarget: 4 },
        { orgUnitId: 2, unitTarget: 3 },
      ],
      presentToSmt: true,
      jointReporting: true,
      dataSource: 'Data source text',
      evidence: 'Evidence text',
      comments: 'Comments text',
      owners: [staff[0], staff[1]],
      custodians: [staff[1]],
      objectiveId: w.objective['2026:IOB-A'],
      ...over,
    });
  /** Full name of sec_user_id 1, the user every write in this file runs as. */
  const writerName = async (): Promise<string> => {
    const [user] = (await dataSource.query(
      'SELECT first_name, last_name FROM sec_users WHERE sec_user_id = 1',
    )) as Array<{ first_name: string | null; last_name: string | null }>;
    return `${user.first_name ?? ''} ${user.last_name ?? ''}`.trim();
  };
  const countOf = async (sql: string, params: unknown[]): Promise<number> =>
    Number(
      (
        (await dataSource.query(sql, params)) as Array<{ n: number | string }>
      )[0].n,
    );

  // --------------------------------------------------------------------- K0

  it('K0: one row per portfolio year with its KPI count, a year with 0 included, and the default year', async () => {
    const w = await createKpiWorld(dataSource, fixtures, 'K0');
    await create(w);
    await create(w, { statement: 'Second' });
    await create(w, { year: 2027, statement: 'In 2027' });
    await setReportingYear('2026');

    const context = await reader.getContext(
      w.portfolioId,
      new Date('2027-06-01T00:00:00Z'),
    );

    expect(context).toEqual({
      currentYear: 2027,
      startYear: 2026,
      endYear: 2030,
      years: [
        { year: 2026, count: 2, phase: 'reporting' },
        { year: 2027, count: 1, phase: 'planning' },
        { year: 2028, count: 0, phase: 'planning' },
        { year: 2029, count: 0, phase: 'planning' },
        { year: 2030, count: 0, phase: 'planning' },
      ],
      defaultYear: 2026,
      reportingYear: 2026,
    });
    expect(
      (await reader.getContext(w.portfolioId, new Date('2040-01-01T00:00:00Z')))
        .defaultYear,
    ).toBe(2026);
    await expect(reader.getContext(999999999)).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('K0: the reporting year is read from app_config on every request, no cache (R-KRY-001, R-KRY-002, R-KRY-003)', async () => {
    const w = await createKpiWorld(dataSource, fixtures, 'K0RY');
    const asOf = new Date('2026-06-01T00:00:00Z');
    const phases = (c: { years: Array<{ phase: string | null }> }) =>
      c.years.map((y) => y.phase);

    await setReportingYear('2027');
    const first = await reader.getContext(w.portfolioId, asOf);
    expect(first.reportingYear).toBe(2027);
    expect(first.defaultYear).toBe(2027);
    expect(phases(first)).toEqual([
      'past',
      'reporting',
      'planning',
      'planning',
      'planning',
    ]);

    await setReportingYear('2028');
    const second = await reader.getContext(w.portfolioId, asOf);
    expect(second.reportingYear).toBe(2028);
    expect(second.defaultYear).toBe(2028);
    expect(second.years[1].phase).toBe('past');
    expect(phases(second)).toEqual([
      'past',
      'past',
      'reporting',
      'planning',
      'planning',
    ]);

    // Out of range: every year past, default back to today's rule.
    await setReportingYear('2031');
    const outside = await reader.getContext(w.portfolioId, asOf);
    expect(phases(outside)).toEqual(Array(5).fill('past'));
    expect(outside.defaultYear).toBe(2026);

    // Deactivated row: unset, today's default, null phases.
    await setReportingYear('2027', false);
    const inactive = await reader.getContext(w.portfolioId, asOf);
    expect(inactive.reportingYear).toBeNull();
    expect(phases(inactive)).toEqual(Array(5).fill(null));
    expect(inactive.defaultYear).toBe(2026);

    // Row deleted: same; re-inserted identically afterwards.
    const [saved] = (await dataSource.query(
      'SELECT * FROM app_config WHERE `key` = ?',
      [RY_KEY],
    )) as Array<Record<string, unknown>>;
    await dataSource.query('DELETE FROM app_config WHERE `key` = ?', [RY_KEY]);
    try {
      const gone = await reader.getContext(w.portfolioId, asOf);
      expect(gone.reportingYear).toBeNull();
      expect(phases(gone)).toEqual(Array(5).fill(null));
      expect(gone.defaultYear).toBe(2026);
    } finally {
      const cols = Object.keys(saved);
      await dataSource.query(
        `INSERT INTO app_config (${cols.map((c) => `\`${c}\``).join(', ')}) VALUES (${cols
          .map(() => '?')
          .join(', ')})`,
        cols.map((c) => saved[c]),
      );
    }
  });

  // --------------------------------------------------------------------- K1

  it('K1: rows, completeness, cards and SMT counts of one year, year-isolated and sorted by indicator code then number', async () => {
    const w = await createKpiWorld(dataSource, fixtures, 'K1');
    const full = await fullKpi(w);
    const minimal = await create(w, {
      statement: 'Minimal',
      indicatorElementId: w.indicatorB,
    });
    const smtOff = await create(w, {
      statement: 'No SMT',
      indicatorElementId: w.indicatorB,
      levelValueId: LEVEL_STRATEGIC,
      presentToSmt: false,
    });
    await create(w, {
      year: 2027,
      statement: 'Other year',
      indicatorElementId: w.indicatorC,
    });
    await writer.setReportingDeadline(w.portfolioId, 2026, 'Jan 31');

    const list = await reader.getYearList(w.portfolioId, 2026);

    // Year isolation and the natural order of the indicator codes (1.2 before 1.10).
    expect(list.rows.map((r) => r.code)).toEqual([
      full.code,
      minimal.code,
      smtOff.code,
    ]);
    expect(list.rows.map((r) => r.indicator.code)).toEqual([
      '1.2',
      '1.10',
      '1.10',
    ]);
    expect(list.year).toBe(2026);
    expect(list.deadline).toBe('Jan 31');
    expect(list.rows[0].completeness).toEqual([]);
    expect(list.rows[1].completeness).toEqual([
      'objective',
      'unit of measure',
      'baseline',
      '2026 target',
      'direction',
      'frequency',
      'KPI owner',
      'KPI custodian',
      'KPI level',
      'To present to SMT',
      'contributing unit',
    ]);
    expect(list.rows[2].completeness).toEqual([
      'objective',
      'unit of measure',
      'baseline',
      '2026 target',
      'direction',
      'frequency',
      'KPI owner',
      'KPI custodian',
      'contributing unit',
    ]);
    expect(list.cards).toEqual({
      kpisDefined: {
        count: 3,
        indicatorsWithKpis: 2,
        indicatorsWithoutKpis: 2,
      },
      kpisToSmt: { count: 1, indicatorsWithKpisNoneSelected: 1 },
      requiredDataMissing: { itemCount: 20, kpisAffected: 2 },
    });
    expect(
      list.indicatorSmt.sort((a, b) => a.indicatorId - b.indicatorId),
    ).toEqual(
      [
        { indicatorId: w.indicatorA, smtCount: 1 },
        { indicatorId: w.indicatorB, smtCount: 0 },
      ].sort((a, b) => a.indicatorId - b.indicatorId),
    );
    expect(list.rows[0]).toMatchObject({
      targetMode: 'BY_UNIT',
      targetValue: 7,
      presentToSmt: true,
      jointReporting: true,
      level: { id: LEVEL_STRATEGIC, label: expect.any(String) },
    });
    expect(list.rows[0].owners.map((p) => p.carnet)).toEqual([
      staff[0],
      staff[1],
    ]);
    expect(list.rows[0].units).toEqual([
      expect.objectContaining({
        orgUnitId: 1,
        unitTarget: 4,
        inYearStructure: true,
      }),
      expect.objectContaining({
        orgUnitId: 2,
        unitTarget: 3,
        inYearStructure: true,
      }),
    ]);

    // R-KPI-018: a 2027 view shows only its own row, and the empty year is [].
    expect((await reader.getYearList(w.portfolioId, 2027)).rows).toHaveLength(
      1,
    );
    const empty = await reader.getYearList(w.portfolioId, 2029);
    expect(empty.rows).toEqual([]);
    expect(empty.deadline).toBeNull();
    expect(empty.cards.kpisDefined).toEqual({
      count: 0,
      indicatorsWithKpis: 0,
      indicatorsWithoutKpis: 4,
    });
  });

  it('K1: rejects a year outside the portfolio range (400) and an unknown portfolio (404)', async () => {
    const w = await createKpiWorld(dataSource, fixtures, 'K1-ERR');

    await expect(
      reader.getYearList(w.portfolioId, 2031),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      reader.getYearList(w.portfolioId, 2025),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(reader.getYearList(999999999, 2026)).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('K1: cards count the whole year, not a page (30 rows)', async () => {
    const w = await createKpiWorld(dataSource, fixtures, 'K1-30');
    await bulkSeedKpis(dataSource, w, 2026, 30, 1, staff[0]);

    const list = await reader.getYearList(w.portfolioId, 2026);

    // Seeded by number n: indicator A for n % 3 = 0, B for 1, C for 2 (D has no KPI);
    // present_to_smt = 1 for 7 (B), 14 (C), 28 (B) and not 21 (A, multiple of 3);
    // every row lacks only its objective, so 30 missing items in 30 rows.
    expect(list.rows).toHaveLength(30);
    expect(list.cards).toEqual({
      kpisDefined: {
        count: 30,
        indicatorsWithKpis: 3,
        indicatorsWithoutKpis: 1,
      },
      kpisToSmt: { count: 3, indicatorsWithKpisNoneSelected: 1 },
      requiredDataMissing: { itemCount: 30, kpisAffected: 30 },
    });
  });

  it('K1: costs the same number of SQL statements for 3 rows and for 300 (no N+1)', async () => {
    const small = await createKpiWorld(dataSource, fixtures, 'RT-3');
    await bulkSeedKpis(dataSource, small, 2026, 3, 1, staff[0]);
    const large = await createKpiWorld(dataSource, fixtures, 'RT-300');
    await bulkSeedKpis(dataSource, large, 2026, 300, 1, staff[0]);

    const counted = async (portfolioId: number) => {
      const probe = countQueries(dataSource);
      const list = await reader.getYearList(portfolioId, 2026);
      return { statements: probe.stop(), rows: list.rows.length };
    };
    const a = await counted(small.portfolioId);
    const b = await counted(large.portfolioId);

    expect(a.rows).toBe(3);
    expect(b.rows).toBe(300);
    expect(b.statements.length).toBe(a.statements.length);
    expect(b.statements.length).toBeLessThanOrEqual(14);
    console.log(
      `[T-09] K1 statements: 3 rows -> ${a.statements.length}, 300 rows -> ${b.statements.length}`,
    );
  });

  // --------------------------------------------------------------------- K2

  it('K2: the detail has every field, the people with name, email and activity, units with name, structure flag and target, values with metadata, previous target, version, last update and the seam counts', async () => {
    const w = await createKpiWorld(dataSource, fixtures, 'K2');
    const kpi = await fullKpi(w);
    await dataSource.query(
      "UPDATE institutional_kpi_years SET readiness = 'Ready text', legacy_owner_text = 'Legacy text', previous_target = 5.25 WHERE id = ?",
      [kpi.kpiYearId],
    );
    seam[kpi.kpiYearId] = { reports: 3, sharedContributions: 2 };
    const staffRows = (await dataSource.query(
      'SELECT carnet, first_name, last_name, email FROM alliance_user_staff WHERE carnet IN (?, ?)',
      [staff[0], staff[1]],
    )) as Array<{
      carnet: string;
      first_name: string | null;
      last_name: string | null;
      email: string | null;
    }>;
    const person = (carnet: string) => {
      const r = staffRows.find((s) => s.carnet === carnet);
      return {
        carnet,
        name: `${r.first_name ?? ''} ${r.last_name ?? ''}`.trim(),
        email: r.email,
        isActive: true,
      };
    };

    const detail = await reader.getDetail(kpi.kpiYearId);

    expect(detail).toMatchObject({
      id: kpi.kpiYearId,
      kpiId: kpi.kpiId,
      code: kpi.code,
      year: 2026,
      portfolioId: w.portfolioId,
      statement: 'Full statement',
      calculationMethod: 'Calculation text',
      baseline: '5',
      targetMode: 'BY_UNIT',
      targetValue: 7,
      previousTarget: 5.25,
      presentToSmt: true,
      jointReporting: true,
      dataSource: 'Data source text',
      evidence: 'Evidence text',
      comments: 'Comments text',
      readiness: 'Ready text',
      legacyOwnerText: 'Legacy text',
      rowVersion: 1,
      reports: 3,
      sharedContributions: 2,
      completeness: [],
      objective: { id: w.objective['2026:IOB-A'], code: 'IOB-A' },
      indicator: {
        id: w.indicatorA,
        code: '1.2',
        path: [expect.objectContaining({ code: '1' })],
      },
      unit: { id: UOM_COUNT, listKey: 'kpi.unit_of_measure' },
      direction: { id: DIRECTION, listKey: 'kpi.direction' },
      frequency: { id: FREQUENCY, listKey: 'kpi.measurement_frequency' },
      level: { id: LEVEL_STRATEGIC, listKey: 'kpi.level' },
    });
    expect(Object.keys(detail.unit.metadata).length).toBeGreaterThan(0);
    expect(detail.level.metadata).toHaveProperty('allows_smt', true);
    expect(detail.owners).toEqual([person(staff[0]), person(staff[1])]);
    expect(detail.custodians).toEqual([person(staff[1])]);
    expect(detail.units).toEqual([
      expect.objectContaining({
        orgUnitId: 1,
        unitTarget: 4,
        inYearStructure: true,
      }),
      expect.objectContaining({
        orgUnitId: 2,
        unitTarget: 3,
        inYearStructure: true,
      }),
    ]);
    expect(detail.units[0].name).not.toBe('Unit 1');
    expect(detail.lastUpdated.at).not.toBeNull();
    // The writer was sec_user_id 1 (the test CurrentUserUtil): the name is read from sec_users.
    expect(detail.lastUpdated.by).toBe(await writerName());

    await expect(reader.getDetail(999999999)).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('K2: a stored unit outside the year structure and an inactive person are flagged and counted as missing (R-KPI-011, R-KPI-012)', async () => {
    const w = await createKpiWorld(dataSource, fixtures, 'K2-OUT');
    const kpi = await create(w, {
      statement: 'Has stored extras',
      objectiveId: w.objective['2026:IOB-A'],
    });
    const gone = await orgFixtures.unit('GONE', [
      { from: 2028, to: null, name: 'Future only unit', acronym: 'FOU' },
    ]);
    const inactive = await orgFixtures.staff('OLD', 'Old', 'Hand', false);
    await dataSource.query(
      `INSERT INTO institutional_kpi_year_units (kpi_year_id, org_unit_id, unit_target, position, created_at, is_active)
       VALUES (?, 1, NULL, 0, NOW(), 1), (?, ?, NULL, 1, NOW(), 1)`,
      [kpi.kpiYearId, kpi.kpiYearId, gone],
    );
    await dataSource.query(
      `INSERT INTO institutional_kpi_year_people (kpi_year_id, role, staff_carnet, position, created_at, is_active)
       VALUES (?, 'OWNER', ?, 0, NOW(), 1)`,
      [kpi.kpiYearId, inactive],
    );

    const detail = await reader.getDetail(kpi.kpiYearId);

    expect(detail.units).toEqual([
      expect.objectContaining({ orgUnitId: 1, inYearStructure: true }),
      expect.objectContaining({
        orgUnitId: gone,
        inYearStructure: false,
        name: 'Future only unit',
        acronym: 'FOU',
      }),
    ]);
    expect(detail.owners).toEqual([
      expect.objectContaining({
        carnet: inactive,
        isActive: false,
        name: 'Old Hand',
      }),
    ]);
    expect(detail.completeness).toContain(
      'Future only unit (not in the 2026 structure)',
    );
    expect(detail.completeness).not.toContain('KPI owner');
    expect(detail.completeness).toContain('KPI custodian');
  });

  // --------------------------------------------------------------------- K3

  it('K3: previews the next code from the portfolio maximum, never reserving it', async () => {
    const w = await createKpiWorld(dataSource, fixtures, 'K3');
    expect(await reader.getNextCode(w.portfolioId)).toEqual({
      code: 'KPI-001',
    });
    await create(w);
    await create(w, { statement: 'Second' });

    expect(await reader.getNextCode(w.portfolioId)).toEqual({
      code: 'KPI-003',
    });
    expect(await reader.getNextCode(w.portfolioId)).toEqual({
      code: 'KPI-003',
    });
    expect(
      await countOf(
        'SELECT COUNT(*) AS n FROM institutional_kpis WHERE portfolio_id = ?',
        [w.portfolioId],
      ),
    ).toBe(2);
    await expect(reader.getNextCode(999999999)).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  // --------------------------------------------------------------------- K8

  it('K8: the year History keeps a KPI deleted in the year with its snapshot, the deadline row and the code entry, newest first, filtered by KPI', async () => {
    const w = await createKpiWorld(dataSource, fixtures, 'K8');
    const doomed = await fullKpi(w, { statement: 'Doomed KPI' });
    const kept = await create(w, { statement: 'Kept KPI' });
    await create(w, { year: 2027, statement: 'Other year' });
    await writer.update(
      doomed.kpiYearId,
      dtoOf<UpdateKpiDto>({ rowVersion: 1, statement: 'Doomed KPI v2' }),
    );
    await writer.setReportingDeadline(w.portfolioId, 2026, 'Jan 31');
    await writer.delete(doomed.kpiYearId, 2);

    // The KPI year is gone from the live tables, the identity stays.
    expect(
      await countOf(
        'SELECT COUNT(*) AS n FROM institutional_kpi_years WHERE kpi_id = ?',
        [doomed.kpiId],
      ),
    ).toBe(0);

    const history = await reader.getHistory(w.portfolioId, 2026);
    const writerNameValue = await writerName();

    expect(history.map((e) => [e.action, e.code])).toEqual([
      ['delete', doomed.code],
      ['deadline', null],
      ['update', doomed.code],
      ['create', kept.code],
      ['create', doomed.code],
    ]);
    const del = history[0];
    expect(del.kpiId).toBe(doomed.kpiId);
    expect(history.every((e) => e.by === writerNameValue)).toBe(true);
    expect(del.changes.statement).toEqual({ old: 'Doomed KPI v2', new: null });
    expect(del.changes.owners).toEqual({
      old: [staff[0], staff[1]],
      new: null,
    });
    expect(history[1]).toMatchObject({
      kpiId: null,
      changes: { reportingDeadline: { old: null, new: 'Jan 31' } },
    });
    // The create entry carries the code entry exactly as stored.
    const created = history[4];
    expect(created.changes.code).toEqual({ old: null, new: doomed.code });
    expect(created.at).toMatch(/^\d{4}-\d{2}-\d{2}T/);

    const narrowed = await reader.getHistory(w.portfolioId, 2026, doomed.kpiId);
    expect(narrowed.map((e) => e.action)).toEqual([
      'delete',
      'update',
      'create',
    ]);
    // Year isolation: the 2027 create is not in 2026.
    expect(
      (await reader.getHistory(w.portfolioId, 2027)).map((e) => e.action),
    ).toEqual(['create']);
    await expect(reader.getHistory(w.portfolioId, 2031)).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it('K8: the Created entry names every id (labels, never ids) and leaves the stored log untouched (R-KPI-014)', async () => {
    const w = await createKpiWorld(dataSource, fixtures, 'K8L');
    const made = await fullKpi(w, { statement: 'Labelled KPI' });

    const [entry] = await reader.getHistory(w.portfolioId, 2026, made.kpiId);
    // Expected labels come from the K11 read, a separate path from the log.
    const detail = (await reader.readYear(w.portfolioId, 2026)).find(
      (d) => d.kpiId === made.kpiId,
    );
    const unitLabel = (u: { acronym: string | null; name: string }) =>
      u.acronym ? `${u.acronym} · ${u.name}` : u.name;

    expect(entry.action).toBe('create');
    expect(entry.display.indicatorElementId.new).toBe(
      `${detail.indicator.code} · ${detail.indicator.name}`,
    );
    expect(entry.display.objectiveId.new).toBe(
      `${detail.objective.code} · ${detail.objective.statement}`,
    );
    expect(entry.display.unitValueId.new).toBe('Count');
    expect(entry.display.directionValueId.new).toBe(detail.direction.label);
    expect(entry.display.frequencyValueId.new).toBe(detail.frequency.label);
    expect(entry.display.levelValueId.new).toBe(detail.level.label);
    expect(entry.display.targetMode.new).toBe('Targets by unit');
    expect(entry.display.units.new).toBe(
      detail.units.map(unitLabel).join(', '),
    );
    expect(entry.display.unitTargets.new).toBe(
      detail.units
        .map((u) => `${u.acronym || u.name}: ${u.unitTarget}`)
        .join(', '),
    );
    expect(entry.display.owners.new).toBe(
      detail.owners.map((o) => o.name).join(', '),
    );
    expect(entry.display.custodians.new).toBe(
      detail.custodians.map((o) => o.name).join(', '),
    );
    for (const side of Object.values(entry.display)) {
      expect(side.new ?? '').not.toMatch(/^\d+$|removed/);
    }
    // The log still holds ids.
    expect(entry.changes.indicatorElementId.new).toBe(w.indicatorA);
    expect(entry.changes.unitValueId.new).toBe(UOM_COUNT);
  });

  // ---------------------------------------------------------------- K10, K11

  it('K10: projects the org year view (id, code, name, acronym, level, parent)', async () => {
    const units = await reader.getUnits(2026);

    expect(units.length).toBeGreaterThan(100);
    const one = units.find((u) => u.id === 1);
    expect(one).toBeDefined();
    const row = (
      (await dataSource.query(
        `SELECT code FROM org_units WHERE id = 1`,
      )) as Array<{ code: string }>
    )[0];
    expect(one.code).toBe(row.code);
    expect(one.name).toEqual(expect.any(String));
    expect(Object.keys(one).sort()).toEqual(
      [
        'acronym',
        'code',
        'id',
        'level',
        'levelCode',
        'name',
        'parentId',
      ].sort(),
    );
    await expect(reader.getUnits(1999)).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it('K11: returns every KPI year of the year with the seam counts, and [] for a year with none', async () => {
    const w = await createKpiWorld(dataSource, fixtures, 'K11');
    const a = await fullKpi(w);
    const b = await create(w, { statement: 'Second' });
    seam[b.kpiYearId] = { reports: 1, sharedContributions: 0 };

    const all = await reader.readYear(w.portfolioId, 2026);

    expect(all.map((d) => [d.id, d.reports, d.sharedContributions])).toEqual([
      [a.kpiYearId, 0, 0],
      [b.kpiYearId, 1, 0],
    ]);
    expect(all[0].completeness).toEqual([]);
    expect(all[0].owners).toHaveLength(2);
    expect(await reader.readYear(w.portfolioId, 2029)).toEqual([]);
    await expect(reader.readYear(999999999, 2026)).rejects.toBeInstanceOf(
      NotFoundException,
    );
    await expect(reader.readYear(w.portfolioId, 2040)).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it('K2 equals the same row of K11 (one projection, no divergence)', async () => {
    const w = await createKpiWorld(dataSource, fixtures, 'K2-K11');
    const kpi = await fullKpi(w);
    seam[kpi.kpiYearId] = { reports: 2, sharedContributions: 1 };

    const detail = await reader.getDetail(kpi.kpiYearId);
    const [fromYear] = await reader.readYear(w.portfolioId, 2026);

    expect(detail).toEqual(fromYear);
  });

  it('reads the reporting deadline of a portfolio-year', async () => {
    const w = await createKpiWorld(dataSource, fixtures, 'DL');
    expect(await reader.getReportingDeadline(w.portfolioId, 2026)).toBeNull();
    await writer.setReportingDeadline(w.portfolioId, 2026, 'Feb 28');
    expect(await reader.getReportingDeadline(w.portfolioId, 2026)).toBe(
      'Feb 28',
    );
    expect(await reader.getReportingDeadline(w.portfolioId, 2027)).toBeNull();
  });

  it('R-RPT-001 / R-RPT-003: K1, K2 and K11 carry the stored status; the K1 status filter narrows the rows and leaves the cards and the SMT count at the whole year', async () => {
    const w = await createKpiWorld(dataSource, fixtures, 'STATUS');
    const published = await fullKpi(w);
    const draft = await create(w, { statement: 'Still a draft' });
    await writer.publish(published.kpiYearId, 1);
    // By SELECT: the stored column, not what the write returned.
    const stored = (await dataSource.query(
      'SELECT id, status FROM institutional_kpi_years WHERE portfolio_id = ? ORDER BY id',
      [w.portfolioId],
    )) as Array<{ id: number; status: string }>;
    expect(stored.map((r) => [Number(r.id), r.status])).toEqual([
      [published.kpiYearId, 'PUBLISHED'],
      [draft.kpiYearId, 'DRAFT'],
    ]);

    const all = await reader.getYearList(w.portfolioId, 2026);
    expect(all.rows.map((r) => [r.id, r.status])).toEqual([
      [published.kpiYearId, 'PUBLISHED'],
      [draft.kpiYearId, 'DRAFT'],
    ]);
    const onlyPublished = await reader.getYearList(
      w.portfolioId,
      2026,
      KpiYearStatus.PUBLISHED,
    );
    const onlyDraft = await reader.getYearList(
      w.portfolioId,
      2026,
      KpiYearStatus.DRAFT,
    );
    expect(onlyPublished.rows.map((r) => r.id)).toEqual([published.kpiYearId]);
    expect(onlyDraft.rows.map((r) => r.id)).toEqual([draft.kpiYearId]);
    expect(onlyPublished.cards).toEqual(all.cards);
    expect(onlyPublished.cards.kpisDefined.count).toBe(2);
    expect(onlyPublished.indicatorSmt).toEqual(all.indicatorSmt);

    expect((await reader.getDetail(published.kpiYearId)).status).toBe(
      'PUBLISHED',
    );
    const k11 = await reader.readYear(w.portfolioId, 2026);
    expect(k11.map((d) => [d.id, d.status])).toEqual([
      [published.kpiYearId, 'PUBLISHED'],
      [draft.kpiYearId, 'DRAFT'],
    ]);
  });
});
