// @akili-spec changes/pi-activity-digest/pi-digest-schedule
import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import type { PiDigestConfig } from '../config/pi-digest-config.parser';
import {
  PiDigestEnvironmentEnum,
  PiDigestRunStatusEnum,
} from '../enum/pi-digest-delivery.enum';
import { fromUtcSql, toUtcSql, utcColumnSql } from './pi-digest-utc';

/** A run row with its DATETIME columns read back as UTC instants. */
export interface PiDigestRunRecord {
  pi_digest_run_id: number;
  slot_at: Date;
  environment: PiDigestEnvironmentEnum;
  frequency: string;
  timezone: string;
  started_at: Date;
  finished_at: Date | null;
  status: PiDigestRunStatusEnum;
  error_message: string | null;
  pi_count: number | null;
  sent_count: number | null;
  failed_count: number | null;
}

export interface PiDigestRunCounts {
  pi_count: number | null;
  sent_count: number | null;
  failed_count: number | null;
}

const DUPLICATE_ENTRY_CODE = 'ER_DUP_ENTRY';

interface DriverErrorLike {
  code?: string;
  driverError?: { code?: string };
}

const isDuplicateEntry = (error: unknown): boolean => {
  const candidate = error as DriverErrorLike;
  return (
    candidate?.code === DUPLICATE_ENTRY_CODE ||
    candidate?.driverError?.code === DUPLICATE_ENTRY_CODE
  );
};

interface MutationResult {
  affectedRows?: number;
  insertId?: number | string;
}

/**
 * Run state of the PI digest (design §3.1). Every query is raw SQL on the two
 * new tables only: no join to a legacy table, so no collation can clash (P-14).
 */
@Injectable()
export class PiDigestRunRepository {
  constructor(private readonly dataSource: DataSource) {}

  /**
   * Claims a slot by inserting a `RUNNING` row on `UNIQUE(slot_at,
   * environment)` (DD-3). Returns `null` on a duplicate key and only on a
   * duplicate key; every other error is rethrown.
   */
  async claim(
    slot: Date,
    environment: PiDigestEnvironmentEnum,
    config: Pick<PiDigestConfig, 'frequency' | 'timezone'>,
    now: Date,
  ): Promise<PiDigestRunRecord | null> {
    try {
      const result = (await this.dataSource.query(
        `INSERT INTO pi_digest_runs
          (slot_at, environment, frequency, timezone, started_at, status)
        VALUES (?, ?, ?, ?, ?, ?)`,
        [
          toUtcSql(slot),
          environment,
          config.frequency,
          config.timezone,
          toUtcSql(now),
          PiDigestRunStatusEnum.RUNNING,
        ],
      )) as MutationResult;
      return {
        pi_digest_run_id: Number(result.insertId),
        slot_at: slot,
        environment,
        frequency: config.frequency,
        timezone: config.timezone,
        started_at: now,
        finished_at: null,
        status: PiDigestRunStatusEnum.RUNNING,
        error_message: null,
        pi_count: null,
        sent_count: null,
        failed_count: null,
      };
    } catch (error) {
      if (isDuplicateEntry(error)) return null;
      throw error;
    }
  }

  /**
   * The cycle guard (DD-13): any run of the environment, of any status, that
   * started at or after `windowStart`. The window is open-ended, so a run that
   * started after the slot still blocks.
   */
  async existsStartedSince(
    windowStart: Date,
    environment: PiDigestEnvironmentEnum,
  ): Promise<boolean> {
    const rows = (await this.dataSource.query(
      `SELECT 1 AS found
      FROM pi_digest_runs
      WHERE environment = ?
        AND started_at >= ?
      LIMIT 1`,
      [environment, toUtcSql(windowStart)],
    )) as unknown[];
    return rows.length > 0;
  }

  /**
   * Closes a run. The update is conditional on `RUNNING` (F-4), so a run that
   * was swept as `INTERRUPTED` keeps that status. Returns the rows affected:
   * `0` means the run was no longer running.
   */
  async close(
    runId: number,
    status: PiDigestRunStatusEnum,
    counts: PiDigestRunCounts | null,
    error: string | null,
    finishedAt: Date = new Date(),
  ): Promise<number> {
    const result = (await this.dataSource.query(
      `UPDATE pi_digest_runs
      SET status = ?,
          finished_at = ?,
          error_message = ?,
          pi_count = ?,
          sent_count = ?,
          failed_count = ?
      WHERE pi_digest_run_id = ?
        AND status = ?`,
      [
        status,
        toUtcSql(finishedAt),
        error,
        counts?.pi_count ?? null,
        counts?.sent_count ?? null,
        counts?.failed_count ?? null,
        runId,
        PiDigestRunStatusEnum.RUNNING,
      ],
    )) as MutationResult;
    return Number(result.affectedRows ?? 0);
  }

  /**
   * Startup sweep (S-8): every `RUNNING` run of the environment that started
   * before `olderThan` becomes `INTERRUPTED`. Returns the rows swept.
   */
  async sweepInterrupted(
    environment: PiDigestEnvironmentEnum,
    olderThan: Date,
    now: Date,
  ): Promise<number> {
    const result = (await this.dataSource.query(
      `UPDATE pi_digest_runs
      SET status = ?,
          finished_at = ?
      WHERE environment = ?
        AND status = ?
        AND started_at < ?`,
      [
        PiDigestRunStatusEnum.INTERRUPTED,
        toUtcSql(now),
        environment,
        PiDigestRunStatusEnum.RUNNING,
        toUtcSql(olderThan),
      ],
    )) as MutationResult;
    return Number(result.affectedRows ?? 0);
  }

  /**
   * `started_at` of the most recent run of the environment that wrote at least
   * one `SENT` row (C-6, DD-2), or `null` when there is none.
   */
  async lastSentRunStart(
    environment: PiDigestEnvironmentEnum,
  ): Promise<Date | null> {
    const rows = (await this.dataSource.query(
      `SELECT ${utcColumnSql('MAX(r.started_at)')} AS started_at
      FROM pi_digest_runs r
      WHERE r.environment = ?
        AND EXISTS (
          SELECT 1
          FROM pi_digest_delivery_log l
          WHERE l.pi_digest_run_id = r.pi_digest_run_id
            AND l.status = 'SENT'
        )`,
      [environment],
    )) as { started_at: string | null }[];
    const value = rows[0]?.started_at;
    return value ? fromUtcSql(value) : null;
  }
}
