// @akili-spec institutional-performance/institutional-indicators
import 'reflect-metadata';
import 'dotenv/config';
import { Global, Module } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { InstitutionalKpisModule } from '../../src/domain/entities/institutional-kpis/institutional-kpis.module';
import { SetUpInterceptor } from '../../src/domain/shared/Interceptors/setup.interceptor';
import { CurrentUserUtil } from '../../src/domain/shared/utils/current-user.util';
import { StrategyFrameworkFixtures } from './strategy-framework-fixtures';

/**
 * Harness shared by the T-09 read specs (read + timing). Boots the real
 * `InstitutionalKpisModule` through the Nest container on an already-open
 * scratch DataSource with `CurrentUserUtil` replaced (no HTTP stack, T-11).
 * Only `__T10_` portfolios are written (the framework fixtures' prefix).
 */

export const UOM_COUNT = 2;
export const DIRECTION = 8;
export const FREQUENCY = 14;
export const LEVEL_STRATEGIC = 15;

export const bootKpiModule = async (
  dataSource: DataSource,
): Promise<TestingModule> => {
  @Global()
  @Module({
    providers: [{ provide: CurrentUserUtil, useValue: { user_id: 1 } }],
    exports: [CurrentUserUtil],
  })
  class KpiTestGlobalModule {}

  const moduleRef = await Test.createTestingModule({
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
      KpiTestGlobalModule,
      InstitutionalKpisModule,
    ],
  })
    .overrideInterceptor(SetUpInterceptor)
    .useValue({ intercept: (_ctx, next) => next.handle() })
    .compile();
  await moduleRef.init();
  return moduleRef;
};

export interface KpiWorld {
  portfolioId: number;
  /** Indicator elements under one area; `indicatorD` never gets a KPI. */
  indicatorA: number;
  indicatorB: number;
  indicatorC: number;
  indicatorD: number;
  objective: Record<string, number>;
}

/** One portfolio (2026-2030), an area, four indicators and IOBs per year. */
export const createKpiWorld = async (
  dataSource: DataSource,
  fixtures: StrategyFrameworkFixtures,
  suffix: string,
  objectives: Record<number, string[]> = { 2026: ['IOB-A', 'IOB-B'] },
): Promise<KpiWorld> => {
  const portfolioId = await fixtures.portfolio(`KPIR-${suffix}`);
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
  const l1 = await level(1, 0);
  const l2 = await level(2, 1);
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
  const root = await element(l1, null, '1');
  const indicatorA = await element(l2, root, '1.2');
  const indicatorB = await element(l2, root, '1.10');
  const indicatorC = await element(l2, root, '1.11');
  const indicatorD = await element(l2, root, '1.12');
  const objective: Record<string, number> = {};
  for (const [year, codes] of Object.entries(objectives)) {
    for (const code of codes) {
      objective[`${year}:${code}`] = Number(
        (
          await dataSource.query(
            `INSERT INTO institutional_objectives (portfolio_id, year, code, statement, created_at)
             VALUES (?, ?, ?, 'objective', NOW())`,
            [portfolioId, Number(year), code],
          )
        ).insertId,
      );
    }
  }
  return {
    portfolioId,
    indicatorA,
    indicatorB,
    indicatorC,
    indicatorD,
    objective,
  };
};

/**
 * Set-based seed of `count` KPIs (identity + one KPI year + two people + three
 * units each) into a portfolio-year, numbered from `firstNumber`. Raw SQL:
 * this is a load fixture, not a write-path test.
 */
export const bulkSeedKpis = async (
  dataSource: DataSource,
  world: KpiWorld,
  year: number,
  count: number,
  firstNumber: number,
  carnet: string,
): Promise<void> => {
  const numbers = Array.from({ length: count }, (_, i) => firstNumber + i);
  const identityMarks = numbers.map(() => '(?, ?, ?, NOW(), 1)').join(', ');
  await dataSource.query(
    `INSERT INTO institutional_kpis (portfolio_id, number, code, created_at, is_active)
     VALUES ${identityMarks}`,
    numbers.flatMap((n) => [
      world.portfolioId,
      n,
      `KPI-${String(n).padStart(3, '0')}`,
    ]),
  );
  const indicators = [world.indicatorA, world.indicatorB, world.indicatorC];
  await dataSource.query(
    `INSERT INTO institutional_kpi_years
       (kpi_id, portfolio_id, year, indicator_element_id, statement,
        unit_value_id, direction_value_id, frequency_value_id, level_value_id,
        baseline, target_value, present_to_smt, row_version, created_at, is_active)
     SELECT k.id, k.portfolio_id, ?, ELT(1 + (k.number % 3), ?, ?, ?),
            CONCAT('Seeded statement ', k.number),
            ?, ?, ?, ?, '10', 12.0000, IF(k.number % 7 = 0 AND k.number % 3 <> 0, 1, 0), 1, NOW(), 1
       FROM institutional_kpis k
      WHERE k.portfolio_id = ? AND k.number BETWEEN ? AND ?`,
    [
      year,
      ...indicators,
      UOM_COUNT,
      DIRECTION,
      FREQUENCY,
      LEVEL_STRATEGIC,
      world.portfolioId,
      firstNumber,
      firstNumber + count - 1,
    ],
  );
  const range = [world.portfolioId, year, firstNumber, firstNumber + count - 1];
  const scope = `FROM institutional_kpi_years y JOIN institutional_kpis k ON k.id = y.kpi_id
                  WHERE y.portfolio_id = ? AND y.year = ? AND k.number BETWEEN ? AND ?`;
  for (const [role, position] of [
    ['OWNER', 0],
    ['CUSTODIAN', 0],
  ] as const) {
    await dataSource.query(
      `INSERT INTO institutional_kpi_year_people (kpi_year_id, role, staff_carnet, position, created_at, is_active)
       SELECT y.id, ?, ?, ?, NOW(), 1 ${scope}`,
      [role, carnet, position, ...range],
    );
  }
  for (const [position, orgUnitId] of [1, 2, 3].entries()) {
    await dataSource.query(
      `INSERT INTO institutional_kpi_year_units (kpi_year_id, org_unit_id, unit_target, position, created_at, is_active)
       SELECT y.id, ?, NULL, ?, NOW(), 1 ${scope}`,
      [orgUnitId, position, ...range],
    );
  }
};

/** Deletes every KPI row of the given portfolios, children first. */
export const deleteKpiRows = async (
  dataSource: DataSource,
  portfolioIds: number[],
): Promise<void> => {
  if (portfolioIds.length === 0) return;
  const marks = portfolioIds.map(() => '?').join(', ');
  await dataSource.query(
    `DELETE p FROM institutional_kpi_year_people p
       JOIN institutional_kpi_years y ON y.id = p.kpi_year_id
      WHERE y.portfolio_id IN (${marks})`,
    portfolioIds,
  );
  await dataSource.query(
    `DELETE u FROM institutional_kpi_year_units u
       JOIN institutional_kpi_years y ON y.id = u.kpi_year_id
      WHERE y.portfolio_id IN (${marks})`,
    portfolioIds,
  );
  for (const table of [
    'institutional_kpi_change_log',
    'institutional_kpi_year_settings',
    'institutional_kpi_years',
    'institutional_kpis',
  ]) {
    await dataSource.query(
      `DELETE FROM ${table} WHERE portfolio_id IN (${marks})`,
      portfolioIds,
    );
  }
};

/**
 * Counts every statement the DataSource sends (TypeORM calls
 * `logger.logQuery` for each one, whatever `logging` says). Returns `stop`,
 * which restores the original logger and the counted statements.
 */
export const countQueries = (
  dataSource: DataSource,
): { stop: () => string[] } => {
  const holder = dataSource as unknown as { logger: unknown };
  const original = holder.logger;
  const seen: string[] = [];
  holder.logger = {
    logQuery: (query: string) => {
      seen.push(query);
    },
    logQueryError: () => undefined,
    logQuerySlow: () => undefined,
    logSchemaBuild: () => undefined,
    logMigration: () => undefined,
    log: () => undefined,
  };
  return {
    stop: () => {
      holder.logger = original;
      return seen;
    },
  };
};
