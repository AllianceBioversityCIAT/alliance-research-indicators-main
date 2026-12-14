import { QueryRunner } from 'typeorm';
import { CreateKpiSharedContributions1797000000005 } from '../migrations/1797000000005-createKpiSharedContributions';

// @akili-spec institutional-performance/kpi-reporting
/**
 * Structural spec for T-17 (design 3.2, 3.5, 11). Asserts SQL text only; the
 * real up/down run and the row-level FK behaviour are on the scratch DB
 * (`test/kpi-reporting-write.integration-spec.ts` and the task
 * evidence). KZ-017: SQL text cannot show that the DDL applies.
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

describe('CreateKpiSharedContributions1797000000005', () => {
  it('up creates both tables with the value, description, position and the composite key', async () => {
    const { runner, calls } = recordingRunner();
    await new CreateKpiSharedContributions1797000000005().up(runner);
    const sql = calls.join('\n');
    expect(sql).toContain(
      'CREATE TABLE `institutional_kpi_shared_contributions`',
    );
    expect(sql).toContain(
      'CREATE TABLE `institutional_kpi_shared_contribution_units`',
    );
    expect(sql).toContain('`value` decimal(18,4) NOT NULL');
    expect(sql).toContain('`description` text NOT NULL');
    expect(sql).toContain('`position` smallint NOT NULL');
    expect(sql).toContain(
      'PRIMARY KEY (`shared_contribution_id`, `org_unit_id`)',
    );
  });

  it('up cascades the report and entry foreign keys and restricts the unit one', async () => {
    const { runner, calls } = recordingRunner();
    await new CreateKpiSharedContributions1797000000005().up(runner);
    const fks = calls.filter((c) => c.includes('ADD CONSTRAINT'));
    expect(fks).toHaveLength(3);
    const byName = (name: string) => fks.find((f) => f.includes(name)) ?? '';
    expect(byName('FK_ikpisc_report_id')).toContain(
      'REFERENCES `institutional_kpi_reports`(`id`) ON DELETE CASCADE',
    );
    expect(byName('FK_ikpiscu_contribution_id')).toContain(
      'REFERENCES `institutional_kpi_shared_contributions`(`id`) ON DELETE CASCADE',
    );
    expect(byName('FK_ikpiscu_org_unit_id')).toContain(
      'REFERENCES `org_units`(`id`) ON DELETE RESTRICT',
    );
  });

  it('down drops the unit table, then the entry table, when no entry exists', async () => {
    const { runner, calls } = recordingRunner([[{ total: '0' }]]);
    await new CreateKpiSharedContributions1797000000005().down(runner);
    expect(calls).toHaveLength(3);
    expect(calls[1]).toContain(
      'DROP TABLE `institutional_kpi_shared_contribution_units`',
    );
    expect(calls[2]).toContain(
      'DROP TABLE `institutional_kpi_shared_contributions`',
    );
  });

  it('down refuses, naming the count, and drops nothing when entries exist', async () => {
    const { runner, calls } = recordingRunner([[{ total: '3' }]]);
    await expect(
      new CreateKpiSharedContributions1797000000005().down(runner),
    ).rejects.toThrow('3 institutional_kpi_shared_contributions row(s)');
    expect(calls).toHaveLength(1);
  });
});
