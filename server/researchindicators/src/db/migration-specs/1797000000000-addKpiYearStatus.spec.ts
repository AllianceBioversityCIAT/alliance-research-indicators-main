import { QueryRunner } from 'typeorm';
import { AddKpiYearStatus1797000000000 } from '../migrations/1797000000000-addKpiYearStatus';
import { ExtendKpiChangeLogActions1797000000001 } from '../migrations/1797000000001-extendKpiChangeLogActions';

// @akili-spec institutional-performance/kpi-reporting
/**
 * Structural spec for T-01 (R-RPT-001, design 3.1, 3.5). Asserts SQL text only;
 * the real up/down run is on the scratch DB (see the task evidence).
 */
function recordingRunner(responses: unknown[] = []) {
  const calls: string[] = [];
  const runner = {
    query: jest.fn(async (sql: string) => {
      calls.push(sql);
      return responses.shift();
    }),
  } as unknown as QueryRunner;
  return { runner, calls };
}

describe('AddKpiYearStatus1797000000000', () => {
  it('up adds status defaulting to DRAFT plus the (portfolio_id, year, status) index', async () => {
    const { runner, calls } = recordingRunner();
    await new AddKpiYearStatus1797000000000().up(runner);
    expect(calls).toHaveLength(2);
    expect(calls[0]).toContain(
      "enum ('DRAFT', 'PUBLISHED') NOT NULL DEFAULT 'DRAFT'",
    );
    expect(calls[1]).toContain('`portfolio_id`, `year`, `status`');
  });

  it('down drops the index and then the column', async () => {
    const { runner, calls } = recordingRunner();
    await new AddKpiYearStatus1797000000000().down(runner);
    expect(calls[0]).toContain('DROP INDEX');
    expect(calls[1]).toContain('DROP COLUMN `status`');
  });
});

describe('ExtendKpiChangeLogActions1797000000001', () => {
  it('up widens the enum with publish and unpublish', async () => {
    const { runner, calls } = recordingRunner();
    await new ExtendKpiChangeLogActions1797000000001().up(runner);
    expect(calls).toHaveLength(1);
    expect(calls[0]).toContain("'deadline', 'publish', 'unpublish'");
  });

  it('down narrows the enum when no publish/unpublish row exists', async () => {
    const { runner, calls } = recordingRunner([[{ total: '0' }]]);
    await new ExtendKpiChangeLogActions1797000000001().down(runner);
    expect(calls).toHaveLength(2);
    expect(calls[1]).not.toContain('publish');
  });

  it('down refuses, naming the count, and runs no ALTER when rows exist', async () => {
    const { runner, calls } = recordingRunner([[{ total: '3' }]]);
    await expect(
      new ExtendKpiChangeLogActions1797000000001().down(runner),
    ).rejects.toThrow('3 institutional_kpi_change_log row(s)');
    expect(calls).toHaveLength(1);
  });
});
