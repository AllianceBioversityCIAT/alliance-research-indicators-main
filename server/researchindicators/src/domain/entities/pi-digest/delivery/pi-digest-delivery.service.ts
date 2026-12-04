// @akili-spec changes/pi-activity-digest/pi-digest-schedule
import { Injectable } from '@nestjs/common';
import { LoggerUtil } from '../../../shared/utils/logger.util';
import { EmailBody } from '../../../tools/broker/dto/mailer.dto';
import { MessageMicroservice } from '../../../tools/broker/message.microservice';
import { PiDigestPayloadDto } from '../dto/pi-digest-payload.dto';
import {
  PiDigestEmailRenderer,
  PiDigestRenderManyResult,
} from '../email/pi-digest-email.renderer';
import {
  defaultPeriod,
  PiDigestPeriodBounds,
} from '../period/pi-digest-period';
import { PiDigestService } from '../pi-digest.service';
import type { PiDigestConfig } from './config/pi-digest-config.parser';
import {
  PiDigestEnvironmentEnum,
  PiDigestLogStatusEnum,
  PiDigestRunStatusEnum,
} from './enum/pi-digest-delivery.enum';
import {
  buildRecipients,
  PiDigestRecipients,
} from './recipients/pi-digest-recipients';
import {
  PiDigestDeliveryLogInsert,
  PiDigestDeliveryLogRepository,
} from './repositories/pi-digest-delivery-log.repository';
import { PiDigestRecipientsRepository } from './repositories/pi-digest-recipients.repository';
import {
  PiDigestRunCounts,
  PiDigestRunRecord,
  PiDigestRunRepository,
} from './repositories/pi-digest-run.repository';

const NO_PI_EMAIL = 'PI has no email address';
const NO_TEST_ADDRESS = 'no test address configured';

/** The `reason=<code>` of a per-PI failure line. Never an address or a body. */
type FailureReason =
  | 'aggregation_failed'
  | 'render_failed'
  | 'no_pi_email'
  | 'no_test_address'
  | 'send_failed'
  | 'unexpected';

/** One PI of the run, with its own R-PDS-005 period. */
interface PiEntry {
  carnet: string;
  secUserId: number | null;
  email: string;
  period: PiDigestPeriodBounds;
  /** The payload for the PI's own period; `null` when it could not be built. */
  payload: PiDigestPayloadDto | null;
  aggregationError: string | null;
}

const errorMessage = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

const byCarnet = (a: { carnet: string }, b: { carnet: string }): number =>
  a.carnet < b.carnet ? -1 : a.carnet > b.carnet ? 1 : 0;

/**
 * The delivery run of the PI digest (design §5.4). One run-level try/catch
 * closes the run as `FAILED` when anything outside a single PI's send throws;
 * each PI is isolated in its own catch and writes exactly one log row. Sends
 * are sequential and awaited (DD-11, DD-14). Nothing here logs an address or an
 * email body (NFR-PDS-003).
 */
@Injectable()
export class PiDigestDeliveryService {
  private readonly logger = new LoggerUtil({
    name: PiDigestDeliveryService.name,
  });

  constructor(
    private readonly digest: PiDigestService,
    private readonly renderer: PiDigestEmailRenderer,
    private readonly runs: PiDigestRunRepository,
    private readonly deliveryLog: PiDigestDeliveryLogRepository,
    private readonly recipientsRepository: PiDigestRecipientsRepository,
    private readonly messages: MessageMicroservice,
  ) {}

  /**
   * Runs a claimed slot. Never throws: every failure is recorded on the run
   * row and in the application log. The config is copied here, once, so a
   * change after the run started has no effect (R-PDS-004).
   */
  async run(run: PiDigestRunRecord, config: PiDigestConfig): Promise<void> {
    const startedMs = Date.now();
    const cfg: PiDigestConfig = {
      ...config,
      testAddresses: [...config.testAddresses],
    };
    const counts: PiDigestRunCounts = {
      pi_count: 0,
      sent_count: 0,
      failed_count: 0,
    };

    try {
      const entries = await this.prepare(run, cfg);
      counts.pi_count = entries.length;
      const rendered = await this.renderAll(entries);
      const delegates =
        await this.recipientsRepository.activeDelegateEmailsByCarnet(
          entries.map((entry) => entry.carnet),
        );

      for (const entry of entries) {
        const row = await this.deliver(
          run,
          cfg,
          entry,
          rendered.get(entry.carnet),
          delegates.get(entry.carnet) ?? [],
        );
        if (row.status === PiDigestLogStatusEnum.SENT) counts.sent_count++;
        else counts.failed_count++;
        await this.record(row);
      }
    } catch (error) {
      await this.failRun(run, cfg, error, startedMs);
      return;
    }

    await this.completeRun(run, cfg, counts, startedMs);
  }

  /** Steps 1 to 3 of design §5.4: the starts and the aggregation. */
  private async prepare(
    run: PiDigestRunRecord,
    cfg: PiDigestConfig,
  ): Promise<PiEntry[]> {
    const env = run.environment;
    const end = run.started_at;
    const lastSent = await this.deliveryLog.lastSentEndByCarnet(env);
    const defaultStart = defaultPeriod(cfg.frequency, end).start;
    const baseStart = (await this.runs.lastSentRunStart(env)) ?? defaultStart;

    const all = [
      ...(await this.digest.aggregateAll({ start: baseStart, end })),
    ];
    all.sort((a, b) => byCarnet(a.pi, b.pi));

    const entries: PiEntry[] = [];
    for (const payload of all) {
      const { carnet, email, sec_user_id } = payload.pi;
      const start = lastSent.get(carnet) ?? defaultStart;
      const entry: PiEntry = {
        carnet,
        secUserId: sec_user_id,
        email,
        period: { start, end },
        payload,
        aggregationError: null,
      };
      if (start.getTime() !== baseStart.getTime()) {
        await this.rebuild(entry);
      }
      entries.push(entry);
    }
    return entries;
  }

  /**
   * A PI whose own start differs from the batch's is aggregated on its own.
   * A PI with a blank email is not rebuilt: it fails in the delivery step
   * without a snapshot (design §5.4 step 3).
   */
  private async rebuild(entry: PiEntry): Promise<void> {
    if (entry.email.trim() === '') {
      entry.payload = null;
      return;
    }
    try {
      entry.payload = await this.digest.aggregateForPi(
        entry.carnet,
        entry.period,
      );
    } catch (error) {
      entry.payload = null;
      entry.aggregationError = errorMessage(error);
    }
  }

  /** Step 4: one batch render. A missing template throws into the run catch. */
  private async renderAll(
    entries: PiEntry[],
  ): Promise<Map<string, PiDigestRenderManyResult>> {
    const payloads = entries.flatMap((entry) =>
      entry.payload === null ? [] : [entry.payload],
    );
    const results = await this.renderer.renderMany(payloads);
    return new Map(results.map((result) => [result.carnet, result]));
  }

  /** Steps 5 and 6 for one PI. Always yields the row; never throws. */
  private async deliver(
    run: PiDigestRunRecord,
    cfg: PiDigestConfig,
    entry: PiEntry,
    rendered: PiDigestRenderManyResult | undefined,
    delegateEmails: string[],
  ): Promise<PiDigestDeliveryLogInsert> {
    const env = run.environment;
    let recipients: PiDigestRecipients = {
      intended: { to: [], cc: [] },
      actual: { to: [], cc: [] },
    };
    const row = (
      status: PiDigestLogStatusEnum,
      reason: FailureReason | null,
      message: string | null,
      subject: string | null,
      sent: boolean,
    ): PiDigestDeliveryLogInsert => {
      if (reason !== null) {
        this.logger._error(`carnet=${entry.carnet} reason=${reason}`);
      }
      return {
        pi_digest_run_id: run.pi_digest_run_id,
        environment: env,
        carnet: entry.carnet,
        sec_user_id: entry.secUserId,
        period_start: entry.period.start,
        period_end: entry.period.end,
        sent_at: new Date(),
        subject,
        to_emails: sent ? recipients.actual.to : [],
        cc_emails: sent ? recipients.actual.cc : [],
        intended_to_emails: recipients.intended.to,
        intended_cc_emails: recipients.intended.cc,
        status,
        error_message: message,
        content_snapshot: entry.payload as unknown as Record<
          string,
          unknown
        > | null,
      };
    };
    const failed = (
      reason: FailureReason,
      message: string,
      subject: string | null = null,
      sent = false,
    ) => row(PiDigestLogStatusEnum.FAILED, reason, message, subject, sent);

    try {
      recipients = buildRecipients(
        entry.email,
        delegateEmails,
        env,
        cfg.testAddresses,
      );

      if (entry.aggregationError !== null) {
        return failed('aggregation_failed', entry.aggregationError);
      }
      if (entry.payload !== null && rendered?.ok !== true) {
        return failed(
          'render_failed',
          rendered?.ok === false
            ? rendered.error.message
            : 'No render result for the payload',
        );
      }
      const subject = rendered?.ok === true ? rendered.email.subject : null;
      if (entry.email.trim() === '') {
        return failed('no_pi_email', NO_PI_EMAIL, subject);
      }
      if (
        env !== PiDigestEnvironmentEnum.PROD &&
        cfg.testAddresses.length === 0
      ) {
        return failed('no_test_address', NO_TEST_ADDRESS, subject);
      }
      if (rendered?.ok !== true) {
        return failed('unexpected', 'No rendered email for the PI');
      }

      const email: EmailBody = {
        subject: rendered.email.subject,
        to: recipients.actual.to,
        cc: recipients.actual.cc,
        message: { text: rendered.email.html },
      };
      try {
        await this.messages.sendEmailConfirmed(email);
      } catch (error) {
        return failed('send_failed', errorMessage(error), subject, true);
      }
      return row(PiDigestLogStatusEnum.SENT, null, null, subject, true);
    } catch (error) {
      return failed('unexpected', errorMessage(error));
    }
  }

  /** A failed insert is logged and the run continues (DD-7, C-4). */
  private async record(row: PiDigestDeliveryLogInsert): Promise<void> {
    try {
      await this.deliveryLog.insert(row);
    } catch {
      this.logger._error(
        `carnet=${row.carnet} outcome=${row.status} reason=log_insert_failed`,
      );
    }
  }

  /** Step 7: close as COMPLETED, then the summary line. */
  private async completeRun(
    run: PiDigestRunRecord,
    cfg: PiDigestConfig,
    counts: PiDigestRunCounts,
    startedMs: number,
  ): Promise<void> {
    await this.closeRun(run, PiDigestRunStatusEnum.COMPLETED, counts, null);
    this.logger._log(
      `pi-digest run env=${run.environment} slot=${run.slot_at.toISOString()} ` +
        `pis=${counts.pi_count} sent=${counts.sent_count} ` +
        `failed=${counts.failed_count} ms=${Date.now() - startedMs} ` +
        `tz=${cfg.timezone}`,
    );
  }

  /** The run-level catch: FAILED on the row and in the application log. */
  private async failRun(
    run: PiDigestRunRecord,
    cfg: PiDigestConfig,
    error: unknown,
    startedMs: number,
  ): Promise<void> {
    const message = errorMessage(error);
    this.logger._error(
      `pi-digest run failed env=${run.environment} ` +
        `slot=${run.slot_at.toISOString()} pis=0 sent=0 failed=0 ` +
        `ms=${Date.now() - startedMs} tz=${cfg.timezone} error=${message}`,
    );
    await this.closeRun(run, PiDigestRunStatusEnum.FAILED, null, message);
  }

  /**
   * Every close is conditional on `RUNNING` (F-4). A close that throws is only
   * logged; one that affects no row means the run was swept as interrupted, and
   * it keeps that status (R-B-1).
   */
  private async closeRun(
    run: PiDigestRunRecord,
    status: PiDigestRunStatusEnum,
    counts: PiDigestRunCounts | null,
    error: string | null,
  ): Promise<void> {
    try {
      const affected = await this.runs.close(
        run.pi_digest_run_id,
        status,
        counts,
        error,
      );
      if (affected === 0) {
        this.logger._warn(
          `pi-digest run ${run.pi_digest_run_id} was no longer RUNNING ` +
            `when closing as ${status}; its status is kept`,
        );
      }
    } catch (closeError) {
      this.logger._error(
        `pi-digest run ${run.pi_digest_run_id} could not be closed as ` +
          `${status}: ${errorMessage(closeError)}`,
      );
    }
  }
}
