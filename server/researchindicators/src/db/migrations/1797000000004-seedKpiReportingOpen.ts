// @akili-spec institutional-performance/kpi-reporting
import { MigrationInterface, QueryRunner } from 'typeorm';
import { AppConfigKey } from '../../domain/entities/app-config/enum/app-config-key.enum';

const KPI_REPORTING_OPEN_DESCRIPTION =
  'KPI reporting switch (true/false). Turn on only after evidence (I3) is deployed. Read on every call; no cache.';

/**
 * Seed the KPI reporting switch KPI.REPORTING_OPEN as 'false'
 * (kpi-reporting design 3.4, Q-16, D-14).
 *
 * INSERT IGNORE, not ON DUPLICATE KEY UPDATE, so a second run keeps an admin
 * edit (same as 1795100000004-seedKpiReportingYear).
 */
export class SeedKpiReportingOpen1797000000004 implements MigrationInterface {
  name = 'SeedKpiReportingOpen1797000000004';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `INSERT IGNORE INTO app_config (\`key\`, simple_value, description, category, subcategory) VALUES (?, ?, ?, ?, ?)`,
      [
        AppConfigKey.KPI_REPORTING_OPEN,
        'false',
        KPI_REPORTING_OPEN_DESCRIPTION,
        'ODS',
        'KPI',
      ],
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DELETE FROM app_config WHERE \`key\` = ?`, [
      AppConfigKey.KPI_REPORTING_OPEN,
    ]);
  }
}
