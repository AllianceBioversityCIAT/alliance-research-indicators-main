// @akili-spec changes/pi-activity-digest/pi-digest-schedule
import { DataSource, DataSourceOptions } from 'typeorm';
import { dataSource } from '../src/db/config/mysql/orm.test.config';
import {
  PiDigestEnvironmentEnum,
  PiDigestLogStatusEnum,
  PiDigestRunStatusEnum,
} from '../src/domain/entities/pi-digest/delivery/enum/pi-digest-delivery.enum';
import {
  PiDigestDeliveryLogInsert,
  PiDigestDeliveryLogRepository,
} from '../src/domain/entities/pi-digest/delivery/repositories/pi-digest-delivery-log.repository';
import { PiDigestRecipientsRepository } from '../src/domain/entities/pi-digest/delivery/repositories/pi-digest-recipients.repository';
import { PiDigestRunRepository } from '../src/domain/entities/pi-digest/delivery/repositories/pi-digest-run.repository';

// @akili-spec changes/pi-activity-digest/pi-digest-schedule (T-03)
//
// The run claim, the cycle guard, the period state and the CC lookup, proven
// against the disposable scratch MySQL (`ARI_TEST_MYSQL_*` via orm.test.config).
// Same fail-loud contract as test/result-prms-sync-claim-concurrency.integration-spec.ts:
// a real DataSource, no mock or in-memory fallback, and a missing scratch
// schema FAILS this file.
//
// KZ-017 — what this gate cannot reach: `npm test` never runs this file (the
// unit config has rootDir "src" and testRegex ".spec.ts$"). It is a separate
// gate: `npm run test:integration -- pi-digest-delivery`. Collation: the three
// legacy tables the recipients query joins (`pi_delegates`, `agresso_contracts`,
// `sec_users`) are all utf8mb4_0900_ai_ci on both the scratch schema and Dev
// (probed 2026-12-04, read-only, information_schema.TABLES), so a 1267 from
// that join cannot occur today. This file cannot guard against future
// collation drift: a mocked or integration case sees only the collation of
// the host it runs on.
//
// Isolation: the scratch schema may hold other suites' rows and
// `existsStartedSince`, `lastSentRunStart` and the sweep are environment-wide.
// `environment` is a free varchar(8), so every case that needs an unshared
// state uses its own tag (see `env()`); only the case that proves PROD and
// TEST are two different keys uses the real values, on a 2090 date. Every
// row a case creates is deleted in afterEach, by id.

// DD-4: a non-UTC process zone. A `Date` written through the driver would be
// shifted by this offset; the repositories write UTC strings instead.
process.env.TZ = 'America/Bogota';

const env = (tag: string): PiDigestEnvironmentEnum =>
  tag as PiDigestEnvironmentEnum;

/** A UTC instant in 2090, far from any real or fixture data. */
const at = (
  day: number,
  hour = 0,
  minute = 0,
  second = 0,
  ms = 0,
  month = 0,
): Date => new Date(Date.UTC(2090, month, day, hour, minute, second, ms));

const WEEKLY = { frequency: 'weekly' as const, timezone: 'Europe/Paris' };

describe('T-03 pi digest delivery repositories (scratch MySQL)', () => {
  const runs = new PiDigestRunRepository(dataSource);
  const log = new PiDigestDeliveryLogRepository(dataSource);
  const recipients = new PiDigestRecipientsRepository(dataSource);
  const createdRunIds: number[] = [];

  async function claim(
    environment: PiDigestEnvironmentEnum,
    slot: Date,
    now: Date = slot,
  ) {
    const run = await runs.claim(slot, environment, WEEKLY, now);
    if (run) createdRunIds.push(run.pi_digest_run_id);
    return run;
  }

  function logRow(
    runId: number,
    environment: PiDigestEnvironmentEnum,
    carnet: string,
    status: PiDigestLogStatusEnum,
    periodEnd: Date,
    overrides: Partial<PiDigestDeliveryLogInsert> = {},
  ): PiDigestDeliveryLogInsert {
    return {
      pi_digest_run_id: runId,
      environment,
      carnet,
      sec_user_id: null,
      period_start: new Date(periodEnd.getTime() - 7 * 24 * 3600 * 1000),
      period_end: periodEnd,
      sent_at: periodEnd,
      subject: 'subject',
      to_emails: ['pi@example.test'],
      cc_emails: [],
      intended_to_emails: ['pi@example.test'],
      intended_cc_emails: [],
      status,
      error_message: null,
      content_snapshot: null,
      ...overrides,
    };
  }

  async function rawRun(runId: number) {
    const rows = (await dataSource.query(
      `SELECT status, error_message, pi_count, sent_count, failed_count,
        DATE_FORMAT(slot_at, '%Y-%m-%d %H:%i:%s.%f') AS slot_at,
        DATE_FORMAT(started_at, '%Y-%m-%d %H:%i:%s.%f') AS started_at,
        DATE_FORMAT(finished_at, '%Y-%m-%d %H:%i:%s.%f') AS finished_at
      FROM pi_digest_runs WHERE pi_digest_run_id = ?`,
      [runId],
    )) as Record<string, string | number | null>[];
    expect(rows).toHaveLength(1);
    return rows[0];
  }

  beforeAll(async () => {
    if (!dataSource.isInitialized) {
      await dataSource.initialize();
    }
  }, 60000);

  afterEach(async () => {
    if (createdRunIds.length > 0) {
      await dataSource.query(
        'DELETE FROM pi_digest_delivery_log WHERE pi_digest_run_id IN (?)',
        [createdRunIds],
      );
      await dataSource.query(
        'DELETE FROM pi_digest_runs WHERE pi_digest_run_id IN (?)',
        [createdRunIds],
      );
      createdRunIds.length = 0;
    }
  });

  afterAll(async () => {
    if (dataSource.isInitialized) {
      await dataSource.destroy();
    }
  });

  describe('harness', () => {
    it('runs against the scratch container, never ARI_MYSQL_*', async () => {
      const options = dataSource.options as { host: string; port: number };
      // The resolved host and port, not the variable name (infrastructure.md).
      expect(['127.0.0.1', 'localhost', '::1']).toContain(options.host);
      expect(options.host).not.toBe(process.env.ARI_MYSQL_HOST);
      expect(process.env.ARI_TEST_MYSQL_NAME).toBe('ari_scratch_test');
      const rows = (await dataSource.query('SELECT DATABASE() AS db')) as {
        db: string;
      }[];
      expect(rows[0].db).toBe('ari_scratch_test');
      console.info(`resolved scratch target ${options.host}:${options.port}`);
    });

    it('forces a non-UTC process time zone and the effect is real', () => {
      expect(process.env.TZ).toBe('America/Bogota');
      expect(new Date(2090, 0, 1, 12).getTimezoneOffset()).toBe(300);
      expect(new Date(2090, 0, 1, 12).getUTCHours()).toBe(17);
    });

    it('has both tables', async () => {
      const rows = (await dataSource.query(
        `SELECT table_name AS name FROM information_schema.tables
        WHERE table_schema = DATABASE()
          AND table_name IN ('pi_digest_runs', 'pi_digest_delivery_log')`,
      )) as { name: string }[];
      expect(rows).toHaveLength(2);
    });
  });

  describe('claims (R-PDS-003)', () => {
    it('two concurrent claims on one slot give exactly one run and one null', async () => {
      const slot = at(5, 7);
      const tag = env('T3CLAIM1');
      // Both started before either settles: no await between them.
      const results = await Promise.all([
        runs.claim(slot, tag, WEEKLY, slot),
        runs.claim(slot, tag, WEEKLY, slot),
      ]);
      results.forEach((run) => run && createdRunIds.push(run.pi_digest_run_id));

      expect(results.filter((run) => run !== null)).toHaveLength(1);
      expect(results.filter((run) => run === null)).toHaveLength(1);
      const rows = (await dataSource.query(
        'SELECT COUNT(*) AS n FROM pi_digest_runs WHERE environment = ?',
        [tag],
      )) as { n: number }[];
      expect(Number(rows[0].n)).toBe(1);
    });

    it('eight concurrent claims on one slot give exactly one run', async () => {
      const slot = at(6, 7);
      const tag = env('T3CLAIM2');
      const results = await Promise.all(
        Array.from({ length: 8 }, () => runs.claim(slot, tag, WEEKLY, slot)),
      );
      results.forEach((run) => run && createdRunIds.push(run.pi_digest_run_id));

      expect(results.filter((run) => run !== null)).toHaveLength(1);
      expect(results.filter((run) => run === null)).toHaveLength(7);
      const rows = (await dataSource.query(
        'SELECT COUNT(*) AS n FROM pi_digest_runs WHERE environment = ?',
        [tag],
      )) as { n: number }[];
      expect(Number(rows[0].n)).toBe(1);
    });

    it('the same slot for PROD and TEST gives two rows', async () => {
      const slot = at(7, 7);
      const prod = await claim(PiDigestEnvironmentEnum.PROD, slot);
      const test = await claim(PiDigestEnvironmentEnum.TEST, slot);

      expect(prod).not.toBeNull();
      expect(test).not.toBeNull();
      expect(prod!.pi_digest_run_id).not.toBe(test!.pi_digest_run_id);
      // A second claim of either one is still a duplicate.
      expect(
        await runs.claim(slot, PiDigestEnvironmentEnum.PROD, WEEKLY, slot),
      ).toBeNull();
    });

    it('records the claimed run as RUNNING with the config it was claimed with', async () => {
      const slot = at(8, 7);
      const now = at(8, 7, 0, 1, 250);
      const run = await claim(env('T3CLAIM3'), slot, now);

      expect(run).toMatchObject({
        environment: 'T3CLAIM3',
        frequency: 'weekly',
        timezone: 'Europe/Paris',
        status: PiDigestRunStatusEnum.RUNNING,
        finished_at: null,
      });
      expect(run!.slot_at.getTime()).toBe(slot.getTime());
      expect(run!.started_at.getTime()).toBe(now.getTime());
      const raw = await rawRun(run!.pi_digest_run_id);
      expect(raw).toMatchObject({
        status: 'RUNNING',
        slot_at: '2090-01-08 07:00:00.000000',
        started_at: '2090-01-08 07:00:01.250000',
        finished_at: null,
        error_message: null,
      });
    });

    it('rethrows an error that is not a duplicate key (a closed connection)', async () => {
      const closed = new DataSource({
        ...(dataSource.options as DataSourceOptions),
      } as DataSourceOptions);
      await closed.initialize();
      await closed.destroy();
      const repository = new PiDigestRunRepository(closed);

      await expect(
        repository.claim(at(9, 7), env('T3CLAIM4'), WEEKLY, at(9, 7)),
      ).rejects.toBeDefined();
    });

    it('rethrows a server error that is not a duplicate key (a value too long)', async () => {
      await expect(
        runs.claim(at(10, 7), env('T3-TOO-LONG-ENV'), WEEKLY, at(10, 7)),
      ).rejects.toMatchObject({ code: 'ER_DATA_TOO_LONG' });
    });
  });

  describe('cycle guard (R-PDS-002, DD-13)', () => {
    it.each([
      ['RUNNING', 'T3GUARDR'],
      ['COMPLETED', 'T3GUARDC'],
      ['FAILED', 'T3GUARDF'],
      ['INTERRUPTED', 'T3GUARDI'],
    ])('is true for a %s run', async (status, tag) => {
      const started = at(12, 7);
      const run = await claim(env(tag), started);
      const counts = { pi_count: 1, sent_count: 1, failed_count: 0 };
      if (status === 'COMPLETED') {
        await runs.close(
          run!.pi_digest_run_id,
          PiDigestRunStatusEnum.COMPLETED,
          counts,
          null,
          at(12, 8),
        );
      } else if (status === 'FAILED') {
        await runs.close(
          run!.pi_digest_run_id,
          PiDigestRunStatusEnum.FAILED,
          null,
          'boom',
          at(12, 8),
        );
      } else if (status === 'INTERRUPTED') {
        await runs.sweepInterrupted(env(tag), at(13), at(13));
      }
      expect((await rawRun(run!.pi_digest_run_id)).status).toBe(status);

      expect(await runs.existsStartedSince(at(6, 7), env(tag))).toBe(true);
    });

    it('is true for a run that started after the slot', async () => {
      // Send time moved earlier on a day that already ran: the run started at
      // 10:00, the new slot is 08:00, and the window opens 6 days before it.
      const tag = env('T3GUARDA');
      await claim(tag, at(19, 10));
      const slot = at(19, 8);
      const windowStart = new Date(slot.getTime() - 6 * 24 * 3600 * 1000);

      expect(await runs.existsStartedSince(windowStart, tag)).toBe(true);
    });

    it('treats the window start as inclusive and ignores an earlier run', async () => {
      const tag = env('T3GUARDB');
      await claim(tag, at(20, 7, 0, 0, 0));

      expect(await runs.existsStartedSince(at(20, 7, 0, 0, 0), tag)).toBe(true);
      expect(await runs.existsStartedSince(at(20, 7, 0, 0, 1), tag)).toBe(
        false,
      );
    });

    it('is false for the other environment', async () => {
      await claim(env('T3GUARDP'), at(22, 7));

      expect(await runs.existsStartedSince(at(1), env('T3GUARDQ'))).toBe(false);
      expect(await runs.existsStartedSince(at(1), env('T3GUARDP'))).toBe(true);
    });
  });

  describe('last Sent (R-PDS-005, DD-2)', () => {
    it('lastSentEndByCarnet ignores FAILED rows and other environments and picks the max', async () => {
      const mine = env('T3LAST1');
      const other = env('T3LAST2');
      const runMine = (await claim(mine, at(2, 7)))!;
      const runOther = (await claim(other, at(2, 7)))!;
      const T1 = at(3, 8);
      const T3 = at(17, 8);
      const T4 = at(24, 8);
      const T5 = at(31, 8);
      const S = PiDigestLogStatusEnum.SENT;
      const F = PiDigestLogStatusEnum.FAILED;
      for (const row of [
        logRow(runMine.pi_digest_run_id, mine, 'T3-PI-A', S, T1),
        logRow(runMine.pi_digest_run_id, mine, 'T3-PI-A', S, T3),
        logRow(runMine.pi_digest_run_id, mine, 'T3-PI-A', F, T4),
        logRow(runMine.pi_digest_run_id, mine, 'T3-PI-B', F, T4),
        logRow(runOther.pi_digest_run_id, other, 'T3-PI-A', S, T5),
        logRow(runOther.pi_digest_run_id, other, 'T3-PI-C', S, T5),
      ]) {
        await log.insert(row);
      }

      const lastMine = await log.lastSentEndByCarnet(mine);
      expect(lastMine.get('T3-PI-A')?.toISOString()).toBe(T3.toISOString());
      expect(lastMine.has('T3-PI-B')).toBe(false);
      expect(lastMine.has('T3-PI-C')).toBe(false);
      expect(lastMine.size).toBe(1);

      const lastOther = await log.lastSentEndByCarnet(other);
      expect(lastOther.get('T3-PI-A')?.toISOString()).toBe(T5.toISOString());
      expect(lastOther.get('T3-PI-C')?.toISOString()).toBe(T5.toISOString());
      expect(lastOther.size).toBe(2);
    });

    it('lastSentRunStart is the start of the latest run that wrote a SENT row', async () => {
      const mine = env('T3LAST3');
      const other = env('T3LAST4');
      const first = (await claim(mine, at(2, 7)))!;
      const second = (await claim(mine, at(9, 7)))!;
      await claim(mine, at(16, 7));
      const foreign = (await claim(other, at(23, 7)))!;
      await log.insert(
        logRow(
          first.pi_digest_run_id,
          mine,
          'T3-PI-A',
          PiDigestLogStatusEnum.SENT,
          at(2, 7),
        ),
      );
      await log.insert(
        logRow(
          second.pi_digest_run_id,
          mine,
          'T3-PI-A',
          PiDigestLogStatusEnum.FAILED,
          at(9, 7),
        ),
      );
      await log.insert(
        logRow(
          foreign.pi_digest_run_id,
          other,
          'T3-PI-A',
          PiDigestLogStatusEnum.SENT,
          at(23, 7),
        ),
      );

      const start = await runs.lastSentRunStart(mine);
      expect(start?.toISOString()).toBe(at(2, 7).toISOString());
      expect((await runs.lastSentRunStart(other))?.toISOString()).toBe(
        at(23, 7).toISOString(),
      );
    });
  });

  describe('UTC round trip (DD-4)', () => {
    it('the UTC value written is the value stored and read, to the millisecond', async () => {
      const tag = env('T3UTC');
      const slot = at(4, 7, 0, 0, 123);
      const now = at(4, 7, 15, 30, 456);
      const run = (await claim(tag, slot, now))!;
      const periodEnd = at(4, 7, 15, 30, 789);
      await log.insert(
        logRow(
          run.pi_digest_run_id,
          tag,
          'T3-PI-A',
          PiDigestLogStatusEnum.SENT,
          periodEnd,
        ),
      );

      // Stored literally, in UTC, whatever the process zone.
      const raw = await rawRun(run.pi_digest_run_id);
      expect(raw.slot_at).toBe('2090-01-04 07:00:00.123000');
      expect(raw.started_at).toBe('2090-01-04 07:15:30.456000');
      const logged = (await dataSource.query(
        `SELECT DATE_FORMAT(period_start, '%Y-%m-%d %H:%i:%s.%f') AS period_start,
          DATE_FORMAT(period_end, '%Y-%m-%d %H:%i:%s.%f') AS period_end,
          DATE_FORMAT(sent_at, '%Y-%m-%d %H:%i:%s.%f') AS sent_at
        FROM pi_digest_delivery_log WHERE pi_digest_run_id = ?`,
        [run.pi_digest_run_id],
      )) as Record<string, string>[];
      expect(logged[0]).toEqual({
        period_start: '2089-12-28 07:15:30.789000',
        period_end: '2090-01-04 07:15:30.789000',
        sent_at: '2090-01-04 07:15:30.789000',
      });

      // Read back through the repositories as the same instant.
      expect((await runs.lastSentRunStart(tag))?.getTime()).toBe(now.getTime());
      expect(
        (await log.lastSentEndByCarnet(tag)).get('T3-PI-A')?.getTime(),
      ).toBe(periodEnd.getTime());
      expect(await runs.existsStartedSince(now, tag)).toBe(true);
      expect(
        await runs.existsStartedSince(new Date(now.getTime() + 1), tag),
      ).toBe(false);
    });

    it('close and sweep write finished_at as UTC too', async () => {
      const tag = env('T3UTC2');
      const closeRun = (await claim(tag, at(5, 7)))!;
      await runs.close(
        closeRun.pi_digest_run_id,
        PiDigestRunStatusEnum.COMPLETED,
        { pi_count: 3, sent_count: 2, failed_count: 1 },
        null,
        at(5, 7, 40, 1, 234),
      );
      expect((await rawRun(closeRun.pi_digest_run_id)).finished_at).toBe(
        '2090-01-05 07:40:01.234000',
      );

      const sweepRun = (await claim(tag, at(6, 7)))!;
      await runs.sweepInterrupted(tag, at(7), at(6, 12, 0, 0, 999));
      expect((await rawRun(sweepRun.pi_digest_run_id)).finished_at).toBe(
        '2090-01-06 12:00:00.999000',
      );
    });
  });

  describe('close and sweep (R-PDS-011, F-4)', () => {
    it('close records the outcome and counts of a RUNNING run', async () => {
      const run = (await claim(env('T3CLOSE1'), at(5, 7)))!;

      const affected = await runs.close(
        run.pi_digest_run_id,
        PiDigestRunStatusEnum.FAILED,
        { pi_count: 3, sent_count: 1, failed_count: 2 },
        'the broker is down',
        at(5, 7, 30),
      );

      expect(affected).toBe(1);
      expect(await rawRun(run.pi_digest_run_id)).toMatchObject({
        status: 'FAILED',
        error_message: 'the broker is down',
        pi_count: 3,
        sent_count: 1,
        failed_count: 2,
      });
    });

    it('sweep then close returns 0 and the status stays INTERRUPTED', async () => {
      const tag = env('T3CLOSE2');
      const now = at(5, 12);
      const run = (await claim(tag, at(5, 7)))!; // started 5 h before `now`

      const swept = await runs.sweepInterrupted(
        tag,
        new Date(now.getTime() - 4 * 3600 * 1000),
        now,
      );
      expect(swept).toBe(1);

      const affected = await runs.close(
        run.pi_digest_run_id,
        PiDigestRunStatusEnum.COMPLETED,
        { pi_count: 9, sent_count: 9, failed_count: 0 },
        null,
        at(5, 13),
      );

      expect(affected).toBe(0);
      expect(await rawRun(run.pi_digest_run_id)).toMatchObject({
        status: 'INTERRUPTED',
        pi_count: null,
        sent_count: null,
        finished_at: '2090-01-05 12:00:00.000000',
      });
    });

    it('sweep leaves a 1-hour-old RUNNING row alone', async () => {
      const tag = env('T3CLOSE3');
      const now = at(5, 12);
      const young = (await claim(tag, new Date(now.getTime() - 3600 * 1000)))!;

      const swept = await runs.sweepInterrupted(
        tag,
        new Date(now.getTime() - 4 * 3600 * 1000),
        now,
      );

      expect(swept).toBe(0);
      expect(await rawRun(young.pi_digest_run_id)).toMatchObject({
        status: 'RUNNING',
        finished_at: null,
      });
    });

    it('sweep only touches the environment it is given', async () => {
      const mine = env('T3CLOSE4');
      const other = env('T3CLOSE5');
      const now = at(5, 12);
      const old = (await claim(other, at(4, 7)))!;

      const swept = await runs.sweepInterrupted(
        mine,
        new Date(now.getTime() - 4 * 3600 * 1000),
        now,
      );

      expect(swept).toBe(0);
      expect((await rawRun(old.pi_digest_run_id)).status).toBe('RUNNING');
    });
  });

  describe('delivery log (R-PDS-010)', () => {
    it('writes [] for all four email lists of a FAILED row and reads them back', async () => {
      const tag = env('T3LOG1');
      const run = (await claim(tag, at(5, 7)))!;

      const id = await log.insert(
        logRow(
          run.pi_digest_run_id,
          tag,
          'T3-PI-A',
          PiDigestLogStatusEnum.FAILED,
          at(5, 7),
          {
            subject: null,
            to_emails: [],
            cc_emails: [],
            intended_to_emails: [],
            intended_cc_emails: [],
            error_message: 'PI has no email address',
            content_snapshot: null,
          },
        ),
      );

      const rows = (await dataSource.query(
        `SELECT status, subject, to_emails, cc_emails, intended_to_emails,
          intended_cc_emails, error_message, content_snapshot
        FROM pi_digest_delivery_log WHERE pi_digest_delivery_log_id = ?`,
        [id],
      )) as Record<string, unknown>[];
      expect(rows[0]).toEqual({
        status: 'FAILED',
        subject: null,
        to_emails: [],
        cc_emails: [],
        intended_to_emails: [],
        intended_cc_emails: [],
        error_message: 'PI has no email address',
        content_snapshot: null,
      });
    });

    it('stores the addresses, the snapshot and the sec_user_id of a SENT row', async () => {
      const tag = env('T3LOG2');
      const run = (await claim(tag, at(5, 7)))!;
      const snapshot = { pi: { carnet: 'T3-PI-A' }, projects: [1, 2] };

      const id = await log.insert(
        logRow(
          run.pi_digest_run_id,
          tag,
          'T3-PI-A',
          PiDigestLogStatusEnum.SENT,
          at(5, 7),
          {
            sec_user_id: 42,
            to_emails: ['test@example.test'],
            cc_emails: [],
            intended_to_emails: ['pi@example.test'],
            intended_cc_emails: ['d1@example.test', 'd2@example.test'],
            content_snapshot: snapshot,
          },
        ),
      );

      const rows = (await dataSource.query(
        `SELECT sec_user_id, to_emails, intended_cc_emails, content_snapshot
        FROM pi_digest_delivery_log WHERE pi_digest_delivery_log_id = ?`,
        [id],
      )) as Record<string, unknown>[];
      expect(Number(rows[0].sec_user_id)).toBe(42);
      expect(rows[0].to_emails).toEqual(['test@example.test']);
      expect(rows[0].intended_cc_emails).toEqual([
        'd1@example.test',
        'd2@example.test',
      ]);
      expect(rows[0].content_snapshot).toEqual(snapshot);
    });

    it('is append-only: a second run leaves the first run rows identical', async () => {
      const tag = env('T3LOG3');
      const first = (await claim(tag, at(5, 7)))!;
      for (const carnet of ['T3-PI-A', 'T3-PI-B']) {
        await log.insert(
          logRow(
            first.pi_digest_run_id,
            tag,
            carnet,
            PiDigestLogStatusEnum.SENT,
            at(5, 7),
            { content_snapshot: { carnet } },
          ),
        );
      }
      await runs.close(
        first.pi_digest_run_id,
        PiDigestRunStatusEnum.COMPLETED,
        { pi_count: 2, sent_count: 2, failed_count: 0 },
        null,
        at(5, 8),
      );
      const snapshotRows = () =>
        dataSource.query(
          'SELECT * FROM pi_digest_delivery_log WHERE pi_digest_run_id = ? ORDER BY pi_digest_delivery_log_id',
          [first.pi_digest_run_id],
        ) as Promise<Record<string, unknown>[]>;
      const before = await snapshotRows();
      const runBefore = await rawRun(first.pi_digest_run_id);
      expect(before).toHaveLength(2);

      // The whole second run: claim, read the period state, append, close.
      const second = (await claim(tag, at(12, 7)))!;
      await log.lastSentEndByCarnet(tag);
      await runs.lastSentRunStart(tag);
      for (const carnet of ['T3-PI-A', 'T3-PI-B']) {
        await log.insert(
          logRow(
            second.pi_digest_run_id,
            tag,
            carnet,
            PiDigestLogStatusEnum.SENT,
            at(12, 7),
          ),
        );
      }
      await runs.close(
        second.pi_digest_run_id,
        PiDigestRunStatusEnum.COMPLETED,
        { pi_count: 2, sent_count: 2, failed_count: 0 },
        null,
        at(12, 8),
      );
      await runs.sweepInterrupted(tag, at(30), at(30));

      expect(await snapshotRows()).toEqual(before);
      expect(await rawRun(first.pi_digest_run_id)).toEqual(runBefore);
    });

    it('exposes no update or delete method', () => {
      expect(
        Object.getOwnPropertyNames(PiDigestDeliveryLogRepository.prototype)
          .filter((name) => name !== 'constructor')
          .sort(),
      ).toEqual(['insert', 'lastSentEndByCarnet']);
    });
  });

  describe('delegates (R-PDS-006, DD-10)', () => {
    const PROJECTS = ['T3-C-A1', 'T3-C-A2', 'T3-C-B1', 'T3-C-C1', 'T3-C-D1'];
    const EMAILS = [
      't3-d1@example.test',
      't3-d2@example.test',
      't3-d3@example.test',
      't3-d4@example.test',
      't3-d5@example.test',
      't3-d6@example.test',
    ];
    const userIds: Record<string, number> = {};

    async function user(email: string, active = 1): Promise<number> {
      await dataSource.query(
        'INSERT INTO sec_users (email, is_active) VALUES (?, ?)',
        [email, active],
      );
      const rows = (await dataSource.query(
        'SELECT sec_user_id AS id FROM sec_users WHERE email = ?',
        [email],
      )) as { id: number }[];
      expect(rows).toHaveLength(1);
      userIds[email] = Number(rows[0].id);
      return userIds[email];
    }

    async function contract(
      agreementId: string,
      carnet: string,
      active = 1,
    ): Promise<void> {
      await dataSource.query(
        'INSERT INTO agresso_contracts (agreement_id, projectLeadId, is_active) VALUES (?, ?, ?)',
        [agreementId, carnet, active],
      );
    }

    async function delegate(
      projectId: string,
      userId: number,
      active = 1,
    ): Promise<void> {
      await dataSource.query(
        'INSERT INTO pi_delegates (project_id, delegate_user_id, is_active) VALUES (?, ?, ?)',
        [projectId, userId, active],
      );
    }

    async function cleanup(): Promise<void> {
      await dataSource.query(
        'DELETE FROM pi_delegates WHERE project_id IN (?)',
        [PROJECTS],
      );
      await dataSource.query(
        'DELETE FROM agresso_contracts WHERE agreement_id IN (?)',
        [PROJECTS],
      );
      await dataSource.query('DELETE FROM sec_users WHERE email IN (?)', [
        EMAILS,
      ]);
    }

    beforeEach(cleanup);
    afterEach(cleanup);

    it('returns the active delegates of a PI once even when on two projects', async () => {
      const d1 = await user(EMAILS[0]);
      const d2 = await user(EMAILS[1]);
      await contract('T3-C-A1', 'T3PI-A');
      await contract('T3-C-A2', 'T3PI-A');
      await delegate('T3-C-A1', d1);
      await delegate('T3-C-A2', d1);
      await delegate('T3-C-A2', d2);

      const result = await recipients.activeDelegateEmailsByCarnet(['T3PI-A']);

      expect(result.get('T3PI-A')).toEqual([EMAILS[0], EMAILS[1]]);
      expect(result.size).toBe(1);
    });

    it('excludes a revoked delegate', async () => {
      const kept = await user(EMAILS[0]);
      const revoked = await user(EMAILS[1]);
      await contract('T3-C-A1', 'T3PI-A');
      await delegate('T3-C-A1', kept);
      await delegate('T3-C-A1', revoked, 0);

      const result = await recipients.activeDelegateEmailsByCarnet(['T3PI-A']);

      expect(result.get('T3PI-A')).toEqual([EMAILS[0]]);
    });

    it('excludes a delegate whose STAR account is inactive', async () => {
      const active = await user(EMAILS[0]);
      const inactive = await user(EMAILS[1], 0);
      await contract('T3-C-A1', 'T3PI-A');
      await delegate('T3-C-A1', active);
      await delegate('T3-C-A1', inactive);

      const result = await recipients.activeDelegateEmailsByCarnet(['T3PI-A']);

      expect(result.get('T3PI-A')).toEqual([EMAILS[0]]);
    });

    it('excludes the delegates of an inactive contract', async () => {
      const d1 = await user(EMAILS[0]);
      const d2 = await user(EMAILS[1]);
      await contract('T3-C-A1', 'T3PI-A');
      await contract('T3-C-A2', 'T3PI-A', 0);
      await delegate('T3-C-A1', d1);
      await delegate('T3-C-A2', d2);

      const result = await recipients.activeDelegateEmailsByCarnet(['T3PI-A']);

      expect(result.get('T3PI-A')).toEqual([EMAILS[0]]);
    });

    it('keys the emails by PI, leaves out a PI with none and a PI not asked for', async () => {
      const d1 = await user(EMAILS[0]);
      const d2 = await user(EMAILS[1]);
      const d3 = await user(EMAILS[2]);
      await contract('T3-C-A1', 'T3PI-A');
      await contract('T3-C-B1', 'T3PI-B');
      await contract('T3-C-C1', 'T3PI-C');
      await contract('T3-C-D1', 'T3PI-D');
      await delegate('T3-C-A1', d1);
      await delegate('T3-C-B1', d2);
      await delegate('T3-C-C1', d3); // T3PI-C is not in the request
      // T3PI-D has a contract and no delegate.

      const result = await recipients.activeDelegateEmailsByCarnet([
        'T3PI-A',
        'T3PI-B',
        'T3PI-D',
      ]);

      expect(Object.fromEntries(result)).toEqual({
        'T3PI-A': [EMAILS[0]],
        'T3PI-B': [EMAILS[1]],
      });
    });

    it('returns an empty map for an empty carnet list without querying', async () => {
      const spy = jest.spyOn(dataSource, 'query');
      try {
        const result = await recipients.activeDelegateEmailsByCarnet([]);
        expect(result.size).toBe(0);
        expect(spy).not.toHaveBeenCalled();
      } finally {
        spy.mockRestore();
      }
    });
  });
});
