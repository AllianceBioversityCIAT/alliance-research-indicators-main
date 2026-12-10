// @akili-spec institutional-performance/kpi-reporting
import { readFileSync } from 'fs';
import { join } from 'path';
import { QueryRunner } from 'typeorm';
import { SeedKpiReportingOpen1797000000004 } from '../migrations/1797000000004-seedKpiReportingOpen';

/**
 * Structural spec for the KPI.REPORTING_OPEN seed (T-03, R-RPT-002, design
 * 3.4). Asserts SQL text only; it does not open MySQL (that is the
 * integration spec and `migration:test:execute`).
 */
const MIGRATION_FILE = join(
  __dirname,
  '../migrations/1797000000004-seedKpiReportingOpen.ts',
);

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

describe('SeedKpiReportingOpen1797000000004', () => {
  it('uses INSERT IGNORE and never ON DUPLICATE KEY UPDATE', () => {
    const source = readFileSync(MIGRATION_FILE, 'utf8');
    expect(source).toContain('INSERT IGNORE');
    expect(source).toContain('not ON DUPLICATE KEY UPDATE');
  });

  it('up is a single INSERT IGNORE seeding the switch off', async () => {
    const { runner, calls } = recordingRunner();
    await new SeedKpiReportingOpen1797000000004().up(runner);

    expect(calls).toHaveLength(1);
    expect(calls[0].sql).toContain('INSERT IGNORE INTO app_config');
    expect(calls[0].sql).not.toContain('ON DUPLICATE KEY UPDATE');
    expect(calls[0].params.slice(0, 2)).toEqual([
      'KPI.REPORTING_OPEN',
      'false',
    ]);
    expect(calls[0].params[2]).toContain(
      'Turn on only after evidence (I3) is deployed',
    );
    expect(calls[0].params.slice(3)).toEqual(['ODS', 'KPI']);
  });

  it('down deletes only the KPI.REPORTING_OPEN row', async () => {
    const { runner, calls } = recordingRunner();
    await new SeedKpiReportingOpen1797000000004().down(runner);

    expect(calls).toHaveLength(1);
    expect(calls[0].sql).toContain('DELETE FROM app_config');
    expect(calls[0].sql).toContain('`key` = ?');
    expect(calls[0].params).toEqual(['KPI.REPORTING_OPEN']);
  });
});
