import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Adds nullable orcidId on alliance_user_staff.
 * down drops the column. No backfill. No bind placeholders in the SQL.
 */
export class AddOrcidIdToAllianceUserStaff1796915981034
  implements MigrationInterface
{
  name = 'AddOrcidIdToAllianceUserStaff1796915981034';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE \`alliance_user_staff\`
         ADD COLUMN \`orcidId\` text NULL AFTER \`position\``,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE \`alliance_user_staff\`
         DROP COLUMN \`orcidId\``,
    );
  }
}
