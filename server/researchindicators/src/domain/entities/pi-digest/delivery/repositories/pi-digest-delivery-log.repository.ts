// @akili-spec changes/pi-activity-digest/pi-digest-schedule
import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import {
  PiDigestEnvironmentEnum,
  PiDigestLogStatusEnum,
} from '../enum/pi-digest-delivery.enum';
import { fromUtcSql, toUtcSql, utcColumnSql } from './pi-digest-utc';

/** One attempt (R-PDS-010). The four email lists are never null: `[]` when empty. */
export interface PiDigestDeliveryLogInsert {
  pi_digest_run_id: number;
  environment: PiDigestEnvironmentEnum;
  carnet: string;
  sec_user_id: number | null;
  period_start: Date;
  period_end: Date;
  sent_at: Date;
  subject: string | null;
  to_emails: string[];
  cc_emails: string[];
  intended_to_emails: string[];
  intended_cc_emails: string[];
  status: PiDigestLogStatusEnum;
  error_message: string | null;
  content_snapshot: Record<string, unknown> | null;
}

/**
 * Append-only delivery log (design §3.2). It only inserts and reads; nothing
 * here updates or deletes a row.
 */
@Injectable()
export class PiDigestDeliveryLogRepository {
  constructor(private readonly dataSource: DataSource) {}

  /** Appends one row and returns its id. */
  async insert(row: PiDigestDeliveryLogInsert): Promise<number> {
    const result = (await this.dataSource.query(
      `INSERT INTO pi_digest_delivery_log
        (pi_digest_run_id, environment, carnet, sec_user_id, period_start,
         period_end, sent_at, subject, to_emails, cc_emails,
         intended_to_emails, intended_cc_emails, status, error_message,
         content_snapshot)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        row.pi_digest_run_id,
        row.environment,
        row.carnet,
        row.sec_user_id,
        toUtcSql(row.period_start),
        toUtcSql(row.period_end),
        toUtcSql(row.sent_at),
        row.subject,
        JSON.stringify(row.to_emails),
        JSON.stringify(row.cc_emails),
        JSON.stringify(row.intended_to_emails),
        JSON.stringify(row.intended_cc_emails),
        row.status,
        row.error_message,
        row.content_snapshot === null
          ? null
          : JSON.stringify(row.content_snapshot),
      ],
    )) as { insertId?: number | string };
    return Number(result.insertId);
  }

  /**
   * The `period_end` of each PI's most recent `SENT` row in the environment
   * (R-PDS-005). `FAILED` rows and other environments never move it.
   */
  async lastSentEndByCarnet(
    environment: PiDigestEnvironmentEnum,
  ): Promise<Map<string, Date>> {
    const rows = (await this.dataSource.query(
      `SELECT carnet, ${utcColumnSql('MAX(period_end)')} AS period_end
      FROM pi_digest_delivery_log
      WHERE environment = ?
        AND status = ?
      GROUP BY carnet`,
      [environment, PiDigestLogStatusEnum.SENT],
    )) as { carnet: string; period_end: string }[];
    return new Map(rows.map((row) => [row.carnet, fromUtcSql(row.period_end)]));
  }
}
