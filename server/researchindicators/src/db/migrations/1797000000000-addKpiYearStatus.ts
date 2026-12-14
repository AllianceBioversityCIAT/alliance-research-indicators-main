import { MigrationInterface, QueryRunner } from 'typeorm';

// @akili-spec institutional-performance/kpi-reporting

/**
 * KPI-year Draft / Published status (kpi-reporting design 3.1, 3.5; R-RPT-001).
 * The column default is DRAFT, so every existing KPI-year becomes Draft and a
 * carried-forward one starts Draft too.
 */
export class AddKpiYearStatus1797000000000 implements MigrationInterface {
  name = 'AddKpiYearStatus1797000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE \`institutional_kpi_years\` ADD \`status\` enum ('DRAFT', 'PUBLISHED') NOT NULL DEFAULT 'DRAFT'`,
    );
    await queryRunner.query(
      `CREATE INDEX \`idx_ikpiy_portfolio_year_status\` ON \`institutional_kpi_years\` (\`portfolio_id\`, \`year\`, \`status\`)`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP INDEX \`idx_ikpiy_portfolio_year_status\` ON \`institutional_kpi_years\``,
    );
    await queryRunner.query(
      `ALTER TABLE \`institutional_kpi_years\` DROP COLUMN \`status\``,
    );
  }
}
