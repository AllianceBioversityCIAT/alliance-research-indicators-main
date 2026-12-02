// @akili-spec institutional-performance/institutional-indicators
import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Control Lists typed attributes
 * (docs/specs/institutional-performance/institutional-indicators, design
 * section 3.2, R-KPI-001, R-KPI-002).
 *
 * `control_list_attributes` declares the metadata a list's values carry; the
 * pair (`list_id`, `attr_key`) is unique (`uq_cla_list_key`). `min_value` and
 * `max_value` apply to NUMBER attributes only. `control_list_value_attributes`
 * stores one string per (value, attribute); both foreign keys CASCADE, so a
 * value or an attribute that is physically deleted takes its rows with it.
 *
 * This file exports ONLY its migration class. `down` drops the value table
 * first, then the attribute table. It fails naming the count when a
 * non-system attribute exists (design section 11), so a revert never silently
 * discards data an Admin declared.
 */
export class CreateControlListAttributes1795100000000
  implements MigrationInterface
{
  name = 'CreateControlListAttributes1795100000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE \`control_list_attributes\` (
        \`created_at\` timestamp(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
        \`created_by\` bigint NULL,
        \`updated_at\` timestamp(6) NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
        \`updated_by\` bigint NULL,
        \`is_active\` tinyint NOT NULL DEFAULT 1,
        \`deleted_at\` timestamp NULL,
        \`id\` bigint NOT NULL AUTO_INCREMENT,
        \`list_id\` bigint NOT NULL,
        \`attr_key\` varchar(50) NOT NULL,
        \`name\` varchar(150) NOT NULL,
        \`description\` varchar(500) NULL,
        \`data_type\` enum ('BOOLEAN', 'NUMBER', 'TEXT', 'CHOICE') NOT NULL,
        \`choices\` json NULL,
        \`min_value\` decimal(18,4) NULL,
        \`max_value\` decimal(18,4) NULL,
        \`is_required\` tinyint NOT NULL DEFAULT 0,
        \`default_value\` varchar(500) NULL,
        \`is_system\` tinyint NOT NULL DEFAULT 0,
        \`display_order\` int NOT NULL DEFAULT 0,
        PRIMARY KEY (\`id\`),
        UNIQUE INDEX \`uq_cla_list_key\` (\`list_id\`, \`attr_key\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);
    await queryRunner.query(
      `ALTER TABLE \`control_list_attributes\` ADD CONSTRAINT \`FK_control_list_attributes_list_id\` FOREIGN KEY (\`list_id\`) REFERENCES \`control_lists\`(\`id\`) ON DELETE CASCADE`,
    );

    await queryRunner.query(`
      CREATE TABLE \`control_list_value_attributes\` (
        \`created_at\` timestamp(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
        \`created_by\` bigint NULL,
        \`updated_at\` timestamp(6) NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
        \`updated_by\` bigint NULL,
        \`is_active\` tinyint NOT NULL DEFAULT 1,
        \`deleted_at\` timestamp NULL,
        \`value_id\` bigint NOT NULL,
        \`attribute_id\` bigint NOT NULL,
        \`value\` varchar(500) NULL,
        PRIMARY KEY (\`value_id\`, \`attribute_id\`),
        INDEX \`idx_clva_attribute\` (\`attribute_id\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);
    await queryRunner.query(
      `ALTER TABLE \`control_list_value_attributes\` ADD CONSTRAINT \`FK_control_list_value_attributes_value_id\` FOREIGN KEY (\`value_id\`) REFERENCES \`control_list_values\`(\`id\`) ON DELETE CASCADE`,
    );
    await queryRunner.query(
      `ALTER TABLE \`control_list_value_attributes\` ADD CONSTRAINT \`FK_control_list_value_attributes_attribute_id\` FOREIGN KEY (\`attribute_id\`) REFERENCES \`control_list_attributes\`(\`id\`) ON DELETE CASCADE`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    const rows: Array<{ n: string | number }> = await queryRunner.query(
      `SELECT COUNT(*) AS n FROM \`control_list_attributes\` WHERE \`is_system\` = 0`,
    );
    const count = Number(rows[0]?.n ?? 0);
    if (count > 0) {
      throw new Error(
        `Cannot drop control_list_attributes: ${count} non-system attribute(s) exist`,
      );
    }
    await queryRunner.query(`DROP TABLE \`control_list_value_attributes\``);
    await queryRunner.query(`DROP TABLE \`control_list_attributes\``);
  }
}
