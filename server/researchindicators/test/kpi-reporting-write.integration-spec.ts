// @akili-spec institutional-performance/kpi-reporting
import 'reflect-metadata';
import 'dotenv/config';
import { Global, HttpException, Module } from '@nestjs/common';
import { ConflictException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DataSource, EntityManager } from 'typeorm';
import { ControlListMetadataService } from '../src/domain/entities/control-lists/control-list-metadata.service';
import { UpdateKpiDto } from '../src/domain/entities/institutional-kpis/dto/update-kpi.dto';
import { KpiWriteService } from '../src/domain/entities/institutional-kpis/kpi-write.service';
import { KpiTargetMode } from '../src/domain/entities/institutional-kpis/institutional-kpis.types';
import { KpiReportCalculator } from '../src/domain/entities/kpi-reporting/kpi-report.calculator';
import { KpiReportCountRegistry } from '../src/domain/entities/institutional-kpis/kpi-report-count.registry';
import { KpiReportHistory } from '../src/domain/entities/kpi-reporting/entities/kpi-report-history.entity';
import { KpiSharedContributionUnit } from '../src/domain/entities/kpi-reporting/entities/kpi-shared-contribution-unit.entity';
import { KpiReportingModule } from '../src/domain/entities/kpi-reporting/kpi-reporting.module';
import { ReportWriteService } from '../src/domain/entities/kpi-reporting/report-write.service';
import { SecRolesEnum } from '../src/domain/shared/enum/sec_role.enum';
import { RequestUser } from '../src/domain/shared/global-dto/request-with-user.dto';
import { SetUpInterceptor } from '../src/domain/shared/Interceptors/setup.interceptor';
import { CurrentUserUtil } from '../src/domain/shared/utils/current-user.util';
import { OrgFixtures } from './support/org-structure-fixtures';
import {
  createStfDataSource,
  StrategyFrameworkFixtures,
} from './support/strategy-framework-fixtures';

/**
 * kpi-reporting T-06: the write pipeline (save draft, submit, reopen, admin
 * edit, history) on the REAL local scratch MySQL (`ARI_TEST_MYSQL_*`, refused
 * unless local). DC-2, DC-3, DC-8; KZ-001: assertions are on rows read back
 * with SELECT and on what the service returns, never on call sequences.
 *
 * KZ-017, what this file cannot reach:
 *  - there is no controller yet, so a "403" / "409" here is the exception the
 *    service throws; the HTTP statuses, `HumanCredentialGuard` and the
 *    exception filter are proven by T-10;
 *  - the caller is a `RequestUser` literal; `JwtMiddleware`, profile
 *    simulation (`request.user` swapped for the target) and machine tokens are
 *    not exercised;
 *  - increments I3 and I4 (evidence, STAR) do not exist; I2 (shared
 *    contributions, T-17) is covered at the end of this file, without the
 *    reciprocal warning (T-18) or the read of entries (T-18);
 *  - the joint-off test runs child 4's real `KpiWriteService`: the refusal
 *    is asserted on the Published KPI-year; the final success is asserted on
 *    the same year turned Draft by SQL (see the comment in that test).
 *
 * Isolation (T-02 forward pointer): this suite creates its OWN portfolio,
 * KPIs, KPI-years, org units, staff and users (prefix `__KR6_`, sec_users
 * 9_106_000_xxx) and deletes exactly those ids in `afterAll`. It never reads
 * `ORDER BY id LIMIT 2` KPI-years, so it cannot collide with the T-02 schema
 * suite's own cleanup. The one shared row is `KPI.REPORTING_OPEN`: saved in
 * `beforeAll`, set per test, restored in `afterAll` (value AND is_active).
 * `KPI.REPORTING_YEAR` is only read.
 *
 * Overlap proof for the concurrency test (disqualifier): a barrier on the
 * first read made INSIDE the transaction after the lock
 * (`ControlListMetadataService.forValueIds`). The transaction that reaches it
 * polls `performance_schema.data_lock_waits` until a second transaction is
 * blocked on the `institutional_kpi_years` row lock it holds. If it never sees
 * a waiter, the test fails: two saves awaited one after the other would not.
 */

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const PREFIX = '__KR6_';
/** One evidence link, so a report is submittable (R-RPT-007, I3). */
const LINK = { url: 'https://example.org/evidence' };
const USER_BASE = 9106000000;
const UOM_PERCENT = 1;
const UOM_COUNT = 2;
const UOM_YES_NO = 7;

type Row = Record<string, any>;

describe('ReportWriteService on the scratch schema (kpi-reporting T-06)', () => {
  let dataSource: DataSource;
  let moduleRef: TestingModule;
  let service: ReportWriteService;
  let metadata: ControlListMetadataService;
  let org: OrgFixtures;
  let sf: StrategyFrameworkFixtures;

  let portfolioId: number;
  let indicatorId: number;
  let YEAR: number;
  let unitA: number;
  let unitB: number;
  let unitC: number;
  let unitE: number;
  let unitEnded: number;
  let kpiWrite: KpiWriteService;
  let nextKpiNumber = 1;
  const kpiYearIds: number[] = [];
  const kpiIds: number[] = [];
  const userIds: number[] = [];

  const OPEN_KEY = 'KPI.REPORTING_OPEN';
  let openOriginal: { simple_value: string | null; is_active: number } | null =
    null;

  const user = (suffix: number, roles: number[]): RequestUser => ({
    sec_user_id: USER_BASE + suffix,
    roles,
  });
  const dirA = user(1, [SecRolesEnum.CONTRIBUTOR]);
  const dirB = user(2, [SecRolesEnum.CONTRIBUTOR]);
  const dirC = user(3, [SecRolesEnum.CONTRIBUTOR]);
  const outsider = user(4, [SecRolesEnum.CONTRIBUTOR]);
  const noCarnet = user(5, [SecRolesEnum.CONTRIBUTOR]);
  const odsAdmin = user(6, [SecRolesEnum.ODS_ADMIN]);
  const sysAdmin = user(7, [SecRolesEnum.SYSTEM_ADMIN]);

  const setSwitch = async (value: string): Promise<void> => {
    await dataSource.query(
      'UPDATE app_config SET simple_value = ?, is_active = 1 WHERE `key` = ?',
      [value, OPEN_KEY],
    );
  };
  const restoreSwitch = async (): Promise<void> => {
    if (!openOriginal || !dataSource?.isInitialized) return;
    await dataSource.query(
      'UPDATE app_config SET simple_value = ?, is_active = ? WHERE `key` = ?',
      [openOriginal.simple_value, openOriginal.is_active, OPEN_KEY],
    );
  };

  const secUser = async (
    suffix: number,
    carnet: string | null,
    first: string | null,
    last: string | null,
  ) => {
    const id = USER_BASE + suffix;
    await dataSource.query(
      `INSERT INTO sec_users (sec_user_id, first_name, last_name, email, carnet, created_at)
       VALUES (?, ?, ?, ?, ?, NOW())`,
      [id, first, last, `kr6_${suffix}@example.org`, carnet],
    );
    userIds.push(id);
  };

  /** A KPI-year with its KPI and contributing units, all owned by this suite. */
  const kpiYear = async (
    opts: {
      year?: number;
      status?: 'DRAFT' | 'PUBLISHED';
      uom?: number;
      units?: number[];
      joint?: boolean;
    } = {},
  ): Promise<{ id: number; code: string }> => {
    const number = nextKpiNumber++;
    const code = `KPI-${String(number).padStart(3, '0')}`;
    const kpi = await dataSource.query(
      `INSERT INTO institutional_kpis (portfolio_id, number, code, created_at)
       VALUES (?, ?, ?, NOW())`,
      [portfolioId, number, code],
    );
    kpiIds.push(Number(kpi.insertId));
    const row = await dataSource.query(
      `INSERT INTO institutional_kpi_years
         (kpi_id, portfolio_id, year, indicator_element_id, statement, unit_value_id,
          target_mode, joint_reporting, status, created_at)
       VALUES (?, ?, ?, ?, 'KR6 statement', ?, 'ORGANIZATION', ?, ?, NOW())`,
      [
        Number(kpi.insertId),
        portfolioId,
        opts.year ?? YEAR,
        indicatorId,
        opts.uom ?? UOM_COUNT,
        opts.joint ? 1 : 0,
        opts.status ?? 'PUBLISHED',
      ],
    );
    const id = Number(row.insertId);
    kpiYearIds.push(id);
    const units = opts.units ?? [unitA, unitB];
    for (const [index, orgUnitId] of units.entries()) {
      await dataSource.query(
        `INSERT INTO institutional_kpi_year_units (kpi_year_id, org_unit_id, position, created_at)
         VALUES (?, ?, ?, NOW())`,
        [id, orgUnitId, index + 1],
      );
    }
    return { id, code };
  };

  const reportOf = async (kpiYearId: number, unitId: number): Promise<Row[]> =>
    dataSource.query(
      `SELECT id, status, value, description, row_version, last_saved_by,
              last_saved_capacity, submitted_by, submitted_at, last_saved_at, updated_at
         FROM institutional_kpi_reports WHERE kpi_year_id = ? AND org_unit_id = ?`,
      [kpiYearId, unitId],
    );
  const reportCount = async (kpiYearId: number): Promise<number> =>
    Number(
      (
        await dataSource.query(
          'SELECT COUNT(*) AS n FROM institutional_kpi_reports WHERE kpi_year_id = ?',
          [kpiYearId],
        )
      )[0].n,
    );
  const historyOf = async (kpiYearId: number, unitId: number): Promise<Row[]> =>
    dataSource.query(
      `SELECT h.id, h.action, h.sec_user_id, h.user_name, h.carnet, h.capacity, h.changes
         FROM institutional_kpi_report_history h
         JOIN institutional_kpi_reports r ON r.id = h.report_id
        WHERE r.kpi_year_id = ? AND r.org_unit_id = ? ORDER BY h.id`,
      [kpiYearId, unitId],
    );

  const evidenceOf = async (
    kpiYearId: number,
    unitId: number,
  ): Promise<Row[]> =>
    dataSource.query(
      `SELECT e.id, e.kind, e.url, e.label, e.added_by
         FROM institutional_kpi_report_evidence e
         JOIN institutional_kpi_reports r ON r.id = e.report_id
        WHERE r.kpi_year_id = ? AND r.org_unit_id = ? ORDER BY e.id`,
      [kpiYearId, unitId],
    );

  /** What a refused write threw: HTTP status and the envelope's `message` object. */
  const refusal = async (promise: Promise<unknown>) => {
    try {
      await promise;
    } catch (error) {
      expect(error).toBeInstanceOf(HttpException);
      const http = error as HttpException;
      return {
        status: http.getStatus(),
        message: (http.getResponse() as { message: Row }).message,
      };
    }
    throw new Error('expected the write to be refused, but it succeeded');
  };

  /** The calculator fed with the rows the database holds (R-RPT-011: drafts never count). */
  const calculate = async (kpiYearId: number, units: number[]) => {
    const rows: Row[] = await dataSource.query(
      'SELECT org_unit_id, status, value FROM institutional_kpi_reports WHERE kpi_year_id = ?',
      [kpiYearId],
    );
    return new KpiReportCalculator().compute(
      {
        target: null,
        targetMode: KpiTargetMode.ORGANIZATION,
        units: units.map((orgUnitId) => ({ orgUnitId, unitTarget: null })),
        unitOfMeasure: { label: 'Count', code: 'COUNT', aggregation: 'SUM' },
        direction: {
          label: 'Increase',
          code: 'INCREASE',
          lowerIsBetter: false,
        },
        starValue: null,
        isStar: false,
      },
      rows.map((row) => ({
        orgUnitId: Number(row.org_unit_id),
        status: row.status,
        value: row.value === null ? null : Number(row.value),
      })),
    );
  };

  beforeAll(async () => {
    dataSource = await createStfDataSource('kpi-reporting-write');
    sf = new StrategyFrameworkFixtures(dataSource);
    org = new OrgFixtures(dataSource, PREFIX);

    const [open] = (await dataSource.query(
      'SELECT simple_value, is_active FROM app_config WHERE `key` = ?',
      [OPEN_KEY],
    )) as Array<{ simple_value: string | null; is_active: number }>;
    openOriginal = open ?? null;
    const [reportingYear] = (await dataSource.query(
      'SELECT simple_value FROM app_config WHERE `key` = ? AND is_active = 1',
      ['KPI.REPORTING_YEAR'],
    )) as Array<{ simple_value: string }>;
    YEAR = Number(reportingYear.simple_value);
    expect(YEAR).toBeGreaterThan(2000);

    @Global()
    @Module({
      providers: [{ provide: CurrentUserUtil, useValue: { user_id: 1 } }],
      exports: [CurrentUserUtil],
    })
    class KrWriteGlobalModule {}

    moduleRef = await Test.createTestingModule({
      imports: [
        TypeOrmModule.forRootAsync({
          useFactory: () => ({
            type: 'mysql' as const,
            synchronize: false,
            migrationsRun: false,
            logging: false,
            retryAttempts: 1,
            autoLoadEntities: false,
            manualInitialization: true,
          }),
          dataSourceFactory: async () => dataSource,
        }),
        KrWriteGlobalModule,
        KpiReportingModule,
      ],
    })
      .overrideInterceptor(SetUpInterceptor)
      .useValue({ intercept: (_ctx, next) => next.handle() })
      .compile();
    await moduleRef.init();
    service = moduleRef.get(ReportWriteService, { strict: false });
    metadata = moduleRef.get(ControlListMetadataService, { strict: false });
    kpiWrite = moduleRef.get(KpiWriteService, { strict: false });

    // Framework scaffold: one indicator element is all a KPI-year row needs.
    portfolioId = await sf.portfolio('KR6');
    const level = async (depth: number, indicator: number) =>
      Number(
        (
          await dataSource.query(
            `INSERT INTO framework_levels (portfolio_id, depth, name, plural_name, short_label, is_indicator_level, created_at)
             VALUES (?, ?, ?, ?, ?, ?, NOW())`,
            [
              portfolioId,
              depth,
              `L${depth}`,
              `L${depth}s`,
              `L${depth}`,
              indicator,
            ],
          )
        ).insertId,
      );
    const element = async (
      levelId: number,
      parentId: number | null,
      code: string,
    ) =>
      Number(
        (
          await dataSource.query(
            `INSERT INTO framework_elements (portfolio_id, level_id, parent_id, code, name, created_at)
             VALUES (?, ?, ?, ?, ?, NOW())`,
            [portfolioId, levelId, parentId, code, `Element ${code}`],
          )
        ).insertId,
      );
    const root = await element(await level(1, 0), null, '1');
    indicatorId = await element(await level(2, 1), root, '1.1');

    // Org structure: A and B contribute (directors DA and DB); C does not (director DC).
    const DA = await org.staff('DA', 'Dir', 'Alpha', true);
    const DB = await org.staff('DB', 'Dir', 'Beta', true);
    const DC = await org.staff('DC', 'Dir', 'Gamma', true);
    const version = (name: string, acronym: string, directorCarnet: string) => [
      { from: 2020, to: null, name, acronym, directorCarnet },
    ];
    unitA = await org.unit('A', version('KR6 Unit A', 'KRA', DA));
    unitB = await org.unit('B', version('KR6 Unit B', 'KRB', DB));
    unitC = await org.unit('C', version('KR6 Unit C', 'KRC', DC));
    unitE = await org.unit('E', version('KR6 Unit E', 'KRE', DC));
    // A unit whose only version ended before the reporting year (B-7: not in its structure).
    unitEnded = await org.unit('X', [
      { from: 2019, to: 2020, name: 'KR6 Unit Ended', acronym: 'KRX' },
    ]);

    await secUser(1, DA, 'Dana', 'Alpha');
    await secUser(2, DB, 'Boris', 'Beta');
    await secUser(3, DC, 'Cora', 'Gamma');
    await secUser(4, `${PREFIX}NONE`, 'Out', 'Sider');
    await secUser(5, null, 'No', 'Carnet');
    await secUser(6, null, 'Olga', 'Admin');
    await secUser(7, null, 'Sam', 'Sys');
  }, 120000);

  beforeEach(async () => {
    await setSwitch('true');
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  afterAll(async () => {
    try {
      await restoreSwitch();
      if (dataSource?.isInitialized) {
        if (kpiIds.length > 0) {
          // child 4's update (the joint-off tests) writes a change-log row per KPI
          await dataSource.query(
            `DELETE FROM institutional_kpi_change_log WHERE kpi_id IN (${kpiIds.map(() => '?').join(', ')})`,
            kpiIds,
          );
        }
        if (kpiYearIds.length > 0) {
          const marks = kpiYearIds.map(() => '?').join(', ');
          await dataSource.query(
            `DELETE FROM institutional_kpi_report_history WHERE report_id IN
               (SELECT id FROM institutional_kpi_reports WHERE kpi_year_id IN (${marks}))`,
            kpiYearIds,
          );
          await dataSource.query(
            `DELETE FROM institutional_kpi_reports WHERE kpi_year_id IN (${marks})`,
            kpiYearIds,
          );
          await dataSource.query(
            `DELETE FROM institutional_kpi_year_units WHERE kpi_year_id IN (${marks})`,
            kpiYearIds,
          );
          await dataSource.query(
            `DELETE FROM institutional_kpi_years WHERE id IN (${marks})`,
            kpiYearIds,
          );
        }
        if (kpiIds.length > 0) {
          await dataSource.query(
            `DELETE FROM institutional_kpis WHERE id IN (${kpiIds.map(() => '?').join(', ')})`,
            kpiIds,
          );
        }
        if (userIds.length > 0) {
          await dataSource.query(
            `DELETE FROM sec_users WHERE sec_user_id IN (${userIds.map(() => '?').join(', ')}) AND email LIKE 'kr6\\_%'`,
            userIds,
          );
        }
        await org?.cleanup();
        await sf?.cleanup();
      }
    } finally {
      if (moduleRef) await moduleRef.close();
      if (dataSource?.isInitialized) await dataSource.destroy();
    }
  });

  // ------------------------------------------------------------------ tests

  it('R-RPT-005 AC.1 / R-RPT-009: the first save creates a Draft, records who and where, and appends one history entry', async () => {
    const ky = await kpiYear();
    const view = await service.save(dirA, ky.id, unitA, {
      rowVersion: null,
      value: 12,
      description: 'First text',
    });
    expect(view).toMatchObject({ status: 'DRAFT', value: 12, rowVersion: 1 });

    const rows = await reportOf(ky.id, unitA);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      status: 'DRAFT',
      value: '12.0000',
      description: 'First text',
      row_version: 1,
      last_saved_capacity: 'UNIT',
      submitted_by: null,
      submitted_at: null,
    });
    expect(Number(rows[0].last_saved_by)).toBe(dirA.sec_user_id);

    const history = await historyOf(ky.id, unitA);
    expect(history).toHaveLength(1);
    expect(history[0]).toMatchObject({
      action: 'SAVE_DRAFT',
      user_name: 'Dana Alpha',
      carnet: `${PREFIX}DA`,
      capacity: 'KRA',
      changes: {
        value: { old: null, new: 12 },
        description: { old: null, new: 'First text' },
        status: { old: null, new: 'DRAFT' },
      },
    });
    expect(Number(history[0].sec_user_id)).toBe(dirA.sec_user_id);
  });

  it('R-RPT-005 scenario: an empty draft is Draft (200) and does not count anywhere; the calculator still reads "—"', async () => {
    const ky = await kpiYear();
    const view = await service.save(dirA, ky.id, unitA, { rowVersion: null });
    expect(view.status).toBe('DRAFT');
    const rows = await reportOf(ky.id, unitA);
    expect(rows[0]).toMatchObject({
      status: 'DRAFT',
      value: null,
      description: null,
    });

    const result = await calculate(ky.id, [unitA, unitB]);
    expect(result).toMatchObject({
      value: null,
      methodLine: 'Nothing submitted yet',
      submitted: 0,
      draft: 1,
      notStarted: 1,
    });
  });

  it('R-RPT-009 AC.1: a save that changes nothing writes nothing (no version bump, no history row)', async () => {
    const ky = await kpiYear();
    await service.save(dirA, ky.id, unitA, {
      rowVersion: null,
      value: 5,
      description: 'same',
    });
    const rowBefore = await reportOf(ky.id, unitA);
    const historyBefore = await historyOf(ky.id, unitA);
    expect(historyBefore).toHaveLength(1);

    const view = await service.save(dirA, ky.id, unitA, {
      rowVersion: 1,
      value: 5,
      description: 'same',
    });
    expect(view.rowVersion).toBe(1);
    expect(await reportOf(ky.id, unitA)).toEqual(rowBefore);
    expect(await historyOf(ky.id, unitA)).toEqual(historyBefore);
  });

  it('R-RPT-009 AC.1: a changing save bumps the version and appends one entry with the old and new value', async () => {
    const ky = await kpiYear();
    await service.save(dirA, ky.id, unitA, {
      rowVersion: null,
      value: 5,
      description: 'text',
    });
    const view = await service.save(dirA, ky.id, unitA, {
      rowVersion: 1,
      value: 8,
    });
    expect(view).toMatchObject({
      rowVersion: 2,
      value: 8,
      description: 'text',
    });
    expect((await reportOf(ky.id, unitA))[0]).toMatchObject({
      value: '8.0000',
      row_version: 2,
    });
    const history = await historyOf(ky.id, unitA);
    expect(history).toHaveLength(2);
    expect(history[1]).toMatchObject({
      action: 'SAVE_DRAFT',
      changes: { value: { old: 5, new: 8 } },
    });
    expect(Object.keys(history[1].changes)).toEqual(['value']);
  });

  it('R-RPT-005 AC.2: a stale version (and a null while a report exists) is a 409 and nothing is saved', async () => {
    const ky = await kpiYear();
    await service.save(dirA, ky.id, unitA, { rowVersion: null, value: 5 });
    await service.save(dirA, ky.id, unitA, { rowVersion: 1, value: 6 });
    const before = await reportOf(ky.id, unitA);

    const stale = await refusal(
      service.save(dirA, ky.id, unitA, { rowVersion: 1, value: 99 }),
    );
    expect(stale.status).toBe(409);
    expect(stale.message).toMatchObject({
      field: 'rowVersion',
      changedBy: 'Dana Alpha',
    });
    expect(stale.message.description).toMatch(
      /^This report was changed by Dana Alpha at \d{2}:\d{2}\. Reload to see it\.$/,
    );
    const nullVersion = await refusal(
      service.save(dirA, ky.id, unitA, { rowVersion: null, value: 99 }),
    );
    expect(nullVersion).toMatchObject({
      status: 409,
      message: { field: 'rowVersion' },
    });

    expect(await reportOf(ky.id, unitA)).toEqual(before);
    expect(await historyOf(ky.id, unitA)).toHaveLength(2);
  });

  it('R-RPT-007 scenario and AC.1: submit with missing items is a 400 listing them, and the status does not change', async () => {
    const ky = await kpiYear();
    await service.save(dirA, ky.id, unitA, {
      rowVersion: null,
      value: 5,
      links: [LINK],
    });
    const before = await reportOf(ky.id, unitA);

    const oneMissing = await refusal(
      service.submit(dirA, ky.id, unitA, { rowVersion: 1 }),
    );
    expect(oneMissing.status).toBe(400);
    expect(oneMissing.message).toMatchObject({
      description: 'To submit, add an overall description.',
      missing: ['description'],
    });
    const cleared = await refusal(
      service.submit(dirA, ky.id, unitA, { rowVersion: 1, value: null }),
    );
    expect(cleared.message).toMatchObject({
      description: 'To submit, add a numeric value, an overall description.',
      missing: ['value', 'description'],
    });
    // JD-N4: the evidence check reads the list left AFTER `links` replaces the stored one.
    const detached = await refusal(
      service.submit(dirA, ky.id, unitA, {
        rowVersion: 1,
        description: 'text',
        links: [],
      }),
    );
    expect(detached.status).toBe(400);
    expect(detached.message).toMatchObject({
      description: 'To submit, add at least one link.',
      missing: ['evidence'],
    });
    expect(await reportOf(ky.id, unitA)).toEqual(before);
    expect(await historyOf(ky.id, unitA)).toHaveLength(1);
    expect(await evidenceOf(ky.id, unitA)).toHaveLength(1);
  });

  it('R-RPT-023 / R-RPT-024 (I3): links are stored with the report in one transaction, the whole `links` list replaces the stored one (a dropped row is deleted), the history snapshots the whole list, a bad link or an 11th writes nothing', async () => {
    const ky = await kpiYear();
    await service.save(dirA, ky.id, unitA, {
      rowVersion: null,
      value: 1,
      links: [
        { url: 'https://example.org/a', label: 'A' },
        { url: 'http://example.org/b' },
      ],
    });
    const stored = await evidenceOf(ky.id, unitA);
    expect(stored.map((e) => [e.kind, e.url, e.label])).toEqual([
      ['LINK', 'https://example.org/a', 'A'],
      ['LINK', 'http://example.org/b', null],
    ]);
    expect(Number(stored[0].added_by)).toBe(dirA.sec_user_id);

    // omitted links: the stored links stay; nothing else changed, so no new history row
    await service.save(dirA, ky.id, unitA, { rowVersion: 1, value: 1 });
    expect(await evidenceOf(ky.id, unitA)).toHaveLength(2);
    expect(await historyOf(ky.id, unitA)).toHaveLength(1);

    // a refused link writes nothing (field error names the link)
    for (const bad of ['ftp://example.org/x', 'javascript:alert(1)']) {
      const refused = await refusal(
        service.save(dirA, ky.id, unitA, {
          rowVersion: 1,
          links: [{ url: bad }],
        }),
      );
      expect(refused.status).toBe(400);
      expect(refused.message.errors).toEqual([
        expect.objectContaining({
          field: 'links[0].url',
          rule: 'link_url_invalid',
        }),
      ]);
    }
    const eleven = await refusal(
      service.save(dirA, ky.id, unitA, {
        rowVersion: 1,
        links: Array.from({ length: 11 }, (_, i) => ({
          url: `https://example.org/${i}`,
        })),
      }),
    );
    expect(eleven.message.errors).toEqual([
      expect.objectContaining({ rule: 'too_many_links' }),
    ]);
    expect(await evidenceOf(ky.id, unitA)).toHaveLength(2);

    // the whole list replaces the set: drop the first, keep the second (same row), add one
    await service.save(dirA, ky.id, unitA, {
      rowVersion: 1,
      links: [
        { url: 'http://example.org/b' },
        { url: 'https://example.org/c' },
      ],
    });
    expect(Number((await evidenceOf(ky.id, unitA))[0].id)).toBe(
      Number(stored[1].id),
    );
    expect((await evidenceOf(ky.id, unitA)).map((e) => e.url)).toEqual([
      'http://example.org/b',
      'https://example.org/c',
    ]);
    const history = await historyOf(ky.id, unitA);
    expect(history).toHaveLength(2);
    expect(history[1].changes).toEqual({
      evidence: {
        old: [
          { url: 'https://example.org/a', label: 'A' },
          { url: 'http://example.org/b', label: null },
        ],
        new: [
          { url: 'http://example.org/b', label: null },
          { url: 'https://example.org/c', label: null },
        ],
      },
    });
  });

  it('R-RPT-023 (I3): order is kept rows in stored order then new rows in sent order; a pure reorder writes nothing (no row_version bump, no history row)', async () => {
    const ky = await kpiYear();
    await service.save(dirA, ky.id, unitA, {
      rowVersion: null,
      value: 1,
      links: [
        { url: 'https://example.org/a', label: 'A' },
        { url: 'https://example.org/b' },
      ],
    });
    const before = await evidenceOf(ky.id, unitA);
    const historyBefore = await historyOf(ky.id, unitA);

    // pure reorder: nothing is written
    await service.save(dirA, ky.id, unitA, {
      rowVersion: 1,
      links: [
        { url: 'https://example.org/b' },
        { url: 'https://example.org/a', label: 'A' },
      ],
    });
    expect(await evidenceOf(ky.id, unitA)).toEqual(before);
    expect(await historyOf(ky.id, unitA)).toHaveLength(historyBefore.length);
    expect((await reportOf(ky.id, unitA))[0].row_version).toBe(1);

    // a new link sent first still lands after the kept rows, and the history says so
    await service.save(dirA, ky.id, unitA, {
      rowVersion: 1,
      links: [
        { url: 'https://example.org/c' },
        { url: 'https://example.org/b' },
        { url: 'https://example.org/a', label: 'A' },
      ],
    });
    expect((await evidenceOf(ky.id, unitA)).map((e) => e.url)).toEqual([
      'https://example.org/a',
      'https://example.org/b',
      'https://example.org/c',
    ]);
    const history = await historyOf(ky.id, unitA);
    expect(history.at(-1)?.changes).toEqual({
      evidence: {
        old: [
          { url: 'https://example.org/a', label: 'A' },
          { url: 'https://example.org/b', label: null },
        ],
        new: [
          { url: 'https://example.org/a', label: 'A' },
          { url: 'https://example.org/b', label: null },
          { url: 'https://example.org/c', label: null },
        ],
      },
    });
  });

  it('R-RPT-007 AC.2, R-RPT-008 AC.1, R-RPT-009 AC.1: submit, the unit lock, reopen, and exactly one entry per action', async () => {
    const ky = await kpiYear();
    await service.save(dirA, ky.id, unitA, {
      rowVersion: null,
      value: 5,
      description: 'text',
      links: [LINK],
    });

    const submitted = await service.submit(dirA, ky.id, unitA, {
      rowVersion: 1,
    });
    expect(submitted).toMatchObject({ status: 'SUBMITTED', rowVersion: 2 });
    let row = (await reportOf(ky.id, unitA))[0];
    expect(row).toMatchObject({ status: 'SUBMITTED', row_version: 2 });
    expect(Number(row.submitted_by)).toBe(dirA.sec_user_id);
    expect(row.submitted_at).not.toBeNull();
    expect((await calculate(ky.id, [unitA, unitB])).value).toBe(5);

    // a unit write on a Submitted report, other than Reopen, is a 409 and changes nothing
    const locked = 'This report is submitted. Reopen it to make changes.';
    expect(
      await refusal(
        service.save(dirA, ky.id, unitA, { rowVersion: 2, value: 9 }),
      ),
    ).toEqual({
      status: 409,
      message: { description: locked },
    });
    expect(
      await refusal(service.submit(dirA, ky.id, unitA, { rowVersion: 2 })),
    ).toMatchObject({
      status: 409,
      message: { description: locked },
    });
    expect((await reportOf(ky.id, unitA))[0]).toEqual(row);

    const reopened = await service.reopen(dirA, ky.id, unitA, {
      rowVersion: 2,
    });
    expect(reopened).toMatchObject({
      status: 'DRAFT',
      rowVersion: 3,
      submittedBy: null,
    });
    row = (await reportOf(ky.id, unitA))[0];
    expect(row).toMatchObject({
      status: 'DRAFT',
      value: '5.0000',
      row_version: 3,
      submitted_by: null,
      submitted_at: null,
    });
    // the value leaves the totals until it is submitted again
    expect(await calculate(ky.id, [unitA, unitB])).toMatchObject({
      value: null,
      draft: 1,
      submitted: 0,
    });

    // reopening a report that is not Submitted is a 409
    expect(
      await refusal(service.reopen(dirA, ky.id, unitA, { rowVersion: 3 })),
    ).toEqual({
      status: 409,
      message: { description: 'Only a submitted report can be reopened.' },
    });

    const history = await historyOf(ky.id, unitA);
    expect(history.map((h) => h.action)).toEqual([
      'SAVE_DRAFT',
      'SUBMIT',
      'REOPEN',
    ]);
    expect(history[1].changes).toEqual({
      status: { old: 'DRAFT', new: 'SUBMITTED' },
    });
    expect(history[2].changes).toEqual({
      status: { old: 'SUBMITTED', new: 'DRAFT' },
    });
  });

  it('R-RPT-002 scenario "Closed reporting" and AC.1, AC.2: switch off, a unit is refused and an ODS Admin edit is not (ADMIN_EDIT recorded); a flip applies on the next request', async () => {
    const ky = await kpiYear();
    await service.save(dirA, ky.id, unitA, {
      rowVersion: null,
      value: 5,
      description: 'text',
      links: [LINK],
    });
    await service.submit(dirA, ky.id, unitA, { rowVersion: 1 });

    await setSwitch('false');
    const closed = {
      status: 409,
      message: { description: 'Reporting is closed.' },
    };
    const before = (await reportOf(ky.id, unitA))[0];
    expect(
      await refusal(
        service.save(dirA, ky.id, unitA, { rowVersion: 2, value: 9 }),
      ),
    ).toEqual(closed);
    expect(
      await refusal(service.submit(dirA, ky.id, unitA, { rowVersion: 2 })),
    ).toEqual(closed);
    expect(
      await refusal(service.reopen(dirA, ky.id, unitA, { rowVersion: 2 })),
    ).toEqual(closed);
    expect((await reportOf(ky.id, unitA))[0]).toEqual(before);

    // BUT the ODS Admin's edit of the same report is not refused (R-RPT-008 scenario)
    const edited = await service.save(odsAdmin, ky.id, unitA, {
      rowVersion: 2,
      value: 9,
      description: 'text',
    });
    expect(edited).toMatchObject({
      status: 'SUBMITTED',
      value: 9,
      rowVersion: 3,
      lastSavedCapacity: 'ADMIN',
    });
    const row = (await reportOf(ky.id, unitA))[0];
    expect(row).toMatchObject({
      status: 'SUBMITTED',
      value: '9.0000',
      last_saved_capacity: 'ADMIN',
    });
    expect(Number(row.last_saved_by)).toBe(odsAdmin.sec_user_id);
    expect(Number(row.submitted_by)).toBe(dirA.sec_user_id);
    expect((await calculate(ky.id, [unitA, unitB])).value).toBe(9);

    const history = await historyOf(ky.id, unitA);
    expect(history.map((h) => h.action)).toEqual([
      'SAVE_DRAFT',
      'SUBMIT',
      'ADMIN_EDIT',
    ]);
    expect(history[2]).toMatchObject({
      user_name: 'Olga Admin',
      carnet: null,
      capacity: 'Admin',
      changes: { value: { old: 5, new: 9 } },
    });
    expect(Number(history[2].sec_user_id)).toBe(odsAdmin.sec_user_id);

    // ODS editors can reopen while reporting is closed; a unit still cannot (AC.3)
    expect(
      await service.reopen(odsAdmin, ky.id, unitA, { rowVersion: 3 }),
    ).toMatchObject({ status: 'DRAFT' });

    // AC.2 / K-016: the switch is read again on the next request, with no restart
    await setSwitch('true');
    const reopenedSave = await service.save(dirA, ky.id, unitA, {
      rowVersion: 4,
      value: 7,
    });
    expect(reopenedSave).toMatchObject({ status: 'DRAFT', value: 7 });
  });

  it('R-RPT-003 AC.1: a Draft KPI-year cannot be written, by anyone, and no report row appears', async () => {
    const ky = await kpiYear({ status: 'DRAFT' });
    const expected = {
      status: 409,
      message: { description: `${ky.code} is not published for ${YEAR}.` },
    };
    expect(
      await refusal(service.save(dirA, ky.id, unitA, { rowVersion: null })),
    ).toEqual(expected);
    expect(
      await refusal(service.save(odsAdmin, ky.id, unitA, { rowVersion: null })),
    ).toEqual(expected);
    expect(
      await refusal(
        service.submit(sysAdmin, ky.id, unitA, {
          rowVersion: null,
          value: 1,
          description: 'd',
        }),
      ),
    ).toEqual(expected);
    expect(await reportCount(ky.id)).toBe(0);
  });

  it('R-RPT-003 AC.2: a past year is closed for a unit director, an ODS Admin and a System Admin alike', async () => {
    const ky = await kpiYear({ year: YEAR - 1 });
    const expected = {
      status: 409,
      message: { description: `${YEAR - 1} is closed for reporting.` },
    };
    for (const caller of [dirA, odsAdmin, sysAdmin]) {
      expect(
        await refusal(
          service.save(caller, ky.id, unitA, { rowVersion: null, value: 1 }),
        ),
      ).toEqual(expected);
    }
    expect(await reportCount(ky.id)).toBe(0);
  });

  it('a KPI-year that does not exist is a 404', async () => {
    expect(
      await refusal(
        service.save(odsAdmin, 987654321, unitA, { rowVersion: null }),
      ),
    ).toEqual({
      status: 404,
      message: { description: 'KPI year 987654321 not found' },
    });
  });

  it('T-05 forward pointer: a unit that does not contribute is refused (403) for its own director and for an ODS Admin', async () => {
    const ky = await kpiYear({ units: [unitA, unitB] });
    const expected = {
      status: 403,
      message: { description: 'KRC does not contribute to this KPI.' },
    };
    expect(
      await refusal(
        service.save(dirC, ky.id, unitC, { rowVersion: null, value: 1 }),
      ),
    ).toEqual(expected);
    expect(
      await refusal(
        service.save(odsAdmin, ky.id, unitC, { rowVersion: null, value: 1 }),
      ),
    ).toEqual(expected);
    expect(await reportCount(ky.id)).toBe(0);
  });

  it('R-RPT-004 AC.1: director 200; non-member, user without carnet and the director of another unit 403; ODS Admin and System Admin 200', async () => {
    const ky = await kpiYear();
    expect(
      await service.save(dirA, ky.id, unitA, { rowVersion: null, value: 1 }),
    ).toMatchObject({ status: 'DRAFT' });

    const notAllowed = (label: string) => ({
      status: 403,
      message: {
        description: `You are not allowed to write ${label}'s report.`,
      },
    });
    expect(
      await refusal(
        service.save(outsider, ky.id, unitA, { rowVersion: 1, value: 2 }),
      ),
    ).toEqual(notAllowed('KRA'));
    expect(
      await refusal(
        service.save(noCarnet, ky.id, unitA, { rowVersion: 1, value: 2 }),
      ),
    ).toEqual(notAllowed('KRA'));
    expect(
      await refusal(
        service.save(dirA, ky.id, unitB, { rowVersion: null, value: 2 }),
      ),
    ).toEqual(notAllowed('KRB'));
    expect(await reportCount(ky.id)).toBe(1);

    expect(
      await service.save(dirB, ky.id, unitB, { rowVersion: null, value: 2 }),
    ).toMatchObject({ status: 'DRAFT' });
    expect(
      await service.save(odsAdmin, ky.id, unitA, { rowVersion: 1, value: 3 }),
    ).toMatchObject({
      value: 3,
      lastSavedCapacity: 'ADMIN',
    });
    expect(
      await service.save(sysAdmin, ky.id, unitB, { rowVersion: 1, value: 4 }),
    ).toMatchObject({
      value: 4,
      lastSavedCapacity: 'ADMIN',
    });
    expect((await historyOf(ky.id, unitB)).map((h) => h.capacity)).toEqual([
      'KRB',
      'Admin',
    ]);
  });

  it('R-RPT-006 AC.1 on the real unit-of-measure metadata: Percentage 0-100, Count whole numbers, Yes/No only 0 and 1 (save and submit)', async () => {
    const percent = await kpiYear({ uom: UOM_PERCENT });
    const rule = async (promise: Promise<unknown>) => {
      const refused = await refusal(promise);
      expect(refused.status).toBe(400);
      return refused.message.errors[0].rule;
    };
    expect(
      await rule(
        service.save(dirA, percent.id, unitA, { rowVersion: null, value: 101 }),
      ),
    ).toBe('above_max');
    expect(
      await rule(
        service.submit(dirA, percent.id, unitA, {
          rowVersion: null,
          value: 101,
          description: 'd',
        }),
      ),
    ).toBe('above_max');
    expect(
      await rule(
        service.save(dirA, percent.id, unitA, { rowVersion: null, value: -1 }),
      ),
    ).toBe('below_min');
    expect(
      await rule(
        service.save(dirA, percent.id, unitA, {
          rowVersion: null,
          value: 50.55,
        }),
      ),
    ).toBe('too_many_decimals');
    expect(await reportCount(percent.id)).toBe(0);
    expect(
      await service.save(dirA, percent.id, unitA, {
        rowVersion: null,
        value: 100,
      }),
    ).toMatchObject({ value: 100 });

    const count = await kpiYear({ uom: UOM_COUNT });
    expect(
      await rule(
        service.save(dirA, count.id, unitA, { rowVersion: null, value: 1.5 }),
      ),
    ).toBe('too_many_decimals');
    expect(await reportCount(count.id)).toBe(0);

    const yesNo = await kpiYear({ uom: UOM_YES_NO });
    expect(
      await rule(
        service.save(dirA, yesNo.id, unitA, { rowVersion: null, value: 2 }),
      ),
    ).toBe('not_yes_no');
    expect(await reportCount(yesNo.id)).toBe(0);
    expect(
      await service.save(dirA, yesNo.id, unitA, { rowVersion: null, value: 1 }),
    ).toMatchObject({ value: 1 });
  });

  it('R-RPT-009: history is append-only and one entry per action, across a full life cycle', async () => {
    const ky = await kpiYear();
    await service.save(dirA, ky.id, unitA, {
      rowVersion: null,
      value: 3,
      description: 'd',
      links: [LINK],
    });
    const firstEntry = (await historyOf(ky.id, unitA))[0];
    await service.submit(dirA, ky.id, unitA, { rowVersion: 1 });
    await service.save(odsAdmin, ky.id, unitA, { rowVersion: 2, value: 4 });
    await service.reopen(dirA, ky.id, unitA, { rowVersion: 3 });
    await service.save(dirA, ky.id, unitA, { rowVersion: 4, value: 5 });

    const history = await historyOf(ky.id, unitA);
    expect(history.map((h) => h.action)).toEqual([
      'SAVE_DRAFT',
      'SUBMIT',
      'ADMIN_EDIT',
      'REOPEN',
      'SAVE_DRAFT',
    ]);
    expect(history[0]).toEqual(firstEntry);
    expect(history.map((h) => h.capacity)).toEqual([
      'KRA',
      'KRA',
      'Admin',
      'KRA',
      'KRA',
    ]);
    expect((await reportOf(ky.id, unitA))[0].row_version).toBe(5);
  });

  it('NFR-RPT-003: all or nothing. A failing history insert rolls the report back, and the lock is released', async () => {
    const ky = await kpiYear();
    const original = EntityManager.prototype.insert;
    const spy = jest
      .spyOn(EntityManager.prototype, 'insert')
      .mockImplementation(function (
        this: EntityManager,
        target: any,
        values: any,
      ) {
        if (target === KpiReportHistory)
          throw new Error('injected history failure');
        return original.call(this, target, values);
      });
    await expect(
      service.save(dirA, ky.id, unitA, { rowVersion: null, value: 1 }),
    ).rejects.toThrow('injected history failure');
    spy.mockRestore();

    expect(await reportCount(ky.id)).toBe(0);
    // the transaction rolled back and released the KPI-year lock: the next save is not blocked
    expect(
      await service.save(dirA, ky.id, unitA, { rowVersion: null, value: 1 }),
    ).toMatchObject({ rowVersion: 1 });
    expect(await historyOf(ky.id, unitA)).toHaveLength(1);
  });

  it('R-RPT-008 AC.4 / D-RPT-14: an ODS Admin edit that leaves a submitted report incomplete is a 400 { missing }, and the row and history are unchanged; a complete edit stays Submitted with ADMIN_EDIT', async () => {
    const ky = await kpiYear();
    await service.save(dirA, ky.id, unitA, {
      rowVersion: null,
      value: 5,
      description: 'text',
      links: [LINK],
    });
    await service.submit(dirA, ky.id, unitA, { rowVersion: 1 });
    const rowBefore = await reportOf(ky.id, unitA);
    const historyBefore = await historyOf(ky.id, unitA);

    const clearedValue = await refusal(
      service.save(odsAdmin, ky.id, unitA, { rowVersion: 2, value: null }),
    );
    expect(clearedValue.status).toBe(400);
    expect(clearedValue.message).toMatchObject({ missing: ['value'] });
    const clearedBoth = await refusal(
      service.save(odsAdmin, ky.id, unitA, {
        rowVersion: 2,
        value: null,
        description: null,
      }),
    );
    expect(clearedBoth.message).toMatchObject({
      missing: ['value', 'description'],
    });
    const blankText = await refusal(
      service.save(odsAdmin, ky.id, unitA, {
        rowVersion: 2,
        description: '  ',
      }),
    );
    expect(blankText.message).toMatchObject({ missing: ['description'] });
    // nothing written, by SELECT
    expect(await reportOf(ky.id, unitA)).toEqual(rowBefore);
    expect(await historyOf(ky.id, unitA)).toEqual(historyBefore);

    // a complete edit keeps the report Submitted and records ADMIN_EDIT
    const edited = await service.save(odsAdmin, ky.id, unitA, {
      rowVersion: 2,
      value: 8,
    });
    expect(edited).toMatchObject({
      status: 'SUBMITTED',
      value: 8,
      rowVersion: 3,
    });
    expect((await reportOf(ky.id, unitA))[0]).toMatchObject({
      status: 'SUBMITTED',
      value: '8.0000',
      row_version: 3,
    });
    const history = await historyOf(ky.id, unitA);
    expect(history.map((h) => h.action)).toEqual([
      'SAVE_DRAFT',
      'SUBMIT',
      'ADMIN_EDIT',
    ]);
  });

  describe('NFR-RPT-003 / R-RPT-005 AC.1 / JD-W2: two concurrent first saves', () => {
    const lockWaiters = async (kpiYearId: number): Promise<number> => {
      const [row] = await dataSource.query(
        `SELECT COUNT(*) AS n
           FROM performance_schema.data_lock_waits w
           JOIN performance_schema.data_locks blk ON blk.engine_lock_id = w.blocking_engine_lock_id
          WHERE blk.object_schema = DATABASE() AND blk.object_name = 'institutional_kpi_years'
            AND blk.lock_data = ?`,
        [String(kpiYearId)],
      );
      return Number(row.n);
    };

    /** Barrier inside the transaction; see the file header for what it proves. */
    const overlapBarrier = (kpiYearId: number) => {
      const stats = { arrivals: 0, maxWaiters: 0, waitedMs: 0 };
      const original = metadata.forValueIds.bind(metadata);
      jest.spyOn(metadata, 'forValueIds').mockImplementation(async (ids) => {
        stats.arrivals += 1;
        const started = Date.now();
        const deadline = started + 2500;
        while (Date.now() < deadline) {
          stats.maxWaiters = Math.max(
            stats.maxWaiters,
            await lockWaiters(kpiYearId),
          );
          if (stats.maxWaiters >= 1) break;
          await sleep(50);
        }
        stats.waitedMs = Date.now() - started;
        return original(ids);
      });
      return stats;
    };

    it('leave exactly one report row, one winner and one version 409', async () => {
      const ky = await kpiYear();
      const stats = overlapBarrier(ky.id);
      const t0 = Date.now();
      const timeline: string[] = [];
      const fire = (label: string) => {
        const started = Date.now() - t0;
        return service
          .save(dirA, ky.id, unitA, { rowVersion: null, value: 1 })
          .then(
            (view) => {
              timeline.push(
                `${label}: started +${started}ms, ok at +${Date.now() - t0}ms, rowVersion=${view.rowVersion}`,
              );
              return { ok: true as const, view };
            },
            (error: unknown) => {
              timeline.push(
                `${label}: started +${started}ms, failed at +${Date.now() - t0}ms, ${(error as Error).constructor.name}: ${(error as Error).message}`,
              );
              return { ok: false as const, error };
            },
          );
      };
      const results = await Promise.all([fire('save-1'), fire('save-2')]);
      console.log(
        `[T-06 concurrency timing] ${timeline.join(' | ')} | barrier: arrivals=${stats.arrivals}, maxWaiters=${stats.maxWaiters}, holder waited ${stats.waitedMs}ms for a waiter`,
      );

      // disqualifier: the two saves must have overlapped (a waiter blocked on the lock holder)
      expect(stats.maxWaiters).toBeGreaterThanOrEqual(1);

      const winners = results.filter((r) => r.ok);
      const losers = results.filter((r) => !r.ok);
      expect(winners).toHaveLength(1);
      expect(losers).toHaveLength(1);
      const loser = losers[0] as { ok: false; error: unknown };
      expect(loser.error).toBeInstanceOf(ConflictException);
      expect(
        ((loser.error as ConflictException).getResponse() as { message: Row })
          .message,
      ).toMatchObject({
        field: 'rowVersion',
      });
      expect(
        (winners[0] as { ok: true; view: { rowVersion: number } }).view
          .rowVersion,
      ).toBe(1);

      expect(await reportCount(ky.id)).toBe(1);
      expect(await historyOf(ky.id, unitA)).toHaveLength(1);
      expect((await reportOf(ky.id, unitA))[0]).toMatchObject({
        row_version: 1,
        status: 'DRAFT',
      });
    });

    it('D-RPT-13 / NFR-RPT-003: two first saves on two DIFFERENT KPI-years whose keys share a gap both succeed (no 1213), one row each', async () => {
      const kyA = await kpiYear();
      const kyB = await kpiYear();
      // Disqualifier guard: the empty-table gap. Both keys (kpi_year_id, 1xx) sort after every
      // existing report row, i.e. in the same supremum gap of uq_kpi_report_year_unit.
      const [{ n }] = await dataSource.query(
        'SELECT COUNT(*) AS n FROM institutional_kpi_reports WHERE kpi_year_id >= ?',
        [Math.min(kyA.id, kyB.id)],
      );
      expect(Number(n)).toBe(0);
      const [{ iso }] = await dataSource.query(
        'SELECT @@transaction_isolation AS iso',
      );
      expect(iso).toBe('REPEATABLE-READ');

      // Barrier after the report read, before any write: the first transaction to reach it
      // holds until the other has also read its (missing) report, so both are past step 2
      // when either INSERTs. No waiter is expected here, the KPI-year rows differ.
      const stats = { arrivals: 0, bothArrived: false, heldMs: [] as number[] };
      const original = metadata.forValueIds.bind(metadata);
      jest.spyOn(metadata, 'forValueIds').mockImplementation(async (ids) => {
        stats.arrivals += 1;
        const started = Date.now();
        const deadline = started + 4000;
        while (stats.arrivals < 2 && Date.now() < deadline) await sleep(25);
        if (stats.arrivals >= 2) stats.bothArrived = true;
        stats.heldMs.push(Date.now() - started);
        return original(ids);
      });

      const t0 = Date.now();
      const timeline: string[] = [];
      const fire = (label: string, kpiYearId: number) => {
        const started = Date.now() - t0;
        return service
          .save(dirA, kpiYearId, unitA, { rowVersion: null, value: 1 })
          .then(
            (view) => {
              timeline.push(
                `${label}: started +${started}ms, ok at +${Date.now() - t0}ms, rowVersion=${view.rowVersion}`,
              );
              return { ok: true as const, view };
            },
            (error: unknown) => {
              timeline.push(
                `${label}: started +${started}ms, failed at +${Date.now() - t0}ms, ${(error as Error).constructor.name}: ${(error as Error).message}`,
              );
              return { ok: false as const, error };
            },
          );
      };
      const results = await Promise.all([
        fire('save-A', kyA.id),
        fire('save-B', kyB.id),
      ]);
      console.log(
        `[T-06a two-KPI-year timing] isolation=${iso} | ${timeline.join(' | ')} | barrier: arrivals=${stats.arrivals}, bothArrived=${stats.bothArrived}, held=${stats.heldMs.join('/')}ms`,
      );

      // disqualifier: both transactions were past the report read at the same time
      expect(stats.arrivals).toBe(2);
      expect(stats.bothArrived).toBe(true);

      expect(
        results.map((r) =>
          'error' in r ? `failed: ${(r.error as Error).message}` : 'ok',
        ),
      ).toEqual(['ok', 'ok']);
      expect(await reportCount(kyA.id)).toBe(1);
      expect(await reportCount(kyB.id)).toBe(1);
      expect(await historyOf(kyA.id, unitA)).toHaveLength(1);
      expect(await historyOf(kyB.id, unitA)).toHaveLength(1);
    });
  });

  describe('shared contributions (kpi-reporting T-17, R-RPT-020)', () => {
    const entry = (
      value: number,
      orgUnitIds: number[],
      description = 'Shared work',
    ) => ({ value, description, orgUnitIds });

    /** The stored entries of a report with their units, by SELECT (KZ-001: rows, not calls). */
    const entriesOf = async (kpiYearId: number, unitId: number) => {
      const rows: Row[] = await dataSource.query(
        `SELECT s.id, s.value, s.description, s.position,
                GROUP_CONCAT(u.org_unit_id ORDER BY u.org_unit_id) AS units
           FROM institutional_kpi_shared_contributions s
           JOIN institutional_kpi_reports r ON r.id = s.report_id
           LEFT JOIN institutional_kpi_shared_contribution_units u ON u.shared_contribution_id = s.id
          WHERE r.kpi_year_id = ? AND r.org_unit_id = ?
          GROUP BY s.id ORDER BY s.position`,
        [kpiYearId, unitId],
      );
      return rows.map((row) => ({
        value: row.value,
        description: row.description,
        position: Number(row.position),
        units: String(row.units).split(',').map(Number),
      }));
    };
    const countFor = async (kpiYearId: number) =>
      (await kpiCounts(kpiYearId)).sharedContributions;
    const kpiCounts = async (kpiYearId: number) => {
      const registry = moduleRef.get(KpiReportCountRegistry, {
        strict: false,
      });
      return (await registry.countByKpiYearIds([kpiYearId]))[kpiYearId];
    };
    const failureRules = (refused: { message: Row }): Array<[string, string]> =>
      (refused.message.errors as Row[]).map((e) => [e.field, e.rule]);

    it('scenario Two shared entries (values 1 and 3): the value is the SUM 4, entries and their units are stored, history snapshots the list, and the provider counts 2 entries', async () => {
      const ky = await kpiYear({ joint: true });
      const view = await service.save(dirA, ky.id, unitA, {
        rowVersion: null,
        description: 'Joint work',
        sharedContributions: [
          entry(1, [unitB, unitC], 'With B and C'),
          entry(3, [unitE], 'With E'),
        ],
      });
      expect(view).toMatchObject({ status: 'DRAFT', value: 4, rowVersion: 1 });
      expect((await reportOf(ky.id, unitA))[0].value).toBe('4.0000');
      expect(await entriesOf(ky.id, unitA)).toEqual([
        {
          value: '1.0000',
          description: 'With B and C',
          position: 1,
          units: [unitB, unitC].sort((a, b) => a - b),
        },
        { value: '3.0000', description: 'With E', position: 2, units: [unitE] },
      ]);
      const history = await historyOf(ky.id, unitA);
      expect(history).toHaveLength(1);
      expect(history[0].changes.sharedContributions).toEqual({
        old: [],
        new: [
          {
            value: 1,
            description: 'With B and C',
            orgUnitIds: [unitB, unitC].sort((a, b) => a - b),
          },
          { value: 3, description: 'With E', orgUnitIds: [unitE] },
        ],
      });
      expect(history[0].changes.value).toEqual({ old: null, new: 4 });
      // R-RPT-017: entries (2), not units (3) and not reports (1)
      expect(await kpiCounts(ky.id)).toEqual({
        reports: 1,
        sharedContributions: 2,
      });
    });

    it('a typed value together with entries is a 400 and no row is written (falsifier a)', async () => {
      const ky = await kpiYear({ joint: true });
      const refused = await refusal(
        service.save(dirA, ky.id, unitA, {
          rowVersion: null,
          value: 9,
          sharedContributions: [entry(1, [unitC])],
        }),
      );
      expect(refused.status).toBe(400);
      expect(failureRules(refused)).toEqual([['value', 'value_with_entries']]);
      expect(await reportCount(ky.id)).toBe(0);
      expect(await countFor(ky.id)).toBe(0);
    });

    it("the report's own unit in an entry is a 400 and no row is written (falsifier b: PISA naming PISA)", async () => {
      const ky = await kpiYear({ joint: true });
      const refused = await refusal(
        service.save(dirA, ky.id, unitA, {
          rowVersion: null,
          sharedContributions: [entry(1, [unitC]), entry(1, [unitE, unitA])],
        }),
      );
      expect(refused.status).toBe(400);
      expect(failureRules(refused)).toEqual([
        ['sharedContributions[1].orgUnitIds', 'own_unit'],
      ]);
      expect(await reportCount(ky.id)).toBe(0);
      expect(await countFor(ky.id)).toBe(0);
    });

    it('entries on a KPI-year without joint reporting are a 400 (B-7)', async () => {
      const ky = await kpiYear();
      const refused = await refusal(
        service.save(dirA, ky.id, unitA, {
          rowVersion: null,
          sharedContributions: [entry(1, [unitC])],
        }),
      );
      expect(refused.status).toBe(400);
      expect(failureRules(refused)).toEqual([
        ['sharedContributions', 'entries_not_joint'],
      ]);
      expect(await reportCount(ky.id)).toBe(0);
    });

    it('a unit that does not exist, or whose versions all ended before the reporting year, is a 400 (B-7)', async () => {
      const ky = await kpiYear({ joint: true });
      const ghost = 2147000000;
      for (const unit of [ghost, unitEnded]) {
        const refused = await refusal(
          service.save(dirA, ky.id, unitA, {
            rowVersion: null,
            sharedContributions: [entry(1, [unitC, unit])],
          }),
        );
        expect(refused.status).toBe(400);
        expect(failureRules(refused)).toEqual([
          ['sharedContributions[0].orgUnitIds', 'unit_not_in_structure'],
        ]);
      }
      expect(await reportCount(ky.id)).toBe(0);
    });

    it('A-7: the SUM follows the unit rules on the real metadata (Percentage 60 + 60 is refused, 60 + 40 is saved as 100)', async () => {
      const ky = await kpiYear({ joint: true, uom: UOM_PERCENT });
      const refused = await refusal(
        service.save(dirA, ky.id, unitA, {
          rowVersion: null,
          sharedContributions: [entry(60, [unitC]), entry(60, [unitE])],
        }),
      );
      expect(refused.status).toBe(400);
      expect(failureRules(refused)).toEqual([['value', 'above_max']]);
      expect(await reportCount(ky.id)).toBe(0);
      expect(
        await service.save(dirA, ky.id, unitA, {
          rowVersion: null,
          sharedContributions: [entry(60, [unitC]), entry(40, [unitE])],
        }),
      ).toMatchObject({ value: 100 });
    });

    it('replacing and removing entries: the set is replaced, [] removes all and makes the value typeable (AC.2); an identical re-send writes nothing', async () => {
      const ky = await kpiYear({ joint: true });
      await service.save(dirA, ky.id, unitA, {
        rowVersion: null,
        sharedContributions: [entry(1, [unitC]), entry(3, [unitE])],
      });
      const same = await service.save(dirA, ky.id, unitA, {
        rowVersion: 1,
        sharedContributions: [entry(1, [unitC]), entry(3, [unitE])],
      });
      expect(same.rowVersion).toBe(1);
      expect(await historyOf(ky.id, unitA)).toHaveLength(1);

      const replaced = await service.save(dirA, ky.id, unitA, {
        rowVersion: 1,
        sharedContributions: [entry(2, [unitB], 'only')],
      });
      expect(replaced).toMatchObject({ value: 2, rowVersion: 2 });
      expect(await entriesOf(ky.id, unitA)).toEqual([
        { value: '2.0000', description: 'only', position: 1, units: [unitB] },
      ]);
      // the replaced entries' unit rows went with them (CASCADE): by SELECT
      const orphans: Row[] = await dataSource.query(
        `SELECT COUNT(*) AS n FROM institutional_kpi_shared_contribution_units u
          WHERE NOT EXISTS (SELECT 1 FROM institutional_kpi_shared_contributions s WHERE s.id = u.shared_contribution_id)`,
      );
      expect(Number(orphans[0].n)).toBe(0);

      const typed = await refusal(
        service.save(dirA, ky.id, unitA, { rowVersion: 2, value: 9 }),
      );
      expect(failureRules(typed)).toEqual([['value', 'value_with_entries']]);

      const removed = await service.save(dirA, ky.id, unitA, {
        rowVersion: 2,
        sharedContributions: [],
      });
      expect(removed).toMatchObject({ value: null, rowVersion: 3 });
      expect(await entriesOf(ky.id, unitA)).toEqual([]);
      expect(
        await service.save(dirA, ky.id, unitA, { rowVersion: 3, value: 9 }),
      ).toMatchObject({ value: 9, rowVersion: 4 });
      expect(await historyOf(ky.id, unitA)).toHaveLength(4);
    });

    it('submit locks the entries with the report; an ODS admin edit replaces them and stays Submitted (ADMIN_EDIT)', async () => {
      const ky = await kpiYear({ joint: true });
      await service.submit(dirA, ky.id, unitA, {
        rowVersion: null,
        description: 'd',
        sharedContributions: [entry(1, [unitC]), entry(3, [unitE])],
        links: [LINK],
      });
      expect((await reportOf(ky.id, unitA))[0]).toMatchObject({
        status: 'SUBMITTED',
        value: '4.0000',
      });
      const locked = await refusal(
        service.save(dirA, ky.id, unitA, {
          rowVersion: 1,
          sharedContributions: [entry(9, [unitC])],
        }),
      );
      expect(locked.status).toBe(409);
      expect(await entriesOf(ky.id, unitA)).toHaveLength(2);

      const edited = await service.save(odsAdmin, ky.id, unitA, {
        rowVersion: 1,
        sharedContributions: [entry(5, [unitC], 'corrected')],
      });
      expect(edited).toMatchObject({ status: 'SUBMITTED', value: 5 });
      const history = await historyOf(ky.id, unitA);
      expect(history.map((h) => h.action)).toEqual(['SUBMIT', 'ADMIN_EDIT']);
      expect(history[1].changes.sharedContributions.new).toEqual([
        { value: 5, description: 'corrected', orgUnitIds: [unitC] },
      ]);
    });

    it('all or nothing: a failing entry-unit insert rolls back the report, the history and the entries', async () => {
      const ky = await kpiYear({ joint: true });
      const original = EntityManager.prototype.insert;
      const spy = jest
        .spyOn(EntityManager.prototype, 'insert')
        .mockImplementation(function (
          this: EntityManager,
          target: any,
          values: any,
        ) {
          if (target === KpiSharedContributionUnit)
            throw new Error('injected unit failure');
          return original.call(this, target, values);
        });
      try {
        await expect(
          service.save(dirA, ky.id, unitA, {
            rowVersion: null,
            sharedContributions: [entry(1, [unitC])],
          }),
        ).rejects.toThrow('injected unit failure');
      } finally {
        spy.mockRestore();
      }
      expect(await reportCount(ky.id)).toBe(0);
      expect(await countFor(ky.id)).toBe(0);
      expect(await historyOf(ky.id, unitA)).toHaveLength(0);
    });

    it('R-RPT-022 AC.2: reciprocal submitted entries (A: 4 naming B + 3 naming C = 7; B: 4 naming A) calculate to 11, nothing is subtracted', async () => {
      const ky = await kpiYear({ joint: true });
      await service.submit(dirA, ky.id, unitA, {
        rowVersion: null,
        description: 'A',
        sharedContributions: [entry(4, [unitB]), entry(3, [unitC])],
        links: [LINK],
      });
      await service.submit(dirB, ky.id, unitB, {
        rowVersion: null,
        description: 'B',
        sharedContributions: [entry(4, [unitA])],
        links: [LINK],
      });
      const rows: Row[] = await dataSource.query(
        `SELECT r.org_unit_id, r.status, r.value, s.value AS entry_value
           FROM institutional_kpi_reports r
           LEFT JOIN institutional_kpi_shared_contributions s ON s.report_id = r.id
          WHERE r.kpi_year_id = ?`,
        [ky.id],
      );
      const byUnit = new Map<number, Row[]>();
      for (const row of rows) {
        const list = byUnit.get(Number(row.org_unit_id)) ?? [];
        list.push(row);
        byUnit.set(Number(row.org_unit_id), list);
      }
      const reports = [...byUnit.values()].map((list) => ({
        orgUnitId: Number(list[0].org_unit_id),
        status: list[0].status,
        value: Number(list[0].value),
        entries: list.map((row) => ({
          value: Number(row.entry_value),
          orgUnitIds: [],
        })),
      }));
      const out = new KpiReportCalculator().compute(
        {
          target: null,
          targetMode: KpiTargetMode.ORGANIZATION,
          units: [unitA, unitB].map((orgUnitId) => ({
            orgUnitId,
            unitTarget: null,
          })),
          unitOfMeasure: { label: 'Count', code: 'COUNT', aggregation: 'SUM' },
          direction: {
            label: 'Increase',
            code: 'INCREASE',
            lowerIsBetter: false,
          },
          starValue: null,
          isStar: false,
        },
        reports,
      );
      expect(out.value).toBe(11);
    });

    it('R-RPT-017 AC.1 / R-KPI-012 / falsifier c: turning joint reporting OFF with one entry is 409 naming the count; after the entry is removed it succeeds', async () => {
      const ky = await kpiYear({ joint: true });
      await service.save(dirA, ky.id, unitA, {
        rowVersion: null,
        sharedContributions: [entry(1, [unitC])],
      });
      // child 4 refuses a joint-off edit with the real provider's count. The
      // refusal is asserted on the Published year (the state reports exist in).
      const toDraft = () =>
        dataSource.query(
          `UPDATE institutional_kpi_years SET status = 'DRAFT' WHERE id = ?`,
          [ky.id],
        );
      const versionOf = async (): Promise<number> =>
        Number(
          (
            await dataSource.query(
              'SELECT row_version FROM institutional_kpi_years WHERE id = ?',
              [ky.id],
            )
          )[0].row_version,
        );
      const jointOff = async () =>
        kpiWrite.update(ky.id, {
          rowVersion: await versionOf(),
          jointReporting: false,
        } as unknown as UpdateKpiDto);
      const jointOf = async (): Promise<number> =>
        Number(
          (
            await dataSource.query(
              'SELECT joint_reporting FROM institutional_kpi_years WHERE id = ?',
              [ky.id],
            )
          )[0].joint_reporting,
        );

      const refused = await refusal(jointOff());
      expect(refused.status).toBe(409);
      expect(refused.message).toMatchObject({
        field: 'jointReporting',
        sharedContributions: 1,
      });
      expect(await jointOf()).toBe(1);

      await service.save(dirA, ky.id, unitA, {
        rowVersion: 1,
        sharedContributions: [],
      });
      expect(await countFor(ky.id)).toBe(0);
      // Observed: with no entries left, the same edit on the Published year is
      // still refused, now for `published_incomplete` (this minimal fixture is
      // not complete), so the success half runs on the year turned Draft by SQL.
      const incomplete = await refusal(jointOff());
      expect(incomplete.message).toMatchObject({
        rule: 'published_incomplete',
      });
      expect(await jointOf()).toBe(1);
      await toDraft();
      await jointOff();
      expect(await jointOf()).toBe(0);
    });
  });
});
