import { MigrationInterface, QueryRunner } from 'typeorm';

// @akili-spec institutional-performance/kpi-reporting

/**
 * The change-log `action` enum gains 'publish' and 'unpublish' (kpi-reporting
 * design 3.5, P-23). `down` refuses while rows with either value exist, since
 * shrinking the enum would truncate or fail on them.
 */
export class ExtendKpiChangeLogActions1797000000001
  implements MigrationInterface
{
  name = 'ExtendKpiChangeLogActions1797000000001';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE \`institutional_kpi_change_log\` MODIFY \`action\` enum ('seed', 'create', 'update', 'move', 'delete', 'carry_forward', 'deadline', 'publish', 'unpublish') NOT NULL`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    const rows: { total: string | number }[] = await queryRunner.query(
      `SELECT COUNT(*) AS total FROM \`institutional_kpi_change_log\` WHERE \`action\` IN ('publish', 'unpublish')`,
    );
    const total = Number(rows[0]?.total ?? 0);
    if (total > 0) {
      throw new Error(
        `Cannot revert 1797000000001: ${total} institutional_kpi_change_log row(s) use action 'publish' or 'unpublish'. Delete them first.`,
      );
    }
    await queryRunner.query(
      `ALTER TABLE \`institutional_kpi_change_log\` MODIFY \`action\` enum ('seed', 'create', 'update', 'move', 'delete', 'carry_forward', 'deadline') NOT NULL`,
    );
  }
}
