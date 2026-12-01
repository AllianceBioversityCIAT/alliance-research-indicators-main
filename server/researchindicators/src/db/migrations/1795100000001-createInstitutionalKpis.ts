// @akili-spec institutional-performance/institutional-indicators
import { MigrationInterface, QueryRunner } from 'typeorm';
import { readStaffCarnetColumnClause } from '../helpers/staff-carnet-column';

/**
 * Institutional KPI tables
 * (docs/specs/institutional-performance/institutional-indicators, design
 * sections 3.1 and 3.3, R-KPI-005, R-KPI-013, R-KPI-014, R-KPI-017).
 *
 * `institutional_kpis` is the permanent identity (portfolio, number, code).
 * `institutional_kpi_years` is one KPI's row for one year; it is removed
 * physically on delete (R-KPI-013). Its two child collections, people and
 * units, are CASCADE; every other foreign key is RESTRICT. `staff_carnet`
 * takes the character set and collation of `alliance_user_staff.carnet`.
 * The change log has no foreign key on `kpi_id` so its rows survive a delete,
 * and the settings table holds the reporting deadline per portfolio and year.
 *
 * This file exports ONLY its migration class. `down` drops the six tables,
 * children first.
 */
export class CreateInstitutionalKpis1795100000001
  implements MigrationInterface
{
  name = 'CreateInstitutionalKpis1795100000001';

  public async up(queryRunner: QueryRunner): Promise<void> {
    const carnetClause = await readStaffCarnetColumnClause(queryRunner);
    const audit = `
        \`created_at\` timestamp(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
        \`created_by\` bigint NULL,
        \`updated_at\` timestamp(6) NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
        \`updated_by\` bigint NULL,
        \`is_active\` tinyint NOT NULL DEFAULT 1,
        \`deleted_at\` timestamp NULL,`;

    await queryRunner.query(`
      CREATE TABLE \`institutional_kpis\` (${audit}
        \`id\` bigint NOT NULL AUTO_INCREMENT,
        \`portfolio_id\` bigint NOT NULL,
        \`number\` int NOT NULL,
        \`code\` varchar(12) NOT NULL,
        PRIMARY KEY (\`id\`),
        UNIQUE INDEX \`uq_ikpi_portfolio_number\` (\`portfolio_id\`, \`number\`),
        UNIQUE INDEX \`uq_ikpi_portfolio_code\` (\`portfolio_id\`, \`code\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
    `);
    await queryRunner.query(
      `ALTER TABLE \`institutional_kpis\` ADD CONSTRAINT \`FK_ikpi_portfolio_id\` FOREIGN KEY (\`portfolio_id\`) REFERENCES \`portfolios\`(\`id\`) ON DELETE RESTRICT`,
    );

    await queryRunner.query(`
      CREATE TABLE \`institutional_kpi_years\` (${audit}
        \`id\` bigint NOT NULL AUTO_INCREMENT,
        \`kpi_id\` bigint NOT NULL,
        \`portfolio_id\` bigint NOT NULL,
        \`year\` smallint NOT NULL,
        \`indicator_element_id\` bigint NOT NULL,
        \`objective_id\` bigint NULL,
        \`statement\` varchar(500) NOT NULL,
        \`calculation_method\` text NULL,
        \`unit_value_id\` bigint NULL,
        \`direction_value_id\` bigint NULL,
        \`frequency_value_id\` bigint NULL,
        \`level_value_id\` bigint NULL,
        \`baseline\` varchar(100) NULL,
        \`target_value\` decimal(18,4) NULL,
        \`previous_target\` decimal(18,4) NULL,
        \`target_mode\` enum ('ORGANIZATION', 'BY_UNIT') NOT NULL DEFAULT 'ORGANIZATION',
        \`present_to_smt\` tinyint NULL,
        \`joint_reporting\` tinyint NOT NULL DEFAULT 0,
        \`data_source\` varchar(500) NULL,
        \`evidence\` varchar(500) NULL,
        \`comments\` text NULL,
        \`readiness\` varchar(500) NULL,
        \`legacy_owner_text\` varchar(500) NULL,
        \`row_version\` int NOT NULL DEFAULT 1,
        PRIMARY KEY (\`id\`),
        UNIQUE INDEX \`uq_ikpiy_kpi_year\` (\`kpi_id\`, \`year\`),
        INDEX \`idx_ikpiy_portfolio_year\` (\`portfolio_id\`, \`year\`),
        INDEX \`idx_ikpiy_indicator_year\` (\`indicator_element_id\`, \`year\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
    `);
    const yearFks: Array<[string, string, string, string]> = [
      ['kpi_id', 'institutional_kpis', 'id', 'kpi_id'],
      ['portfolio_id', 'portfolios', 'id', 'portfolio_id'],
      [
        'indicator_element_id',
        'framework_elements',
        'id',
        'indicator_element_id',
      ],
      ['objective_id', 'institutional_objectives', 'id', 'objective_id'],
      ['unit_value_id', 'control_list_values', 'id', 'unit_value_id'],
      ['direction_value_id', 'control_list_values', 'id', 'direction_value_id'],
      ['frequency_value_id', 'control_list_values', 'id', 'frequency_value_id'],
      ['level_value_id', 'control_list_values', 'id', 'level_value_id'],
    ];
    for (const [column, table, ref, suffix] of yearFks) {
      await queryRunner.query(
        `ALTER TABLE \`institutional_kpi_years\` ADD CONSTRAINT \`FK_ikpiy_${suffix}\` FOREIGN KEY (\`${column}\`) REFERENCES \`${table}\`(\`${ref}\`) ON DELETE RESTRICT`,
      );
    }

    await queryRunner.query(`
      CREATE TABLE \`institutional_kpi_year_people\` (${audit}
        \`id\` bigint NOT NULL AUTO_INCREMENT,
        \`kpi_year_id\` bigint NOT NULL,
        \`role\` enum ('OWNER', 'CUSTODIAN') NOT NULL,
        \`staff_carnet\` varchar(10) ${carnetClause} NOT NULL,
        \`position\` int NOT NULL,
        PRIMARY KEY (\`id\`),
        UNIQUE INDEX \`uq_ikpip_year_role_carnet\` (\`kpi_year_id\`, \`role\`, \`staff_carnet\`),
        INDEX \`idx_ikpip_staff\` (\`staff_carnet\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
    `);
    await queryRunner.query(
      `ALTER TABLE \`institutional_kpi_year_people\` ADD CONSTRAINT \`FK_ikpip_kpi_year_id\` FOREIGN KEY (\`kpi_year_id\`) REFERENCES \`institutional_kpi_years\`(\`id\`) ON DELETE CASCADE`,
    );
    await queryRunner.query(
      `ALTER TABLE \`institutional_kpi_year_people\` ADD CONSTRAINT \`FK_ikpip_staff_carnet\` FOREIGN KEY (\`staff_carnet\`) REFERENCES \`alliance_user_staff\`(\`carnet\`) ON DELETE RESTRICT`,
    );

    await queryRunner.query(`
      CREATE TABLE \`institutional_kpi_year_units\` (${audit}
        \`id\` bigint NOT NULL AUTO_INCREMENT,
        \`kpi_year_id\` bigint NOT NULL,
        \`org_unit_id\` bigint NOT NULL,
        \`unit_target\` decimal(18,4) NULL,
        \`position\` int NOT NULL,
        PRIMARY KEY (\`id\`),
        UNIQUE INDEX \`uq_ikpiu_year_unit\` (\`kpi_year_id\`, \`org_unit_id\`),
        INDEX \`idx_ikpiu_org_unit\` (\`org_unit_id\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
    `);
    await queryRunner.query(
      `ALTER TABLE \`institutional_kpi_year_units\` ADD CONSTRAINT \`FK_ikpiu_kpi_year_id\` FOREIGN KEY (\`kpi_year_id\`) REFERENCES \`institutional_kpi_years\`(\`id\`) ON DELETE CASCADE`,
    );
    await queryRunner.query(
      `ALTER TABLE \`institutional_kpi_year_units\` ADD CONSTRAINT \`FK_ikpiu_org_unit_id\` FOREIGN KEY (\`org_unit_id\`) REFERENCES \`org_units\`(\`id\`) ON DELETE RESTRICT`,
    );

    await queryRunner.query(`
      CREATE TABLE \`institutional_kpi_change_log\` (${audit}
        \`id\` bigint NOT NULL AUTO_INCREMENT,
        \`kpi_id\` bigint NULL,
        \`portfolio_id\` bigint NOT NULL,
        \`year\` smallint NOT NULL,
        \`action\` enum ('seed', 'create', 'update', 'move', 'delete', 'carry_forward', 'deadline') NOT NULL,
        \`changes\` json NOT NULL,
        PRIMARY KEY (\`id\`),
        INDEX \`idx_ikpicl_portfolio_year_kpi\` (\`portfolio_id\`, \`year\`, \`kpi_id\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
    `);

    await queryRunner.query(`
      CREATE TABLE \`institutional_kpi_year_settings\` (${audit}
        \`id\` bigint NOT NULL AUTO_INCREMENT,
        \`portfolio_id\` bigint NOT NULL,
        \`year\` smallint NOT NULL,
        \`reporting_deadline\` varchar(200) NULL,
        PRIMARY KEY (\`id\`),
        UNIQUE INDEX \`uq_ikpis_portfolio_year\` (\`portfolio_id\`, \`year\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
    `);
    await queryRunner.query(
      `ALTER TABLE \`institutional_kpi_year_settings\` ADD CONSTRAINT \`FK_ikpis_portfolio_id\` FOREIGN KEY (\`portfolio_id\`) REFERENCES \`portfolios\`(\`id\`) ON DELETE RESTRICT`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE \`institutional_kpi_year_settings\``);
    await queryRunner.query(`DROP TABLE \`institutional_kpi_change_log\``);
    await queryRunner.query(`DROP TABLE \`institutional_kpi_year_units\``);
    await queryRunner.query(`DROP TABLE \`institutional_kpi_year_people\``);
    await queryRunner.query(`DROP TABLE \`institutional_kpi_years\``);
    await queryRunner.query(`DROP TABLE \`institutional_kpis\``);
  }
}
