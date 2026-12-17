import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { LoggerUtil } from '../../shared/utils/logger.util';
import { evaluateSyncGate } from './eligibility/sync-gate';
import { ResultPrmsSyncLogRepository } from './repositories/result-prms-sync-log.repository';
import { ResultPrmsSyncService } from './result-prms-sync.service';

export interface PrmsAutoSyncTriggerInput {
  resultOfficialCode: number;
  year: number;
  /** Captured by the caller from the live request, never read here. */
  actingUserId: number;
  /** `false` when the saved row is a live row; absent when unknown. */
  savedRowIsVersion?: boolean;
}

const asBoolean = (value: unknown): boolean =>
  value === true || value === 1 || value === '1';

/**
 * Starts the PRMS push in the background after a save or an approval commits.
 * Resolves `true` only when a push was started; never throws.
 */
// @akili-spec changes/prms-auto-sync
@Injectable()
export class PrmsAutoSyncTrigger {
  private readonly logger = new LoggerUtil({ name: PrmsAutoSyncTrigger.name });

  constructor(
    private readonly dataSource: DataSource,
    private readonly logRepository: ResultPrmsSyncLogRepository,
    private readonly syncService: ResultPrmsSyncService,
  ) {}

  async triggerAfterCommit(input: PrmsAutoSyncTriggerInput): Promise<boolean> {
    const label = `result ${input.resultOfficialCode} year ${input.year}`;
    try {
      return await this.run(input, label);
    } catch (error) {
      this.logger._error(
        `PRMS auto-sync failed(pre-flight) ${label}: ${this.describe(error)}`,
      );
      return false;
    }
  }

  private async run(
    input: PrmsAutoSyncTriggerInput,
    label: string,
  ): Promise<boolean> {
    if (input.actingUserId == null) {
      return this.skip(label, 'no_acting_user');
    }
    if (input.savedRowIsVersion === false) {
      return this.skip(label, 'live_row');
    }

    const versionId = await this.resolveVersionId(input);
    if (versionId == null) {
      return this.skip(label, 'no_version');
    }

    const snapshot = await this.logRepository.loadGateSnapshot(versionId);
    const gate = evaluateSyncGate(snapshot);
    if (!gate.allowed) {
      return this.skip(label, gate.entryId ?? 'gate');
    }

    if (!(await this.hasContribution(versionId))) {
      return this.skip(label, 'no_contribution');
    }

    this.logger._log(`PRMS auto-sync started ${label}`);
    // Not awaited: the PRMS call must never hold the user's response.
    void this.syncService
      .sync(versionId, { actingUserId: input.actingUserId })
      .catch((error: unknown) => {
        this.logger._error(
          `PRMS auto-sync failed(${this.describe(error)}) ${label}`,
        );
      });
    return true;
  }

  /** NULL `platform_code` is STAR (KZ-012). */
  private async resolveVersionId(
    input: PrmsAutoSyncTriggerInput,
  ): Promise<number | null> {
    const rows: Array<{ result_id: number | string }> =
      await this.dataSource.query(
        `
      SELECT r.result_id
      FROM results r
      WHERE r.result_official_code = ?
        AND r.report_year_id = ?
        AND r.is_snapshot = TRUE
        AND r.is_active = TRUE
        AND (r.platform_code = 'STAR' OR r.platform_code IS NULL)
      ORDER BY r.result_id DESC
      LIMIT 1
      `,
        [input.resultOfficialCode, input.year],
      );
    const row = rows?.[0];
    return row ? Number(row.result_id) : null;
  }

  private async hasContribution(versionId: number): Promise<boolean> {
    const rows: Array<{ has_contribution: unknown }> =
      await this.dataSource.query(
        `
      SELECT has_contribution
      FROM result_pool_funding_alignment
      WHERE result_id = ?
        AND is_active = TRUE
      LIMIT 1
      `,
        [versionId],
      );
    return asBoolean(rows?.[0]?.has_contribution);
  }

  private skip(label: string, entry: string): false {
    this.logger._log(`PRMS auto-sync skipped(${entry}) ${label}`);
    return false;
  }

  private describe(error: unknown): string {
    return error instanceof Error ? error.message : String(error);
  }
}
