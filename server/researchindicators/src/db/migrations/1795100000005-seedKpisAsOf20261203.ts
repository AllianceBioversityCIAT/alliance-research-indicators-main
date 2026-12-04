import { MigrationInterface, QueryRunner } from 'typeorm';
import {
  removeInstitutionalKpisSeed,
  seedInstitutionalKpis,
} from '../seeds/institutional-kpis.seed';

/**
 * Institutional KPI seed, Portfolio 2, year 2026
 * (docs/specs/institutional-performance/institutional-indicators, design
 * section 3.4 and 11, R-KPI-022, R-KPI-017; migration name per the owner
 * decision of 2026-12-03, execution.md T-12).
 *
 * The seed runs on its own query runner and its own transaction, as
 * `1795000000003-seedStrategyFramework` does: in the default migration mode
 * the shared runner is not a real transaction once earlier DDL has
 * committed. This file does not set `transaction`.
 *
 * Idempotent by KPI code: a code already present is left untouched, and an
 * existing 2026 deadline row is never overwritten. `down` deletes only the
 * KPIs this seed created (those with a `seed` change-log row), with their 2026
 * year rows and change log, and the deadline only while it still holds the
 * seeded text. A pre-existing KPI under a seeded code is left alone.
 *
 * This file exports ONLY its migration class.
 *
 * @akili-spec institutional-performance/institutional-indicators
 */
export class SeedKpisAsOf202612031795100000005 implements MigrationInterface {
  name = 'SeedKpisAsOf202612031795100000005';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await this.runInDedicatedTransaction(queryRunner, seedInstitutionalKpis);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await this.runInDedicatedTransaction(
      queryRunner,
      removeInstitutionalKpisSeed,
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
