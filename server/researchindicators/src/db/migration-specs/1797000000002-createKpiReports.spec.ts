import { QueryRunner } from 'typeorm';
import { CreateKpiReports1797000000002 } from '../migrations/1797000000002-createKpiReports';

// @akili-spec institutional-performance/kpi-reporting
/**
 * Structural spec for T-02 (design 3.2, 3.5, 11). Asserts SQL text only; the
 * real up/down run and the row-level unique/FK behaviour are on the scratch
 * DB (`test/kpi-reporting-schema.integration-spec.ts` and the task evidence).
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

describe('CreateKpiReports1797000000002', () => {
  it('up creates both tables with bigint user columns and the unique key', async () => {
    const { runner, calls } = recordingRunner();
    await new CreateKpiReports1797000000002().up(runner);
    const sql = calls.join('\n');
    expect(sql).toContain('CREATE TABLE `institutional_kpi_reports`');
    expect(sql).toContain('CREATE TABLE `institutional_kpi_report_history`');
    expect(sql).toContain(
      'UNIQUE INDEX `uq_kpi_report_year_unit` (`kpi_year_id`, `org_unit_id`)',
    );
    expect(sql).toContain('`last_saved_by` bigint NOT NULL');
    expect(sql).toContain('`sec_user_id` bigint NOT NULL');
    expect(sql).toContain('`recorded_at` datetime(3)');
  });

  it('up declares all five foreign keys ON DELETE RESTRICT', async () => {
    const { runner, calls } = recordingRunner();
    await new CreateKpiReports1797000000002().up(runner);
    const fks = calls.filter((c) => c.includes('ADD CONSTRAINT'));
    expect(fks).toHaveLength(5);
    for (const fk of fks) expect(fk).toContain('ON DELETE RESTRICT');
    expect(calls.join('\n')).toContain('REFERENCES `sec_users`(`sec_user_id`)');
  });

  it('down drops history, then reports, when no report exists', async () => {
    const { runner, calls } = recordingRunner([[{ total: '0' }]]);
    await new CreateKpiReports1797000000002().down(runner);
    expect(calls).toHaveLength(3);
    expect(calls[1]).toContain('DROP TABLE `institutional_kpi_report_history`');
    expect(calls[2]).toContain('DROP TABLE `institutional_kpi_reports`');
  });

  it('down refuses, naming the count, and drops nothing when reports exist', async () => {
    const { runner, calls } = recordingRunner([[{ total: '2' }]]);
    await expect(
      new CreateKpiReports1797000000002().down(runner),
    ).rejects.toThrow('2 institutional_kpi_reports row(s)');
    expect(calls).toHaveLength(1);
  });
});
