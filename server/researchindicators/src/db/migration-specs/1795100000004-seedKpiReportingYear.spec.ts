import { readFileSync } from 'fs';
import { join } from 'path';
import { QueryRunner } from 'typeorm';
import { AppConfigKey } from '../../domain/entities/app-config/enum/app-config-key.enum';
import { SeedKpiReportingYear1795100000004 } from '../migrations/1795100000004-seedKpiReportingYear';

/**
 * Structural spec for the KPI.REPORTING_YEAR seed (T-01, R-KRY-001, D-KRY-6).
 * Asserts SQL text only; it does not open MySQL.
 */

const MIGRATION_FILE = join(
  __dirname,
  '../migrations/1795100000004-seedKpiReportingYear.ts',
);

const DESCRIPTION =
  'KPI reporting year. KPI setup opens on this year; earlier years are read-only, later years are planning. Report KPIs will report on it.';

function recordingRunner(): {
  runner: QueryRunner;
  calls: { sql: string; params: unknown[] }[];
} {
  const calls: { sql: string; params: unknown[] }[] = [];
  const runner = {
    query: jest.fn(async (sql: string, params?: unknown[]) => {
      calls.push({ sql, params: params ?? [] });
    }),
  } as unknown as QueryRunner;
  return { runner, calls };
}

describe('SeedKpiReportingYear1795100000004', () => {
  const source = readFileSync(MIGRATION_FILE, 'utf8');

  it('explains in source why the seed is not ON DUPLICATE KEY UPDATE', () => {
    expect(source).toContain('INSERT IGNORE');
    expect(source).toContain('not ON DUPLICATE KEY UPDATE');
    expect(source).toContain('2030');
  });

  it('the key is the literal KPI.REPORTING_YEAR', () => {
    expect(AppConfigKey.KPI_REPORTING_YEAR).toBe('KPI.REPORTING_YEAR');
  });

  it('up is a single INSERT IGNORE that never assigns simple_value on conflict', async () => {
    const migration = new SeedKpiReportingYear1795100000004();
    const { runner, calls } = recordingRunner();

    await migration.up(runner);

    expect(calls).toHaveLength(1);
    expect(calls[0].sql).toContain('INSERT IGNORE INTO app_config');
    expect(calls[0].sql).not.toContain('ON DUPLICATE KEY UPDATE');
    expect(calls[0].params).toEqual([
      'KPI.REPORTING_YEAR',
      '2026',
      DESCRIPTION,
      'ODS',
      'KPI',
    ]);
  });

  it('down deletes only the KPI.REPORTING_YEAR row', async () => {
    const migration = new SeedKpiReportingYear1795100000004();
    const { runner, calls } = recordingRunner();

    await migration.down(runner);

    expect(calls).toHaveLength(1);
    expect(calls[0].sql).toContain('DELETE FROM app_config');
    expect(calls[0].sql).toContain('`key` = ?');
    expect(calls[0].params).toEqual(['KPI.REPORTING_YEAR']);
  });
});
