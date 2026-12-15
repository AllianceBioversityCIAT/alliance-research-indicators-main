import { MigrationInterface, QueryRunner } from 'typeorm';

// @akili-spec institutional-performance/kpi-reporting

/**
 * Evidence table of a KPI report (kpi-reporting design 3.2, 3.5; R-RPT-023).
 * LINK columns only (scope change 2026-12-15, Hector via Manuel): `kind` is
 * `enum('LINK')`, `url` is NOT NULL, `label` is optional, `added_by` /
 * `added_at` say who attached it and when. The FILE columns and the `FILE`
 * enum value arrive in a later migration when file upload (T-21) is reopened.
 * The report FK is CASCADE (items live and die with their report row); the
 * write pipeline replaces them as a set, and detaching an item deletes its
 * row. `added_by` is RESTRICT, as every user column of the reporting tables.
 */
export class CreateKpiReportEvidence1797000000006
  implements MigrationInterface
{
  name = 'CreateKpiReportEvidence1797000000006';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE \`institutional_kpi_report_evidence\` (
        \`created_at\` timestamp(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
        \`created_by\` bigint NULL,
        \`updated_at\` timestamp(6) NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
        \`updated_by\` bigint NULL,
        \`is_active\` tinyint NOT NULL DEFAULT 1,
        \`deleted_at\` timestamp NULL,
        \`id\` bigint NOT NULL AUTO_INCREMENT,
        \`report_id\` bigint NOT NULL,
        \`kind\` enum('LINK') NOT NULL DEFAULT 'LINK',
        \`url\` varchar(2048) NOT NULL,
        \`label\` varchar(255) NULL,
        \`added_by\` bigint NOT NULL,
        \`added_at\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
        PRIMARY KEY (\`id\`),
        INDEX \`idx_ikpire_report_id\` (\`report_id\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
    `);
    await queryRunner.query(
      `ALTER TABLE \`institutional_kpi_report_evidence\` ADD CONSTRAINT \`FK_ikpire_report_id\` FOREIGN KEY (\`report_id\`) REFERENCES \`institutional_kpi_reports\`(\`id\`) ON DELETE CASCADE`,
    );
    await queryRunner.query(
      `ALTER TABLE \`institutional_kpi_report_evidence\` ADD CONSTRAINT \`FK_ikpire_added_by\` FOREIGN KEY (\`added_by\`) REFERENCES \`sec_users\`(\`sec_user_id\`) ON DELETE RESTRICT`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE \`institutional_kpi_report_evidence\``);
  }
}
