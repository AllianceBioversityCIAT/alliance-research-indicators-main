import { MigrationInterface, QueryRunner } from 'typeorm';
import { AppConfigKey } from '../../domain/entities/app-config/enum/app-config-key.enum';

const KPI_REPORTING_YEAR_DESCRIPTION =
  'KPI reporting year. KPI setup opens on this year; earlier years are read-only, later years are planning. Report KPIs will report on it.';

/**
 * Seed the KPI reporting-year row KPI.REPORTING_YEAR.
 *
 * Uses INSERT IGNORE, not ON DUPLICATE KEY UPDATE, so a second run keeps
 * an admin edit such as simple_value 2030 (design D-KRY-6).
 */
export class SeedKpiReportingYear1795100000004 implements MigrationInterface {
  name = 'SeedKpiReportingYear1795100000004';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `INSERT IGNORE INTO app_config (\`key\`, simple_value, description, category, subcategory) VALUES (?, ?, ?, ?, ?)`,
      [
        AppConfigKey.KPI_REPORTING_YEAR,
        '2026',
        KPI_REPORTING_YEAR_DESCRIPTION,
        'ODS',
        'KPI',
      ],
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DELETE FROM app_config WHERE \`key\` = ?`, [
      AppConfigKey.KPI_REPORTING_YEAR,
    ]);
  }
}
