// @akili-spec institutional-performance/kpi-reporting
import { MigrationInterface, QueryRunner } from 'typeorm';
import {
  removeKpiReportingAttributesSeed,
  seedKpiReportingAttributes,
} from '../seeds/kpi-list-attributes.seed';

/**
 * KPI reporting control-list attributes (kpi-reporting design 3.3, 3.5;
 * R-RPT-010 AC.4, JD-W5): `aggregation` on `kpi.unit_of_measure` (values 1-7)
 * and `lower_is_better` on `kpi.direction` (values 8-10), as system attributes
 * with 10 value rows. Values resolve by FIXED VALUE ID after the list
 * membership assertion (child 4 path), never by code or label; every insert is
 * `WHERE NOT EXISTS`, so a second run inserts 0 rows.
 *
 * Same dedicated query runner and transaction as
 * `1795100000002-seedKpiListAttributes.ts`. `down` removes only these two
 * attributes and their value rows.
 *
 * This file exports ONLY its migration class.
 */
export class SeedKpiReportingAttributes1797000000003
  implements MigrationInterface
{
  name = 'SeedKpiReportingAttributes1797000000003';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await this.runInDedicatedTransaction(
      queryRunner,
      seedKpiReportingAttributes,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await this.runInDedicatedTransaction(
      queryRunner,
      removeKpiReportingAttributesSeed,
    );
  }

  private async runInDedicatedTransaction(
    queryRunner: QueryRunner,
    work: (dedicated: QueryRunner) => Promise<unknown>,
  ): Promise<void> {
    const dedicated = queryRunner.connection.createQueryRunner();
    await dedicated.connect();
    try {
      await dedicated.startTransaction();
      try {
        await work(dedicated);
        await dedicated.commitTransaction();
      } catch (error) {
        await dedicated.rollbackTransaction();
        throw error;
      }
    } finally {
      await dedicated.release();
    }
  }
}
