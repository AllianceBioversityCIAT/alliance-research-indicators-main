// @akili-spec institutional-performance/kpi-reporting (T-03)
import 'reflect-metadata';
import 'dotenv/config';
import { Global, Module } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DataSource, QueryRunner } from 'typeorm';
import {
  removeKpiReportingAttributesSeed,
  seedKpiReportingAttributes,
} from '../src/db/seeds/kpi-list-attributes.seed';
import { ControlListsModule } from '../src/domain/entities/control-lists/control-lists.module';
import { ControlListsService } from '../src/domain/entities/control-lists/control-lists.service';
import { ReportingSwitchResolver } from '../src/domain/entities/kpi-reporting/reporting-switch.resolver';
import { CurrentUserUtil } from '../src/domain/shared/utils/current-user.util';
import { SetUpInterceptor } from '../src/domain/shared/Interceptors/setup.interceptor';
import { createStfDataSource } from './support/strategy-framework-fixtures';

/**
 * T-03 on the scratch database (R-RPT-010 AC.4 data half, R-RPT-002 AC.2/3,
 * DC-8, B-11; KZ-001: assertions are on DB rows).
 *
 * Expected values are literals written here, not read from the seed module.
 * Mutating seed cases run inside ONE transaction rolled back in `afterEach`.
 * Own rows only (forward note from T-02): the switch row is read, flipped and
 * restored by its key; the B-11 values carry the `__T03_B11_` code prefix and
 * are deleted by those ids.
 *
 * KZ-017, what this cannot reach: it does not run the migration classes
 * (`npm run migration:test:execute` / `revert` do); the B-11 case reaches
 * `ControlListsService.createValue`, not the HTTP controller or its guards.
 */
describe('KPI reporting attributes, switch and B-11 (T-03)', () => {
  let dataSource: DataSource;
  let moduleRef: TestingModule;
  let runner: QueryRunner;
  const createdValueIds: number[] = [];
  const PREFIX = '__T03_B11_';

  const storedFor = async (valueId: number, key: string) => {
    const found = await runner.query(
      `SELECT v.value FROM control_list_value_attributes v
       JOIN control_list_attributes a ON a.id = v.attribute_id
       WHERE v.value_id = ? AND a.attr_key = ?`,
      [valueId, key],
    );
    return found.length ? found[0].value : 'NO-ROW';
  };

  beforeAll(async () => {
    dataSource = await createStfDataSource('kpi-reporting-attributes-switch');

    @Global()
    @Module({
      providers: [
        {
          provide: CurrentUserUtil,
          useValue: { user_id: 1, audit: () => ({ created_by: 1 }) },
        },
      ],
      exports: [CurrentUserUtil],
    })
    class T03GlobalModule {}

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
        T03GlobalModule,
        ControlListsModule,
      ],
    })
      .overrideInterceptor(SetUpInterceptor)
      .useValue({ intercept: (_ctx, next) => next.handle() })
      .compile();
    await moduleRef.init();
  }, 120000);

  beforeEach(async () => {
    runner = dataSource.createQueryRunner();
    await runner.connect();
    await runner.startTransaction();
  });

  afterEach(async () => {
    await runner.rollbackTransaction();
    await runner.release();
  });

  afterAll(async () => {
    try {
      if (dataSource?.isInitialized && createdValueIds.length) {
        await dataSource.query(
          `DELETE FROM control_list_value_attributes WHERE value_id IN (?)`,
          [createdValueIds],
        );
        await dataSource.query(
          `DELETE FROM control_list_values WHERE id IN (?)`,
          [createdValueIds],
        );
      }
    } finally {
      if (moduleRef) await moduleRef.close();
      if (dataSource?.isInitialized) await dataSource.destroy();
    }
  });

  describe('seed (inside a rolled-back transaction)', () => {
    it('inserts 2 attributes and 10 rows, then 0 and 0', async () => {
      await removeKpiReportingAttributesSeed(runner);
      const first = await seedKpiReportingAttributes(runner);
      const second = await seedKpiReportingAttributes(runner);
      console.log(
        `[T-03 seed] first run ${JSON.stringify(first)}, second run ${JSON.stringify(second)}`,
      );
      expect(first).toEqual({ attributes: 2, valueRows: 10 });
      expect(second).toEqual({ attributes: 0, valueRows: 0 });
    });

    it('stores each unit of measure and direction against its own value id', async () => {
      await removeKpiReportingAttributesSeed(runner);
      await seedKpiReportingAttributes(runner);
      // 1 Percentage, 2 Count, 3 Days, 4 Score, 5 USD, 6 Ratio, 7 Yes/No
      const aggregation: Record<number, string> = {
        1: 'AVERAGE',
        2: 'SUM',
        3: 'AVERAGE',
        4: 'AVERAGE',
        5: 'SUM',
        6: 'AVERAGE',
        7: 'ALL_YES',
      };
      for (const [id, expected] of Object.entries(aggregation)) {
        expect([id, await storedFor(Number(id), 'aggregation')]).toEqual([
          id,
          expected,
        ]);
      }
      // 8 Increase, 9 Decrease, 10 Maintain within range
      const lower: Record<number, string> = {
        8: 'false',
        9: 'true',
        10: 'false',
      };
      for (const [id, expected] of Object.entries(lower)) {
        expect([id, await storedFor(Number(id), 'lower_is_better')]).toEqual([
          id,
          expected,
        ]);
      }
      const defs = await runner.query(
        `SELECT list_id, attr_key, data_type, is_required, is_system, default_value, choices
         FROM control_list_attributes WHERE attr_key IN ('aggregation','lower_is_better') ORDER BY list_id`,
      );
      expect(
        defs.map((d: any) => [
          Number(d.list_id),
          d.attr_key,
          d.data_type,
          Number(d.is_required),
          Number(d.is_system),
          d.default_value,
        ]),
      ).toEqual([
        [1, 'aggregation', 'CHOICE', 1, 1, 'SUM'],
        [2, 'lower_is_better', 'BOOLEAN', 1, 1, 'false'],
      ]);
      // the json column is parsed by the driver
      expect(defs[0].choices).toEqual(['SUM', 'AVERAGE', 'ALL_YES']);
    });

    it('still gives Days its aggregation when its code was renamed (by id, not code)', async () => {
      await runner.query(
        `UPDATE control_list_values SET code = 'UOM-99' WHERE id = 3`,
      );
      await removeKpiReportingAttributesSeed(runner);
      await seedKpiReportingAttributes(runner);
      expect(await storedFor(3, 'aggregation')).toBe('AVERAGE');
    });

    it('fails naming value 3 when it sits in list 2, and writes nothing', async () => {
      await removeKpiReportingAttributesSeed(runner);
      await runner.query(
        `UPDATE control_list_values SET list_id = 2 WHERE id = 3`,
      );
      await expect(seedKpiReportingAttributes(runner)).rejects.toThrow(
        /value id 3 belongs to list 2, expected 1/,
      );
      const [row] = await runner.query(
        `SELECT COUNT(*) AS n FROM control_list_attributes WHERE attr_key IN ('aggregation','lower_is_better')`,
      );
      expect(Number(row.n)).toBe(0);
    });
  });

  describe('KPI.REPORTING_OPEN switch (DC-8, K-016)', () => {
    it('is seeded off, and flipping it between two calls is seen by the second call', async () => {
      const resolver = new ReportingSwitchResolver(dataSource);
      const [before] = await dataSource.query(
        `SELECT simple_value, is_active FROM app_config WHERE \`key\` = 'KPI.REPORTING_OPEN'`,
      );
      expect(before).toBeDefined();
      try {
        await dataSource.query(
          `UPDATE app_config SET simple_value = 'false', is_active = 1 WHERE \`key\` = 'KPI.REPORTING_OPEN'`,
        );
        const first = await resolver.isOpen();
        await dataSource.query(
          `UPDATE app_config SET simple_value = ' TRUE ' WHERE \`key\` = 'KPI.REPORTING_OPEN'`,
        );
        const second = await resolver.isOpen();
        await dataSource.query(
          `UPDATE app_config SET simple_value = 'yes' WHERE \`key\` = 'KPI.REPORTING_OPEN'`,
        );
        const third = await resolver.isOpen();
        await dataSource.query(
          `UPDATE app_config SET simple_value = 'true', is_active = 0 WHERE \`key\` = 'KPI.REPORTING_OPEN'`,
        );
        const fourth = await resolver.isOpen();
        expect([first, second, third, fourth]).toEqual([
          false,
          true,
          false,
          false,
        ]);
      } finally {
        await dataSource.query(
          `UPDATE app_config SET simple_value = ?, is_active = ? WHERE \`key\` = 'KPI.REPORTING_OPEN'`,
          [before.simple_value, before.is_active],
        );
      }
    });
  });

  describe('B-11: a value added later gets the default', () => {
    it('a new unit of measure gets aggregation = SUM and a new direction lower_is_better = false', async () => {
      const service = moduleRef.get(ControlListsService, { strict: false });
      const uom = await service.createValue(1, {
        value: `${PREFIX}unit`,
        code: `${PREFIX}U`,
        metadata: { value_type: 'integer' },
      } as never);
      createdValueIds.push(Number(uom.id));
      const dir = await service.createValue(2, {
        value: `${PREFIX}dir`,
        code: `${PREFIX}D`,
      } as never);
      createdValueIds.push(Number(dir.id));

      const rows = await dataSource.query(
        `SELECT v.value_id, a.attr_key, v.value FROM control_list_value_attributes v
         JOIN control_list_attributes a ON a.id = v.attribute_id
         WHERE v.value_id IN (?, ?) AND a.attr_key IN ('aggregation','lower_is_better')
         ORDER BY v.value_id, a.attr_key`,
        [Number(uom.id), Number(dir.id)],
      );
      console.log(`[T-03 B-11] ${JSON.stringify(rows)}`);
      expect(
        rows.map((r: any) => [Number(r.value_id), r.attr_key, r.value]),
      ).toEqual([
        [Number(uom.id), 'aggregation', 'SUM'],
        [Number(dir.id), 'lower_is_better', 'false'],
      ]);
    });
  });
});
