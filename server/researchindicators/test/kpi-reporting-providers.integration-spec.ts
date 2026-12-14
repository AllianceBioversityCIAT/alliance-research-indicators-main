// @akili-spec institutional-performance/kpi-reporting
import 'reflect-metadata';
import 'dotenv/config';
import { Global, HttpException, Module } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { KpiReportingModule } from '../src/domain/entities/kpi-reporting/kpi-reporting.module';
import { KpiWriteService } from '../src/domain/entities/institutional-kpis/kpi-write.service';
import { KpiReportCountRegistry } from '../src/domain/entities/institutional-kpis/kpi-report-count.registry';
import { KpiReportLookup } from '../src/domain/entities/institutional-kpis/kpi-report-lookup';
import { SetUpInterceptor } from '../src/domain/shared/Interceptors/setup.interceptor';
import { CurrentUserUtil } from '../src/domain/shared/utils/current-user.util';
import { OrgFixtures } from './support/org-structure-fixtures';
import {
  createStfDataSource,
  StrategyFrameworkFixtures,
} from './support/strategy-framework-fixtures';

/**
 * kpi-reporting T-08: the report-count provider and the report-lookup provider
 * through the REAL module graph (`KpiReportingModule` -> `InstitutionalKpisModule`)
 * on the local scratch MySQL. Assertions are on what child 4's real
 * `KpiWriteService` throws / returns and on rows read back with SELECT.
 *
 * KZ-017, what this file cannot reach: no controller or HTTP stack, so "409"
 * is the `ConflictException` the service throws (T-10/T-11 own the status
 * mapping); the joint-off block is proven with real entries in
 * `kpi-reporting-write.integration-spec.ts` (T-17); the caller is not authenticated.
 *
 * Isolation: own portfolio, KPIs, KPI-years, units, one sec_user (prefix
 * `__KR8_`, sec_users 9_108_000_001); deletes exactly those ids in afterAll.
 * Report rows are inserted by SQL (this suite proves the read side).
 */

const PREFIX = '__KR8_';
const USER_ID = 9108000001;
const UOM_COUNT = 2;

type Row = Record<string, any>;

describe('Report-count and report-lookup providers on the scratch schema (kpi-reporting T-08)', () => {
  let dataSource: DataSource;
  let moduleRef: TestingModule;
  let kpiWrite: KpiWriteService;
  let counts: KpiReportCountRegistry;
  let lookup: KpiReportLookup;
  let org: OrgFixtures;
  let sf: StrategyFrameworkFixtures;

  let portfolioId: number;
  let indicatorId: number;
  let YEAR: number;
  let unitA: number;
  let unitB: number;
  let nextKpiNumber = 1;
  const kpiYearIds: number[] = [];
  const kpiIds: number[] = [];

  const kpiYear = async (
    opts: { status?: 'DRAFT' | 'PUBLISHED'; units?: number[] } = {},
  ): Promise<number> => {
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
       VALUES (?, ?, ?, ?, 'KR8 statement', ?, 'ORGANIZATION', 0, ?, NOW())`,
      [
        Number(kpi.insertId),
        portfolioId,
        YEAR,
        indicatorId,
        UOM_COUNT,
        opts.status ?? 'DRAFT',
      ],
    );
    const id = Number(row.insertId);
    kpiYearIds.push(id);
    for (const [index, orgUnitId] of (opts.units ?? [unitA, unitB]).entries()) {
      await dataSource.query(
        `INSERT INTO institutional_kpi_year_units (kpi_year_id, org_unit_id, position, created_at)
         VALUES (?, ?, ?, NOW())`,
        [id, orgUnitId, index + 1],
      );
    }
    return id;
  };

  const report = async (
    kpiYearId: number,
    unitId: number,
    status: 'DRAFT' | 'SUBMITTED',
  ): Promise<void> => {
    await dataSource.query(
      `INSERT INTO institutional_kpi_reports
         (kpi_year_id, org_unit_id, status, value, row_version, last_saved_by, last_saved_at, last_saved_capacity, created_at)
       VALUES (?, ?, ?, 1, 1, ?, NOW(), 'UNIT', NOW())`,
      [kpiYearId, unitId, status, USER_ID],
    );
  };

  const rowVersionOf = async (kpiYearId: number): Promise<number> =>
    Number(
      (
        await dataSource.query(
          'SELECT row_version FROM institutional_kpi_years WHERE id = ?',
          [kpiYearId],
        )
      )[0].row_version,
    );
  const exists = async (kpiYearId: number): Promise<boolean> =>
    (
      await dataSource.query(
        'SELECT id FROM institutional_kpi_years WHERE id = ?',
        [kpiYearId],
      )
    ).length === 1;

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

  beforeAll(async () => {
    dataSource = await createStfDataSource('kpi-reporting-providers');
    sf = new StrategyFrameworkFixtures(dataSource);
    org = new OrgFixtures(dataSource, PREFIX);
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
    class Kr8GlobalModule {}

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
        Kr8GlobalModule,
        KpiReportingModule,
      ],
    })
      .overrideInterceptor(SetUpInterceptor)
      .useValue({ intercept: (_ctx, next) => next.handle() })
      .compile();
    await moduleRef.init();
    kpiWrite = moduleRef.get(KpiWriteService, { strict: false });
    counts = moduleRef.get(KpiReportCountRegistry, { strict: false });
    lookup = moduleRef.get(KpiReportLookup, { strict: false });

    portfolioId = await sf.portfolio('KR8');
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

    const DA = await org.staff('DA', 'Dir', 'Alpha', true);
    const DB = await org.staff('DB', 'Dir', 'Beta', true);
    const version = (name: string, acronym: string, directorCarnet: string) => [
      { from: 2020, to: null, name, acronym, directorCarnet },
    ];
    unitA = await org.unit('A', version('KR8 Unit A', 'KRA', DA));
    unitB = await org.unit('B', version('KR8 Unit B', 'KRB', DB));
    await dataSource.query(
      `INSERT INTO sec_users (sec_user_id, first_name, last_name, email, carnet, created_at)
       VALUES (?, 'Dana', 'Alpha', 'kr8_1@example.org', ?, NOW())`,
      [USER_ID, DA],
    );
  }, 120000);

  afterAll(async () => {
    try {
      if (dataSource?.isInitialized) {
        if (kpiYearIds.length > 0) {
          const marks = kpiYearIds.map(() => '?').join(', ');
          await dataSource.query(
            `DELETE FROM institutional_kpi_report_history WHERE report_id IN
               (SELECT id FROM institutional_kpi_reports WHERE kpi_year_id IN (${marks}))`,
            kpiYearIds,
          );
          for (const table of [
            'institutional_kpi_reports',
            'institutional_kpi_year_units',
          ]) {
            await dataSource.query(
              `DELETE FROM ${table} WHERE kpi_year_id IN (${marks})`,
              kpiYearIds,
            );
          }
          await dataSource.query(
            `DELETE FROM institutional_kpi_change_log WHERE kpi_id IN (${kpiIds.map(() => '?').join(', ')})`,
            kpiIds,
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
        await dataSource.query(
          `DELETE FROM sec_users WHERE sec_user_id = ? AND email LIKE 'kr8\\_%'`,
          [USER_ID],
        );
        await org?.cleanup();
        await sf?.cleanup();
      }
    } finally {
      if (moduleRef) await moduleRef.close();
      if (dataSource?.isInitialized) await dataSource.destroy();
    }
  });

  it('registers both providers on child 4 ports through the module graph', () => {
    expect(counts.getConsumerNames()).toContain('KPI reporting');
    expect(lookup.getConsumerNames()).toContain('KPI reporting');
  });

  it('R-RPT-017: the registry counts Draft and Submitted rows per KPI-year by SELECT; sharedContributions is 0', async () => {
    const none = await kpiYear();
    const one = await kpiYear();
    const two = await kpiYear();
    await report(one, unitA, 'DRAFT');
    await report(two, unitA, 'SUBMITTED');
    await report(two, unitB, 'DRAFT');
    const result = await counts.countByKpiYearIds([none, one, two]);
    expect(result[none]).toEqual({ reports: 0, sharedContributions: 0 });
    expect(result[one]).toEqual({ reports: 1, sharedContributions: 0 });
    expect(result[two]).toEqual({ reports: 2, sharedContributions: 0 });
  });

  it('R-RPT-017 AC.1: deleting a KPI-year with one Draft report is 409 and the row stays', async () => {
    const id = await kpiYear();
    await report(id, unitA, 'DRAFT');
    const refused = await refusal(kpiWrite.delete(id, await rowVersionOf(id)));
    expect(refused.status).toBe(409);
    expect(refused.message).toMatchObject({ reports: 1 });
    expect(await exists(id)).toBe(true);
  });

  it('control: deleting a KPI-year with no report succeeds', async () => {
    const id = await kpiYear();
    await kpiWrite.delete(id, await rowVersionOf(id));
    expect(await exists(id)).toBe(false);
  });

  it('R-RPT-001 AC.2: Back to draft with a Draft report is 409 and the year stays published', async () => {
    const id = await kpiYear({ status: 'PUBLISHED' });
    await report(id, unitA, 'DRAFT');
    const refused = await refusal(
      kpiWrite.unpublish(id, await rowVersionOf(id)),
    );
    expect(refused.status).toBe(409);
    const [row] = await dataSource.query(
      'SELECT status FROM institutional_kpi_years WHERE id = ?',
      [id],
    );
    expect(row.status).toBe('PUBLISHED');
  });

  it('R-RPT-001 AC.2: Back to draft with a Submitted report is 409 too', async () => {
    const id = await kpiYear({ status: 'PUBLISHED' });
    await report(id, unitB, 'SUBMITTED');
    const refused = await refusal(
      kpiWrite.unpublish(id, await rowVersionOf(id)),
    );
    expect(refused.status).toBe(409);
  });

  it('control: Back to draft with no report succeeds', async () => {
    const id = await kpiYear({ status: 'PUBLISHED' });
    await kpiWrite.unpublish(id, await rowVersionOf(id));
    const [row] = await dataSource.query(
      'SELECT status FROM institutional_kpi_years WHERE id = ?',
      [id],
    );
    expect(row.status).toBe('DRAFT');
  });

  it('R-RPT-016 AC.1: removing a unit that has a Draft report is 409 naming Draft; a Not-started unit is removable', async () => {
    const id = await kpiYear();
    await report(id, unitA, 'DRAFT');
    const found = await lookup.findByKpiYearUnits(id, [unitA, unitB]);
    expect(found).toEqual([{ orgUnitId: unitA, status: 'DRAFT' }]);

    const refused = await refusal(
      kpiWrite.update(id, {
        rowVersion: await rowVersionOf(id),
        units: [{ orgUnitId: unitB }],
      } as any),
    );
    expect(refused.status).toBe(409);
    expect(JSON.stringify(refused.message)).toContain('Draft report');
    expect(refused.message).toMatchObject({ rule: 'unit_has_report' });

    // unit B has no report (Not started): removing it is allowed.
    await kpiWrite.update(id, {
      rowVersion: await rowVersionOf(id),
      units: [{ orgUnitId: unitA }],
    } as any);
    const units = await dataSource.query(
      'SELECT org_unit_id FROM institutional_kpi_year_units WHERE kpi_year_id = ?',
      [id],
    );
    expect(units.map((u: Row) => Number(u.org_unit_id))).toEqual([unitA]);
  });

  it('R-RPT-016: a Submitted report is named Submitted', async () => {
    const id = await kpiYear();
    await report(id, unitB, 'SUBMITTED');
    const refused = await refusal(
      kpiWrite.update(id, {
        rowVersion: await rowVersionOf(id),
        units: [{ orgUnitId: unitA }],
      } as any),
    );
    expect(refused.status).toBe(409);
    expect(JSON.stringify(refused.message)).toContain('Submitted report');
  });
});
