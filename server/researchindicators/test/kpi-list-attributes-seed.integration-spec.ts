// @akili-spec institutional-performance/institutional-indicators (T-04, R-KPI-004)
import 'reflect-metadata';
import 'dotenv/config';
import { DataSource, QueryRunner } from 'typeorm';
import {
  removeKpiListAttributesSeed,
  seedKpiListAttributes,
} from '../src/db/seeds/kpi-list-attributes.seed';

/**
 * KPI list attributes seed against a REAL MySQL (ARI_TEST_MYSQL_*, the
 * disposable scratch schema; migrations are assumed EXECUTED).
 *
 * Every mutating case runs inside ONE transaction that is ROLLED BACK in
 * `afterEach`: the "value 3 moved to list 2" and "UOM-02 renamed UOM-99"
 * fixtures never persist, and no seeded row of another module is changed.
 * The expected values are literals written here (not read back from the seed
 * module). Scope (KZ-017): it does not run the migration class itself; that is
 * `npm run migration:test:execute` / `revert`.
 */
describe('KPI list attributes seed against real MySQL (T-04)', () => {
  let dataSource: DataSource;
  let runner: QueryRunner;

  // value id -> [value_type, min, max, decimals, allows_unit_targets]
  const UOM: Record<number, Array<string | null>> = {
    1: ['percent', '0', '100', '1', 'false'],
    2: ['integer', '0', null, '0', 'true'],
    3: ['integer', '0', null, '0', 'true'],
    4: ['score', '0', '100', '0', 'false'],
    5: ['decimal', '0', null, '2', 'true'],
    6: ['decimal', '0', null, '2', 'false'],
    7: ['boolean', null, null, '0', 'false'],
  };
  const UOM_KEYS = [
    'value_type',
    'min',
    'max',
    'decimals',
    'allows_unit_targets',
  ];

  // T-03 (kpi-reporting) adds two more system attributes to lists 1-2; this
  // spec counts child 4's own 9 only, by key.
  const CHILD4_KEYS = `('value_type','min','max','decimals','allows_unit_targets','is_range','periods_per_year','allows_smt','hint')`;
  const rows = async (sql: string): Promise<any[]> => runner.query(sql);
  const count = async (table: string): Promise<number> =>
    Number((await rows(`SELECT COUNT(*) AS n FROM \`${table}\``))[0].n);
  const systemCounts = async () => ({
    attributes: Number(
      (
        await rows(
          `SELECT COUNT(*) AS n FROM control_list_attributes WHERE is_system = 1 AND list_id IN (1, 2, 3, 4) AND attr_key IN ${CHILD4_KEYS}`,
        )
      )[0].n,
    ),
    valueRows: Number(
      (
        await rows(
          `SELECT COUNT(*) AS n FROM control_list_value_attributes v
           JOIN control_list_attributes a ON a.id = v.attribute_id
           WHERE a.is_system = 1 AND a.list_id IN (1, 2, 3, 4) AND a.attr_key IN ${CHILD4_KEYS}`,
        )
      )[0].n,
    ),
  });
  const storedFor = async (valueId: number, key: string) => {
    const found = await rows(
      `SELECT v.value FROM control_list_value_attributes v
       JOIN control_list_attributes a ON a.id = v.attribute_id
       WHERE v.value_id = ${valueId} AND a.attr_key = '${key}'`,
    );
    return found.length ? found[0].value : 'NO-ROW';
  };

  beforeAll(async () => {
    dataSource = new DataSource({
      type: 'mysql',
      host: process.env.ARI_TEST_MYSQL_HOST,
      port: parseInt(process.env.ARI_TEST_MYSQL_PORT, 10),
      username: process.env.ARI_TEST_MYSQL_USER_NAME,
      password: process.env.ARI_TEST_MYSQL_USER_PASS,
      database: process.env.ARI_TEST_MYSQL_NAME,
      entities: [],
      synchronize: false,
      migrationsRun: false,
      logging: false,
      extra: { connectionLimit: 3, namedPlaceholders: true },
    });
    await dataSource.initialize();
  });

  beforeEach(async () => {
    runner = dataSource.createQueryRunner();
    await runner.connect();
    await runner.startTransaction();
    // start every case from "not seeded" inside the rolled-back transaction
    await removeKpiListAttributesSeed(runner);
  });

  afterEach(async () => {
    await runner.rollbackTransaction();
    await runner.release();
  });

  afterAll(async () => {
    await dataSource.destroy();
  });

  it('inserts 9 attributes and 48 rows, a second run inserts 0, and lists and values are unchanged', async () => {
    const lists = await count('control_lists');
    const values = await count('control_list_values');

    await expect(seedKpiListAttributes(runner)).resolves.toEqual({
      attributes: 9,
      valueRows: 48,
    });
    expect(await systemCounts()).toEqual({ attributes: 9, valueRows: 48 });
    await expect(seedKpiListAttributes(runner)).resolves.toEqual({
      attributes: 0,
      valueRows: 0,
    });
    expect(await systemCounts()).toEqual({ attributes: 9, valueRows: 48 });
    expect([
      await count('control_lists'),
      await count('control_list_values'),
    ]).toEqual([lists, values]);
  });

  it('stores each tabled value against its value id', async () => {
    await seedKpiListAttributes(runner);
    for (const [id, expected] of Object.entries(UOM)) {
      for (let i = 0; i < UOM_KEYS.length; i++) {
        expect([
          id,
          UOM_KEYS[i],
          await storedFor(Number(id), UOM_KEYS[i]),
        ]).toEqual([id, UOM_KEYS[i], expected[i]]);
      }
    }
    for (const [id, expected] of [
      [8, 'false'],
      [9, 'false'],
      [10, 'true'],
    ] as const) {
      expect(await storedFor(id, 'is_range')).toBe(expected);
    }
    for (const [id, expected] of [
      [11, '12'],
      [12, '4'],
      [13, '2'],
      [14, '1'],
    ] as const) {
      expect(await storedFor(id, 'periods_per_year')).toBe(expected);
    }
    for (const [id, smt, hint] of [
      [15, 'true', 'Institutional direction, followed by the SMT.'],
      [16, 'false', 'Unit or programme level, medium term.'],
      [17, 'false', 'Day-to-day processes.'],
    ] as const) {
      expect(await storedFor(id, 'allows_smt')).toBe(smt);
      expect(await storedFor(id, 'hint')).toBe(hint);
    }
    const flags = await rows(
      `SELECT attr_key, is_required, is_system, data_type FROM control_list_attributes
       WHERE list_id IN (1, 2, 3, 4) AND is_system = 1 AND attr_key IN ${CHILD4_KEYS} ORDER BY id`,
    );
    expect(
      flags.filter((f) => Number(f.is_required) === 1).map((f) => f.attr_key),
    ).toEqual(['value_type', 'allows_smt']);
  });

  it('still seeds Count when its code was renamed (values resolve by id, not code)', async () => {
    await runner.query(
      `UPDATE control_list_values SET code = 'UOM-99' WHERE id = 2`,
    );
    await seedKpiListAttributes(runner);
    expect(await storedFor(2, 'value_type')).toBe('integer');
    expect(await storedFor(2, 'allows_unit_targets')).toBe('true');
    expect((await systemCounts()).valueRows).toBe(48);
  });

  it('fails naming value 3 when it sits in list 2, and writes nothing', async () => {
    await runner.query(
      `UPDATE control_list_values SET list_id = 2 WHERE id = 3`,
    );
    await expect(seedKpiListAttributes(runner)).rejects.toThrow(
      /value id 3 belongs to list 2, expected 1/,
    );
    expect(await systemCounts()).toEqual({ attributes: 0, valueRows: 0 });
  });
});
