// @akili-spec institutional-performance/kpi-reporting
import 'reflect-metadata';
import 'dotenv/config';
import { Global, Module } from '@nestjs/common';
import { RouterModule } from '@nestjs/core';
import { Test, TestingModule } from '@nestjs/testing';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { KpiReportingModule } from '../src/domain/entities/kpi-reporting/kpi-reporting.module';
import { InstitutionalKpisModule } from '../src/domain/entities/institutional-kpis/institutional-kpis.module';
import { EntitiesModule } from '../src/domain/entities/entities.module';
import { route } from '../src/domain/routes/main.routes';
import { CurrentUserUtil } from '../src/domain/shared/utils/current-user.util';
import { SetUpInterceptor } from '../src/domain/shared/Interceptors/setup.interceptor';
import { createStfDataSource } from './support/strategy-framework-fixtures';

/**
 * T-02: KPI report tables and module shell, on the scratch database
 * (R-RPT-005 AC.1 storage half, R-RPT-009, NFR-RPT-003; KZ-001: assertions
 * are on database rows and error codes, not on call sequences).
 *
 * KZ-017, what this file cannot reach: it boots `KpiReportingModule` through
 * the Nest container with `CurrentUserUtil` replaced, plus the real route
 * tree, so it proves the module resolves with its three imports and that the
 * route node exists. It does NOT prove `EntitiesModule` imports it (checked by
 * metadata below) nor that the endpoint is reachable (the shell has no
 * controller; `test:e2e app.e2e-spec` boots the full app). Writes: one report
 * and one history row on an existing KPI-year/unit/user, deleted in
 * `afterAll`. `foreign_key_checks` is asserted to be 1 on the same session.
 */
describe('KPI reports schema and module shell (T-02)', () => {
  let dataSource: DataSource;
  let moduleRef: TestingModule;
  let kpiYearId: number;
  let otherKpiYearId: number;
  let orgUnitId: number;
  let userId: number;
  const reportIds: number[] = [];

  const insertReport = (
    yearId: number,
    unitId: number,
    by: number | string = userId,
  ) =>
    dataSource.query(
      `INSERT INTO institutional_kpi_reports (kpi_year_id, org_unit_id, last_saved_by, last_saved_at, last_saved_capacity)
       VALUES (?, ?, ?, NOW(), 'UNIT')`,
      [yearId, unitId, by],
    );

  beforeAll(async () => {
    dataSource = await createStfDataSource('kpi-reporting-schema');

    @Global()
    @Module({
      providers: [{ provide: CurrentUserUtil, useValue: { user_id: 1 } }],
      exports: [CurrentUserUtil],
    })
    class KpiReportingTestGlobalModule {}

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
        KpiReportingTestGlobalModule,
        KpiReportingModule,
        RouterModule.register(route),
      ],
    })
      .overrideInterceptor(SetUpInterceptor)
      .useValue({ intercept: (_ctx, next) => next.handle() })
      .compile();
    await moduleRef.init();

    const years: { id: string }[] = await dataSource.query(
      `SELECT id FROM institutional_kpi_years ORDER BY id LIMIT 2`,
    );
    expect(years.length).toBe(2);
    kpiYearId = Number(years[0].id);
    otherKpiYearId = Number(years[1].id);
    const [unit] = await dataSource.query(
      `SELECT id FROM org_units ORDER BY id LIMIT 1`,
    );
    orgUnitId = Number(unit.id);
    const [user] = await dataSource.query(
      `SELECT sec_user_id FROM sec_users ORDER BY sec_user_id LIMIT 1`,
    );
    userId = Number(user.sec_user_id);
  }, 120000);

  afterAll(async () => {
    try {
      if (dataSource?.isInitialized) {
        await dataSource.query(
          `DELETE FROM institutional_kpi_report_history WHERE report_id IN (SELECT id FROM institutional_kpi_reports WHERE kpi_year_id IN (?, ?))`,
          [kpiYearId, otherKpiYearId],
        );
        await dataSource.query(
          `DELETE FROM institutional_kpi_reports WHERE kpi_year_id IN (?, ?)`,
          [kpiYearId, otherKpiYearId],
        );
      }
    } finally {
      if (moduleRef) await moduleRef.close();
      if (dataSource?.isInitialized) await dataSource.destroy();
    }
  });

  it('boots KpiReportingModule with its three imports', () => {
    const imports = Reflect.getMetadata('imports', KpiReportingModule);
    expect(imports).toContain(InstitutionalKpisModule);
    expect(imports).toHaveLength(3);
    expect(moduleRef.get(KpiReportingModule)).toBeInstanceOf(
      KpiReportingModule,
    );
  });

  it('registers the module in the route tree at kpi-reporting and in EntitiesModule (KZ-017)', () => {
    const node = (route as { path: string; module?: unknown }[]).find(
      (r) => r.path === 'kpi-reporting',
    );
    expect(node?.module).toBe(KpiReportingModule);
    expect(Reflect.getMetadata('imports', EntitiesModule)).toContain(
      KpiReportingModule,
    );
  });

  it('runs with foreign_key_checks = 1 on this session (disqualifier)', async () => {
    const [row] = await dataSource.query(`SELECT @@foreign_key_checks AS fk`);
    expect(Number(row.fk)).toBe(1);
  });

  it('creates the unique key and the bigint user columns', async () => {
    const idx: {
      INDEX_NAME: string;
      COLUMN_NAME: string;
      NON_UNIQUE: number;
    }[] = await dataSource.query(
      `SELECT INDEX_NAME, COLUMN_NAME, NON_UNIQUE FROM information_schema.STATISTICS
         WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'institutional_kpi_reports' AND INDEX_NAME = 'uq_kpi_report_year_unit'
         ORDER BY SEQ_IN_INDEX`,
    );
    expect(idx.map((i) => i.COLUMN_NAME)).toEqual([
      'kpi_year_id',
      'org_unit_id',
    ]);
    expect(idx.every((i) => Number(i.NON_UNIQUE) === 0)).toBe(true);
    const cols: { COLUMN_NAME: string; DATA_TYPE: string }[] =
      await dataSource.query(
        `SELECT COLUMN_NAME, DATA_TYPE FROM information_schema.COLUMNS
         WHERE TABLE_SCHEMA = DATABASE() AND (
           (TABLE_NAME = 'institutional_kpi_reports' AND COLUMN_NAME IN ('last_saved_by','submitted_by'))
        OR (TABLE_NAME = 'institutional_kpi_report_history' AND COLUMN_NAME = 'sec_user_id'))`,
      );
    expect(cols).toHaveLength(3);
    for (const c of cols) expect(c.DATA_TYPE).toBe('bigint');
  });

  it('every foreign key of the two tables is RESTRICT', async () => {
    const rules: { DELETE_RULE: string }[] = await dataSource.query(
      `SELECT DELETE_RULE FROM information_schema.REFERENTIAL_CONSTRAINTS
       WHERE CONSTRAINT_SCHEMA = DATABASE() AND TABLE_NAME IN ('institutional_kpi_reports','institutional_kpi_report_history')`,
    );
    expect(rules).toHaveLength(5);
    for (const r of rules) expect(r.DELETE_RULE).toBe('RESTRICT');
  });

  it('refuses a second report for the same KPI-year and unit with ER_DUP_ENTRY', async () => {
    const first = await insertReport(kpiYearId, orgUnitId);
    reportIds.push(Number(first.insertId));
    await expect(insertReport(kpiYearId, orgUnitId)).rejects.toMatchObject({
      code: 'ER_DUP_ENTRY',
    });
    // another KPI-year with the same unit is allowed
    const other = await insertReport(otherKpiYearId, orgUnitId);
    reportIds.push(Number(other.insertId));
  });

  it('refuses deleting a KPI-year that has a report, and a report that has history (RESTRICT)', async () => {
    await expect(
      dataSource.query(`DELETE FROM institutional_kpi_years WHERE id = ?`, [
        kpiYearId,
      ]),
    ).rejects.toMatchObject({ code: 'ER_ROW_IS_REFERENCED_2' });
    await dataSource.query(
      `INSERT INTO institutional_kpi_report_history (report_id, action, sec_user_id, user_name, carnet, capacity, changes)
       VALUES (?, 'SAVE_DRAFT', ?, 'Test User', NULL, 'Admin', JSON_OBJECT())`,
      [reportIds[0], userId],
    );
    await expect(
      dataSource.query(`DELETE FROM institutional_kpi_reports WHERE id = ?`, [
        reportIds[0],
      ]),
    ).rejects.toMatchObject({ code: 'ER_ROW_IS_REFERENCED_2' });
    const [h] = await dataSource.query(
      `SELECT recorded_at, created_at FROM institutional_kpi_report_history WHERE report_id = ?`,
      [reportIds[0]],
    );
    expect(h.recorded_at).toBeInstanceOf(Date);
  });

  it('refuses a user id that is not in sec_users (FK enforced)', async () => {
    await expect(
      insertReport(otherKpiYearId, orgUnitId + 100000, 999999999999),
    ).rejects.toMatchObject({
      code: expect.stringMatching(/^ER_NO_REFERENCED_ROW/),
    });
  });
});
