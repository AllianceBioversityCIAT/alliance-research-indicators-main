// @akili-spec institutional-performance/institutional-indicators
import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Rework A10 (owner decision 2026-12-02): the three `kpi.level` hints seeded by
 * `1795100000002-seedKpiListAttributes` gain a final period.
 *
 * Rows are targeted by list key + attribute key + value id (15/16/17), never by
 * auto-increment attribute ids. Each statement also matches the CURRENT text,
 * so a re-run is a no-op and an Admin-edited hint is never overwritten.
 */
const HINTS: ReadonlyArray<{ valueId: number; old: string; next: string }> = [
  {
    valueId: 15,
    old: 'Institutional direction, followed by the SMT',
    next: 'Institutional direction, followed by the SMT.',
  },
  {
    valueId: 16,
    old: 'Unit or programme level, medium term',
    next: 'Unit or programme level, medium term.',
  },
  {
    valueId: 17,
    old: 'Day-to-day processes',
    next: 'Day-to-day processes.',
  },
];

const q = (text: string): string => `'${text.replace(/'/g, "''")}'`;

export class AddPeriodToKpiLevelHints1795100000003
  implements MigrationInterface
{
  name = 'AddPeriodToKpiLevelHints1795100000003';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await this.swap(queryRunner, 'old', 'next');
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await this.swap(queryRunner, 'next', 'old');
  }

  private async swap(
    queryRunner: QueryRunner,
    from: 'old' | 'next',
    to: 'old' | 'next',
  ): Promise<void> {
    for (const hint of HINTS) {
      await queryRunner.query(`
        UPDATE \`control_list_value_attributes\` v
        JOIN \`control_list_attributes\` a ON a.\`id\` = v.\`attribute_id\`
        JOIN \`control_lists\` l ON l.\`id\` = a.\`list_id\`
        SET v.\`value\` = ${q(hint[to])}
        WHERE l.\`list_key\` = 'kpi.level' AND a.\`attr_key\` = 'hint'
          AND v.\`value_id\` = ${hint.valueId} AND v.\`value\` = ${q(hint[from])}
      `);
    }
  }
}
