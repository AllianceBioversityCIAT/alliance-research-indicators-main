// @akili-spec changes/pi-activity-digest/pi-digest-schedule
import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * PI activity digest scheduling (design §3.1-§3.3): the run table that claims a
 * slot, the append-only delivery log, and the five `app_config` rows.
 *
 * - Both tables are `utf8mb4_0900_ai_ci`, the connection collation (P-14).
 * - Explicit DATETIME(3) columns hold UTC; the repository writes and reads them
 *   as explicit UTC strings (DD-4).
 * - The seed inserts are parameterised: `orm.config` sets `namedPlaceholders`
 *   and the descriptions contain `:` text (P-17).
 * - Keys and values are string literals, not enum imports (DD-8).
 */
const SEED_ROWS: ReadonlyArray<{
  key: string;
  field: string;
  value: string;
  description: string;
}> = [
  {
    key: 'EMAIL.PI_DIGEST.ENABLED',
    field: 'ENABLED',
    value: 'false',
    description:
      'Kill switch for the scheduled PI activity digest. Allowed values: true or false. Seeded off, nothing is sent until it is set to true. Outside Prod, every digest goes to the test address.',
  },
  {
    key: 'EMAIL.PI_DIGEST.FREQUENCY',
    field: 'FREQUENCY',
    value: 'weekly',
    description:
      'How often the PI activity digest runs. Allowed values: weekly or biweekly. Outside Prod, every digest goes to the test address.',
  },
  {
    key: 'EMAIL.PI_DIGEST.SEND_DAY',
    field: 'SEND_DAY',
    value: 'MONDAY',
    description:
      'Day of the week the PI activity digest is sent. Allowed values: MONDAY, TUESDAY, WEDNESDAY, THURSDAY or FRIDAY. Outside Prod, every digest goes to the test address.',
  },
  {
    key: 'EMAIL.PI_DIGEST.SEND_TIME',
    field: 'SEND_TIME',
    value: '08:00',
    description:
      'Time of day the PI activity digest is sent, in the zone of the date-format config, in quarter hours. Allowed values: HH:00, HH:15, HH:30 or HH:45 (24-hour clock). Outside Prod, every digest goes to the test address.',
  },
  {
    key: 'EMAIL.PI_DIGEST.TEST_TO_EMAIL',
    field: 'TEST_TO_EMAIL',
    value: '',
    description:
      'Comma-separated test addresses. Outside Prod, every PI activity digest is sent to these addresses and to no one else. Leave empty in Prod.',
  },
];

export class CreatePiDigestDelivery1796400219042 implements MigrationInterface {
  name = 'CreatePiDigestDelivery1796400219042';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE \`pi_digest_runs\` (
        \`created_at\` timestamp(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
        \`created_by\` bigint NULL,
        \`updated_at\` timestamp(6) NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
        \`updated_by\` bigint NULL,
        \`is_active\` tinyint NOT NULL DEFAULT 1,
        \`deleted_at\` timestamp NULL,
        \`pi_digest_run_id\` bigint NOT NULL AUTO_INCREMENT,
        \`slot_at\` datetime(3) NOT NULL,
        \`environment\` varchar(8) NOT NULL,
        \`frequency\` varchar(16) NOT NULL,
        \`timezone\` varchar(64) NOT NULL,
        \`started_at\` datetime(3) NOT NULL,
        \`finished_at\` datetime(3) NULL,
        \`status\` varchar(16) NOT NULL,
        \`error_message\` text NULL,
        \`pi_count\` int NULL,
        \`sent_count\` int NULL,
        \`failed_count\` int NULL,
        PRIMARY KEY (\`pi_digest_run_id\`),
        UNIQUE KEY \`uq_pi_digest_runs_slot_env\` (\`slot_at\`, \`environment\`),
        KEY \`idx_pi_digest_runs_env_started\` (\`environment\`, \`started_at\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
    `);

    await queryRunner.query(`
      CREATE TABLE \`pi_digest_delivery_log\` (
        \`created_at\` timestamp(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
        \`created_by\` bigint NULL,
        \`updated_at\` timestamp(6) NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
        \`updated_by\` bigint NULL,
        \`is_active\` tinyint NOT NULL DEFAULT 1,
        \`deleted_at\` timestamp NULL,
        \`pi_digest_delivery_log_id\` bigint NOT NULL AUTO_INCREMENT,
        \`pi_digest_run_id\` bigint NOT NULL,
        \`environment\` varchar(8) NOT NULL,
        \`carnet\` varchar(64) NOT NULL,
        \`sec_user_id\` bigint NULL,
        \`period_start\` datetime(3) NOT NULL,
        \`period_end\` datetime(3) NOT NULL,
        \`sent_at\` datetime(3) NOT NULL,
        \`subject\` varchar(512) NULL,
        \`to_emails\` json NOT NULL,
        \`cc_emails\` json NOT NULL,
        \`intended_to_emails\` json NOT NULL,
        \`intended_cc_emails\` json NOT NULL,
        \`status\` varchar(16) NOT NULL,
        \`error_message\` text NULL,
        \`content_snapshot\` json NULL,
        PRIMARY KEY (\`pi_digest_delivery_log_id\`),
        KEY \`idx_pi_digest_delivery_log_env_carnet\` (\`environment\`, \`carnet\`, \`status\`, \`period_end\`),
        KEY \`idx_pi_digest_delivery_log_run\` (\`pi_digest_run_id\`),
        CONSTRAINT \`FK_pi_digest_delivery_log_run\` FOREIGN KEY (\`pi_digest_run_id\`) REFERENCES \`pi_digest_runs\` (\`pi_digest_run_id\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
    `);

    for (const row of SEED_ROWS) {
      await queryRunner.query(
        `INSERT INTO app_config (\`key\`, \`description\`, \`category\`, \`subcategory\`, \`field\`, \`simple_value\`) VALUES (?, ?, ?, ?, ?, ?);`,
        [row.key, row.description, 'EMAIL', 'PI_DIGEST', row.field, row.value],
      );
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    for (const row of SEED_ROWS) {
      await queryRunner.query(`DELETE FROM app_config WHERE \`key\` = ?;`, [
        row.key,
      ]);
    }

    await queryRunner.query(`DROP TABLE \`pi_digest_delivery_log\``);
    await queryRunner.query(`DROP TABLE \`pi_digest_runs\``);
  }
}
