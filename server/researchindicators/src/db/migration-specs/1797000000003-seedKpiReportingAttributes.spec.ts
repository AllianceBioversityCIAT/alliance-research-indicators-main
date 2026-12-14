// @akili-spec institutional-performance/kpi-reporting
import { readFileSync } from 'fs';
import { join } from 'path';
import { QueryRunner } from 'typeorm';
import { SeedKpiReportingAttributes1797000000003 } from '../migrations/1797000000003-seedKpiReportingAttributes';

/**
 * Structural spec for migration 1797000000003 (T-03): it delegates to the
 * seed functions on its own transaction. Asserts the control flow only; the
 * rows are the seed spec and the integration spec (KZ-017: a mock runner
 * cannot show MySQL inserted anything).
 */
const MIGRATION_FILE = join(
  __dirname,
  '../migrations/1797000000003-seedKpiReportingAttributes.ts',
);

function dedicatedRunner(queries: string[], failOn?: RegExp) {
  const dedicated = {
    connect: jest.fn(async () => undefined),
    startTransaction: jest.fn(async () => undefined),
    commitTransaction: jest.fn(async () => undefined),
    rollbackTransaction: jest.fn(async () => undefined),
    release: jest.fn(async () => undefined),
    query: jest.fn(async (sql: string) => {
      queries.push(sql);
      if (failOn?.test(sql)) throw new Error('boom');
      if (/FROM `control_lists`/.test(sql)) {
        return [
          { id: 1, list_key: 'kpi.unit_of_measure' },
          { id: 2, list_key: 'kpi.direction' },
          { id: 3, list_key: 'kpi.measurement_frequency' },
          { id: 4, list_key: 'kpi.level' },
        ];
      }
      if (/FROM `control_list_values`/.test(sql)) {
        const list = (id: number) =>
          id <= 7 ? 1 : id <= 10 ? 2 : id <= 14 ? 3 : 4;
        return Array.from({ length: 17 }, (_, i) => ({
          id: i + 1,
          list_id: list(i + 1),
        }));
      }
      return { affectedRows: 1 };
    }),
  };
  const runner = {
    connection: { createQueryRunner: () => dedicated },
  } as unknown as QueryRunner;
  return { runner, dedicated };
}

describe('SeedKpiReportingAttributes1797000000003', () => {
  it('exports only its migration class and is marked with the spec', () => {
    const source = readFileSync(MIGRATION_FILE, 'utf8');
    expect(source).toContain(
      '// @akili-spec institutional-performance/kpi-reporting',
    );
    expect(source.match(/^export /gm)).toHaveLength(1);
  });

  it('up commits on a dedicated runner and touches only the two reporting attributes', async () => {
    const queries: string[] = [];
    const { runner, dedicated } = dedicatedRunner(queries);
    await new SeedKpiReportingAttributes1797000000003().up(runner);

    expect(dedicated.commitTransaction).toHaveBeenCalledTimes(1);
    expect(dedicated.release).toHaveBeenCalledTimes(1);
    const inserts = queries.filter((q) =>
      /INSERT INTO `control_list_attributes`/.test(q),
    );
    expect(inserts).toHaveLength(2);
    expect(inserts[0]).toContain("'aggregation'");
    expect(inserts[1]).toContain("'lower_is_better'");
    expect(queries.join('\n')).not.toContain("'value_type'");
  });

  it('up rolls back and rethrows when a statement fails', async () => {
    const { runner, dedicated } = dedicatedRunner(
      [],
      /INSERT INTO `control_list_attributes`/,
    );
    await expect(
      new SeedKpiReportingAttributes1797000000003().up(runner),
    ).rejects.toThrow('boom');
    expect(dedicated.rollbackTransaction).toHaveBeenCalledTimes(1);
    expect(dedicated.commitTransaction).not.toHaveBeenCalled();
    expect(dedicated.release).toHaveBeenCalledTimes(1);
  });

  it('down deletes by is_system and only the two reporting keys', async () => {
    const queries: string[] = [];
    const { runner } = dedicatedRunner(queries);
    await new SeedKpiReportingAttributes1797000000003().down(runner);

    const text = queries.join('\n');
    expect(text).toContain("'aggregation'");
    expect(text).toContain("'lower_is_better'");
    expect(text).not.toContain("'is_range'");
    expect(text).toContain('`is_system` = 1');
    expect(queries.filter((q) => /^\s*DELETE/.test(q))).toHaveLength(4);
  });
});
