// @akili-spec institutional-performance/institutional-indicators
import { MigrationInterface, QueryRunner } from 'typeorm';
import {
  removeKpiListAttributesSeed,
  seedKpiListAttributes,
} from '../seeds/kpi-list-attributes.seed';

/**
 * KPI control-list attributes seed
 * (docs/specs/institutional-performance/institutional-indicators, design
 * section 3.4, R-KPI-004, D-KPI-15).
 *
 * Adds 9 system attributes and 48 value-attribute rows onto the EXISTING KPI
 * lists 1-4 (values 1-17). It creates no list and no value, and fails naming
 * the list or value when one is missing or sits in the wrong list.
 *
 * The seed runs on its own query runner and its own transaction (child 3
 * pattern, `1795000000003-seedStrategyFramework.ts`): the shared runner is not
 * a real transaction once earlier DDL has committed. This file does not set
 * `transaction`, because an explicit override is rejected when pending
 * migrations run together.
 *
 * `down` removes only the seeded attributes and their value rows, never a
 * list or a value.
 *
 * This file exports ONLY its migration class.
 */
export class SeedKpiListAttributes1795100000002 implements MigrationInterface {
  name = 'SeedKpiListAttributes1795100000002';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await this.runInDedicatedTransaction(queryRunner, seedKpiListAttributes);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await this.runInDedicatedTransaction(
      queryRunner,
      removeKpiListAttributesSeed,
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
