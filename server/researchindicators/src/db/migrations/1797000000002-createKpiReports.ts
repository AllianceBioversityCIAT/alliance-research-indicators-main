import { MigrationInterface, QueryRunner } from 'typeorm';

// @akili-spec institutional-performance/kpi-reporting

/**
 * KPI report tables (kpi-reporting design 3.2, 3.5; R-RPT-005, R-RPT-009,
 * NFR-RPT-003). `institutional_kpi_reports` holds at most one report per
 * KPI-year and unit (`uq_kpi_report_year_unit`); `institutional_kpi_report_history`
 * is append-only. Every foreign key is RESTRICT. User columns are `bigint`
 * because `sec_users.sec_user_id` is (P-22). `down` drops history, then
 * reports, and REFUSES while any report exists (design 11, backout) so no
 * report data is dropped silently.
 */
export class CreateKpiReports1797000000002 implements MigrationInterface {
  name = 'CreateKpiReports1797000000002';

  public async up(queryRunner: QueryRunner): Promise<void> {
    const audit = `
        \`created_at\` timestamp(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
        \`created_by\` bigint NULL,
        \`updated_at\` timestamp(6) NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
        \`updated_by\` bigint NULL,
        \`is_active\` tinyint NOT NULL DEFAULT 1,
        \`deleted_at\` timestamp NULL,`;

    await queryRunner.query(`
      CREATE TABLE \`institutional_kpi_reports\` (${audit}
        \`id\` bigint NOT NULL AUTO_INCREMENT,
        \`kpi_year_id\` bigint NOT NULL,
        \`org_unit_id\` bigint NOT NULL,
        \`status\` enum ('DRAFT', 'SUBMITTED') NOT NULL DEFAULT 'DRAFT',
        \`value\` decimal(18,4) NULL,
        \`description\` text NULL,
        \`row_version\` int NOT NULL DEFAULT 1,
        \`last_saved_by\` bigint NOT NULL,
        \`last_saved_at\` datetime NOT NULL,
        \`last_saved_capacity\` varchar(16) NOT NULL,
        \`submitted_by\` bigint NULL,
        \`submitted_at\` datetime NULL,
        PRIMARY KEY (\`id\`),
        UNIQUE INDEX \`uq_kpi_report_year_unit\` (\`kpi_year_id\`, \`org_unit_id\`),
        INDEX \`idx_ikpir_org_unit\` (\`org_unit_id\`),
        INDEX \`idx_ikpir_last_saved_by\` (\`last_saved_by\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
    `);
    const reportFks: Array<[string, string, string]> = [
      ['kpi_year_id', 'institutional_kpi_years', 'FK_ikpir_kpi_year_id'],
      ['org_unit_id', 'org_units', 'FK_ikpir_org_unit_id'],
      ['last_saved_by', 'sec_users', 'FK_ikpir_last_saved_by'],
    ];
    for (const [column, table, fk] of reportFks) {
      const ref = table === 'sec_users' ? 'sec_user_id' : 'id';
      await queryRunner.query(
        `ALTER TABLE \`institutional_kpi_reports\` ADD CONSTRAINT \`${fk}\` FOREIGN KEY (\`${column}\`) REFERENCES \`${table}\`(\`${ref}\`) ON DELETE RESTRICT`,
      );
    }

    await queryRunner.query(`
      CREATE TABLE \`institutional_kpi_report_history\` (${audit}
        \`id\` bigint NOT NULL AUTO_INCREMENT,
        \`report_id\` bigint NOT NULL,
        \`action\` enum ('SAVE_DRAFT', 'SUBMIT', 'REOPEN', 'ADMIN_EDIT') NOT NULL,
        \`sec_user_id\` bigint NOT NULL,
        \`user_name\` varchar(255) NOT NULL,
        \`carnet\` varchar(10) NULL,
        \`capacity\` varchar(64) NOT NULL,
        \`changes\` json NOT NULL,
        \`recorded_at\` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        PRIMARY KEY (\`id\`),
        INDEX \`idx_ikpirh_report_id\` (\`report_id\`),
        INDEX \`idx_ikpirh_sec_user_id\` (\`sec_user_id\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
    `);
    await queryRunner.query(
      `ALTER TABLE \`institutional_kpi_report_history\` ADD CONSTRAINT \`FK_ikpirh_report_id\` FOREIGN KEY (\`report_id\`) REFERENCES \`institutional_kpi_reports\`(\`id\`) ON DELETE RESTRICT`,
    );
    await queryRunner.query(
      `ALTER TABLE \`institutional_kpi_report_history\` ADD CONSTRAINT \`FK_ikpirh_sec_user_id\` FOREIGN KEY (\`sec_user_id\`) REFERENCES \`sec_users\`(\`sec_user_id\`) ON DELETE RESTRICT`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    const rows: { total: string | number }[] = await queryRunner.query(
      `SELECT COUNT(*) AS total FROM \`institutional_kpi_reports\``,
    );
    const total = Number(rows[0]?.total ?? 0);
    if (total > 0) {
      throw new Error(
        `Cannot revert 1797000000002: ${total} institutional_kpi_reports row(s) exist. Dropping the table would lose report data; delete them deliberately first.`,
      );
    }
    await queryRunner.query(`DROP TABLE \`institutional_kpi_report_history\``);
    await queryRunner.query(`DROP TABLE \`institutional_kpi_reports\``);
  }
}
