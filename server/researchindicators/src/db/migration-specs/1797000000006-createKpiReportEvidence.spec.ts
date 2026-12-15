import { QueryRunner } from 'typeorm';
import { CreateKpiReportEvidence1797000000006 } from '../migrations/1797000000006-createKpiReportEvidence';

// @akili-spec institutional-performance/kpi-reporting
/**
 * Structural spec for T-22 (design 3.2, 3.5). Asserts SQL text only; the real
 * up/down run is on the scratch DB (task evidence). KZ-017: SQL text cannot
 * show that the DDL applies.
 */
function recordingRunner() {
  const calls: string[] = [];
  const runner = {
    query: jest.fn(async (sql: string) => {
      calls.push(sql);
    }),
  } as unknown as QueryRunner;
  return { runner, calls };
}

describe('CreateKpiReportEvidence1797000000006', () => {
  it('up creates the LINK-only evidence table', async () => {
    const { runner, calls } = recordingRunner();
    await new CreateKpiReportEvidence1797000000006().up(runner);
    const sql = calls.join('\n');
    expect(sql).toContain('CREATE TABLE `institutional_kpi_report_evidence`');
    expect(sql).toContain("`kind` enum('LINK') NOT NULL");
    expect(sql).toContain('`url` varchar(2048) NOT NULL');
    expect(sql).toContain('`label` varchar(255) NULL');
    expect(sql).toContain('`added_by` bigint NOT NULL');
    expect(sql).not.toContain('drive_item_id');
    expect(sql).not.toContain("'FILE'");
  });

  it('up cascades the report foreign key and restricts the user one', async () => {
    const { runner, calls } = recordingRunner();
    await new CreateKpiReportEvidence1797000000006().up(runner);
    const fks = calls.filter((c) => c.includes('ADD CONSTRAINT'));
    expect(fks).toHaveLength(2);
    expect(fks.find((f) => f.includes('FK_ikpire_report_id'))).toContain(
      'REFERENCES `institutional_kpi_reports`(`id`) ON DELETE CASCADE',
    );
    expect(fks.find((f) => f.includes('FK_ikpire_added_by'))).toContain(
      'REFERENCES `sec_users`(`sec_user_id`) ON DELETE RESTRICT',
    );
  });

  it('down drops the table', async () => {
    const { runner, calls } = recordingRunner();
    await new CreateKpiReportEvidence1797000000006().down(runner);
    expect(calls).toEqual(['DROP TABLE `institutional_kpi_report_evidence`']);
  });
});
