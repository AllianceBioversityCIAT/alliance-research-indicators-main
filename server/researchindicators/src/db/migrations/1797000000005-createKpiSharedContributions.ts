import { MigrationInterface, QueryRunner } from 'typeorm';

// @akili-spec institutional-performance/kpi-reporting

/**
 * Shared contribution tables (kpi-reporting design 3.2, 3.5; R-RPT-020).
 * `institutional_kpi_shared_contributions` holds one row per entry of a report
 * (value, description, position); `institutional_kpi_shared_contribution_units`
 * holds the units each entry names, primary key on both columns. The report FK
 * is CASCADE (entries live and die with their report row) and the unit FK is
 * RESTRICT. The service, not the database, refuses the report's own unit
 * (design 3.2). `down` REFUSES while any entry exists (design 11, backout), so
 * no shared-contribution data is dropped silently.
 */
export class CreateKpiSharedContributions1797000000005
  implements MigrationInterface
{
  name = 'CreateKpiSharedContributions1797000000005';

  public async up(queryRunner: QueryRunner): Promise<void> {
    const audit = `
        \`created_at\` timestamp(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
        \`created_by\` bigint NULL,
        \`updated_at\` timestamp(6) NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
        \`updated_by\` bigint NULL,
        \`is_active\` tinyint NOT NULL DEFAULT 1,
        \`deleted_at\` timestamp NULL,`;

    await queryRunner.query(`
      CREATE TABLE \`institutional_kpi_shared_contributions\` (${audit}
        \`id\` bigint NOT NULL AUTO_INCREMENT,
        \`report_id\` bigint NOT NULL,
        \`value\` decimal(18,4) NOT NULL,
        \`description\` text NOT NULL,
        \`position\` smallint NOT NULL,
        PRIMARY KEY (\`id\`),
        INDEX \`idx_ikpisc_report_id\` (\`report_id\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
    `);
    await queryRunner.query(
      `ALTER TABLE \`institutional_kpi_shared_contributions\` ADD CONSTRAINT \`FK_ikpisc_report_id\` FOREIGN KEY (\`report_id\`) REFERENCES \`institutional_kpi_reports\`(\`id\`) ON DELETE CASCADE`,
    );

    await queryRunner.query(`
      CREATE TABLE \`institutional_kpi_shared_contribution_units\` (${audit}
        \`shared_contribution_id\` bigint NOT NULL,
        \`org_unit_id\` bigint NOT NULL,
        PRIMARY KEY (\`shared_contribution_id\`, \`org_unit_id\`),
        INDEX \`idx_ikpiscu_org_unit\` (\`org_unit_id\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
    `);
    await queryRunner.query(
      `ALTER TABLE \`institutional_kpi_shared_contribution_units\` ADD CONSTRAINT \`FK_ikpiscu_contribution_id\` FOREIGN KEY (\`shared_contribution_id\`) REFERENCES \`institutional_kpi_shared_contributions\`(\`id\`) ON DELETE CASCADE`,
    );
    await queryRunner.query(
      `ALTER TABLE \`institutional_kpi_shared_contribution_units\` ADD CONSTRAINT \`FK_ikpiscu_org_unit_id\` FOREIGN KEY (\`org_unit_id\`) REFERENCES \`org_units\`(\`id\`) ON DELETE RESTRICT`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    const rows: { total: string | number }[] = await queryRunner.query(
      `SELECT COUNT(*) AS total FROM \`institutional_kpi_shared_contributions\``,
    );
    const total = Number(rows[0]?.total ?? 0);
    if (total > 0) {
      throw new Error(
        `Cannot revert 1797000000005: ${total} institutional_kpi_shared_contributions row(s) exist. Dropping the tables would lose shared-contribution data; delete them deliberately first.`,
      );
    }
    await queryRunner.query(
      `DROP TABLE \`institutional_kpi_shared_contribution_units\``,
    );
    await queryRunner.query(
      `DROP TABLE \`institutional_kpi_shared_contributions\``,
    );
  }
}
