// @akili-spec changes/pi-activity-digest/pi-digest-schedule
import { Logger } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { DataSource } from 'typeorm';
import { PI_ACTIVITY_DIGEST_TEMPLATE_HTML } from '../../../../db/migrations/1796050481943-insertPiActivityDigestTemplate';
import { AppConfig } from '../../../shared/utils/app-config.util';
import { EmailBody } from '../../../tools/broker/dto/mailer.dto';
import { MessageMicroservice } from '../../../tools/broker/message.microservice';
import { PiDigestPayloadDto } from '../dto/pi-digest-payload.dto';
import {
  PiDigestRenderException,
  PiDigestTemplateMissingException,
} from '../email/pi-digest-email.errors';
import {
  PiDigestEmailRenderer,
  PiDigestRenderManyResult,
} from '../email/pi-digest-email.renderer';
import { PiDigestService } from '../pi-digest.service';
import type { PiDigestConfig } from './config/pi-digest-config.parser';
import { PiDigestDeliveryService } from './pi-digest-delivery.service';
import {
  PiDigestEnvironmentEnum,
  PiDigestLogStatusEnum,
  PiDigestRunStatusEnum,
} from './enum/pi-digest-delivery.enum';
import {
  PiDigestDeliveryLogInsert,
  PiDigestDeliveryLogRepository,
} from './repositories/pi-digest-delivery-log.repository';
import { PiDigestRecipientsRepository } from './repositories/pi-digest-recipients.repository';
import {
  PiDigestRunRecord,
  PiDigestRunRepository,
} from './repositories/pi-digest-run.repository';

const DAY_MS = 24 * 60 * 60 * 1000;
const END = new Date('2026-12-07T07:00:03.000Z');
const BASE_START = new Date('2026-11-30T07:00:02.000Z');
const WEEK_START = new Date(END.getTime() - 7 * DAY_MS);
const FORTNIGHT_START = new Date(END.getTime() - 14 * DAY_MS);

const makeRun = (
  environment: PiDigestEnvironmentEnum = PiDigestEnvironmentEnum.PROD,
): PiDigestRunRecord => ({
  pi_digest_run_id: 7,
  slot_at: new Date('2026-12-07T07:00:00.000Z'),
  environment,
  frequency: 'weekly',
  timezone: 'Europe/Paris',
  started_at: END,
  finished_at: null,
  status: PiDigestRunStatusEnum.RUNNING,
  error_message: null,
  pi_count: null,
  sent_count: null,
  failed_count: null,
});

const makeConfig = (): PiDigestConfig => ({
  frequency: 'weekly',
  sendDay: 'MONDAY',
  sendTime: '08:00',
  timezone: 'Europe/Paris',
  timezoneFallback: false,
  testAddresses: ['qa@example.org'],
});

const PROD = PiDigestEnvironmentEnum.PROD;
const TEST = PiDigestEnvironmentEnum.TEST;

function makePayload(
  carnet: string,
  email: string,
  start: Date = BASE_START,
  noActivity = false,
): PiDigestPayloadDto {
  return {
    pi: {
      carnet,
      sec_user_id: Number(carnet.replace(/\D/g, '')) || null,
      name: `PI ${carnet}`,
      email,
    },
    period: { start: start.toISOString(), end: END.toISOString() },
    no_activity: noActivity,
    updates: {
      delegates_added: [],
      delegates_removed: [],
      new_projects: [],
      result_events: [],
    },
    statistics: {
      projects_covered: 8,
      projects_with_activity: 5,
      projects_without_results: [],
      new_results_in_period: 12,
      results_synced_to_prms_in_period: 4,
      delegate_changes_in_period: 2,
      delegates_per_project: [],
      results_submitted_reporting_year: 18,
      reporting_year: 2026,
    },
    pending: {
      results_pending_approval: [],
      bilateral_not_synced: [],
      projects_without_delegate: [],
    },
  };
}

/** Renders `Digest <carnet> <period start>` so a test can tell which payload was rendered. */
const fakeRenderMany = (
  payloads: readonly PiDigestPayloadDto[],
): Promise<PiDigestRenderManyResult[]> =>
  Promise.resolve(
    payloads.map(
      (payload): PiDigestRenderManyResult => ({
        carnet: payload.pi.carnet,
        ok: true,
        email: {
          subject: `Digest ${payload.pi.carnet} ${payload.period.start}`,
          html: `<html><body>Digest ${payload.pi.carnet}</body></html>`,
        },
      }),
    ),
  );

/** Steady state: every PI last sent at the batch start, except the overrides. */
const lastSent = (overrides: Record<string, Date> = {}): Map<string, Date> =>
  new Map<string, Date>(
    ['C1', 'C2', 'C3', 'C4', 'C5'].map((carnet) => [
      carnet,
      overrides[carnet] ?? BASE_START,
    ]),
  );

describe('PiDigestDeliveryService', () => {
  let service: PiDigestDeliveryService;
  let digest: {
    aggregateAll: jest.Mock;
    aggregateForPi: jest.Mock;
  };
  let renderer: { renderMany: jest.Mock };
  let runs: { lastSentRunStart: jest.Mock; close: jest.Mock };
  let deliveryLog: { lastSentEndByCarnet: jest.Mock; insert: jest.Mock };
  let recipientsRepo: { activeDelegateEmailsByCarnet: jest.Mock };
  let messages: { sendEmailConfirmed: jest.Mock; sendEmail: jest.Mock };
  let logged: string[];

  const sent = (): EmailBody[] =>
    messages.sendEmailConfirmed.mock.calls.map((call) => call[0] as EmailBody);
  const rows = (): PiDigestDeliveryLogInsert[] =>
    deliveryLog.insert.mock.calls.map(
      (call) => call[0] as PiDigestDeliveryLogInsert,
    );
  const rowOf = (carnet: string): PiDigestDeliveryLogInsert => {
    const row = rows().find((candidate) => candidate.carnet === carnet);
    if (!row) throw new Error(`no row for ${carnet}`);
    return row;
  };

  async function build(
    rendererOverride?: Partial<PiDigestEmailRenderer>,
  ): Promise<void> {
    digest = { aggregateAll: jest.fn(), aggregateForPi: jest.fn() };
    renderer = { renderMany: jest.fn(fakeRenderMany) };
    runs = {
      lastSentRunStart: jest.fn().mockResolvedValue(BASE_START),
      close: jest.fn().mockResolvedValue(1),
    };
    deliveryLog = {
      lastSentEndByCarnet: jest.fn().mockResolvedValue(lastSent()),
      insert: jest.fn().mockResolvedValue(1),
    };
    recipientsRepo = {
      activeDelegateEmailsByCarnet: jest.fn().mockResolvedValue(new Map()),
    };
    messages = {
      sendEmailConfirmed: jest.fn().mockResolvedValue(undefined),
      // The fire-and-forget method: it would swallow a rejected send.
      sendEmail: jest.fn().mockResolvedValue(undefined),
    };
    const moduleRef = await Test.createTestingModule({
      providers: [
        PiDigestDeliveryService,
        { provide: PiDigestService, useValue: digest },
        {
          provide: PiDigestEmailRenderer,
          useValue: rendererOverride ?? renderer,
        },
        { provide: PiDigestRunRepository, useValue: runs },
        { provide: PiDigestDeliveryLogRepository, useValue: deliveryLog },
        { provide: PiDigestRecipientsRepository, useValue: recipientsRepo },
        { provide: MessageMicroservice, useValue: messages },
      ],
    }).compile();
    service = moduleRef.get(PiDigestDeliveryService);
  }

  beforeEach(async () => {
    jest.useFakeTimers({
      now: END,
      doNotFake: [
        'nextTick',
        'setImmediate',
        'setTimeout',
        'setInterval',
        'clearTimeout',
        'clearInterval',
        'clearImmediate',
        'queueMicrotask',
      ],
    });
    logged = [];
    const capture = (message: unknown): void => {
      logged.push(String(message));
    };
    for (const level of [
      'log',
      'error',
      'warn',
      'debug',
      'verbose',
      'fatal',
    ] as const) {
      jest.spyOn(Logger.prototype, level).mockImplementation(capture);
    }
    await build();
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  const threePis = (): PiDigestPayloadDto[] => [
    makePayload('C1', 'pi1@example.org'),
    makePayload('C2', 'pi2@example.org'),
    makePayload('C3', 'pi3@example.org'),
  ];

  describe('failure isolation (R-PDS-009)', () => {
    it('3 PIs, the 2nd send rejects: 2 SENT, 1 FAILED, 3 rows, the 3rd was sent', async () => {
      digest.aggregateAll.mockResolvedValue(threePis());
      messages.sendEmailConfirmed
        .mockResolvedValueOnce(undefined)
        .mockRejectedValueOnce(new Error('broker timeout'))
        .mockResolvedValueOnce(undefined);

      await service.run(makeRun(), makeConfig());

      expect(messages.sendEmail).not.toHaveBeenCalled();
      expect(sent()).toStrictEqual([
        {
          subject: `Digest C1 ${BASE_START.toISOString()}`,
          to: ['pi1@example.org'],
          cc: [],
          message: {
            socketFile: Buffer.from('<html><body>Digest C1</body></html>'),
          },
        },
        {
          subject: `Digest C2 ${BASE_START.toISOString()}`,
          to: ['pi2@example.org'],
          cc: [],
          message: {
            socketFile: Buffer.from('<html><body>Digest C2</body></html>'),
          },
        },
        {
          subject: `Digest C3 ${BASE_START.toISOString()}`,
          to: ['pi3@example.org'],
          cc: [],
          message: {
            socketFile: Buffer.from('<html><body>Digest C3</body></html>'),
          },
        },
      ]);
      expect(rows().map((r) => [r.carnet, r.status, r.error_message])).toEqual([
        ['C1', PiDigestLogStatusEnum.SENT, null],
        ['C2', PiDigestLogStatusEnum.FAILED, 'broker timeout'],
        ['C3', PiDigestLogStatusEnum.SENT, null],
      ]);
      expect(runs.close).toHaveBeenCalledWith(
        7,
        PiDigestRunStatusEnum.COMPLETED,
        { pi_count: 3, sent_count: 2, failed_count: 1 },
        null,
      );
    });

    it('render ok:false for one PI: FAILED with the render error, subject null, snapshot kept, no email for it', async () => {
      digest.aggregateAll.mockResolvedValue(threePis());
      renderer.renderMany.mockImplementation(
        (payloads: readonly PiDigestPayloadDto[]) =>
          Promise.resolve(
            payloads.map(
              (payload): PiDigestRenderManyResult =>
                payload.pi.carnet === 'C2'
                  ? {
                      carnet: 'C2',
                      ok: false,
                      error: new PiDigestRenderException('bad template var'),
                    }
                  : {
                      carnet: payload.pi.carnet,
                      ok: true,
                      email: { subject: `S ${payload.pi.carnet}`, html: 'h' },
                    },
            ),
          ),
      );

      await service.run(makeRun(), makeConfig());

      expect(sent().map((email) => email.to)).toEqual([
        ['pi1@example.org'],
        ['pi3@example.org'],
      ]);
      const failed = rowOf('C2');
      expect(failed.status).toBe(PiDigestLogStatusEnum.FAILED);
      expect(failed.error_message).toBe('bad template var');
      expect(failed.subject).toBeNull();
      expect(failed.content_snapshot).toEqual(
        makePayload('C2', 'pi2@example.org'),
      );
      expect(failed.to_emails).toEqual([]);
      expect(failed.cc_emails).toEqual([]);
      expect(failed.intended_to_emails).toEqual(['pi2@example.org']);
    });

    it.each([
      [
        'aggregateAll throws',
        () => digest.aggregateAll.mockRejectedValue(new Error('db down')),
        'db down',
      ],
      [
        'the template is missing',
        () => {
          digest.aggregateAll.mockResolvedValue(threePis());
          renderer.renderMany.mockRejectedValue(
            new PiDigestTemplateMissingException(),
          );
        },
        'Template missing: pi-activity-digest',
      ],
      [
        'the delegate lookup throws',
        () => {
          digest.aggregateAll.mockResolvedValue(threePis());
          recipientsRepo.activeDelegateEmailsByCarnet.mockRejectedValue(
            new Error('lookup exploded'),
          );
        },
        'lookup exploded',
      ],
    ])(
      'the run FAILED, zero sends, zero rows, error on the run row: %s',
      async (_name, arrange, message) => {
        arrange();

        await expect(
          service.run(makeRun(), makeConfig()),
        ).resolves.toBeUndefined();

        expect(messages.sendEmailConfirmed).not.toHaveBeenCalled();
        expect(deliveryLog.insert).not.toHaveBeenCalled();
        expect(runs.close).toHaveBeenCalledTimes(1);
        expect(runs.close).toHaveBeenCalledWith(
          7,
          PiDigestRunStatusEnum.FAILED,
          null,
          message,
        );
        expect(
          logged.some(
            (line) =>
              line.includes('pi-digest run failed') && line.includes(message),
          ),
        ).toBe(true);
      },
    );

    it('aggregateForPi throws for one PI: FAILED with a null snapshot, the others SENT', async () => {
      const own = new Date('2026-11-20T07:00:00.000Z');
      digest.aggregateAll.mockResolvedValue(threePis());
      deliveryLog.lastSentEndByCarnet.mockResolvedValue(lastSent({ C2: own }));
      digest.aggregateForPi.mockRejectedValue(new Error('Carnet is not a PI'));

      await service.run(makeRun(), makeConfig());

      expect(digest.aggregateForPi).toHaveBeenCalledTimes(1);
      expect(digest.aggregateForPi).toHaveBeenCalledWith('C2', {
        start: own,
        end: END,
      });
      const failed = rowOf('C2');
      expect(failed.status).toBe(PiDigestLogStatusEnum.FAILED);
      expect(failed.error_message).toBe('Carnet is not a PI');
      expect(failed.content_snapshot).toBeNull();
      expect(failed.period_start).toEqual(own);
      expect(failed.period_end).toEqual(END);
      expect(rowOf('C1').status).toBe(PiDigestLogStatusEnum.SENT);
      expect(rowOf('C3').status).toBe(PiDigestLogStatusEnum.SENT);
      expect(sent()).toHaveLength(2);
    });

    it('a log insert that throws is logged with the carnet and outcome, and the run continues', async () => {
      digest.aggregateAll.mockResolvedValue(threePis());
      deliveryLog.insert
        .mockResolvedValueOnce(1)
        .mockRejectedValueOnce(new Error('insert failed'))
        .mockResolvedValueOnce(3);

      await service.run(makeRun(), makeConfig());

      expect(sent()).toHaveLength(3);
      expect(deliveryLog.insert).toHaveBeenCalledTimes(3);
      expect(logged).toContain(
        '[PiDigestDeliveryService] carnet=C2 outcome=SENT reason=log_insert_failed',
      );
      expect(runs.close).toHaveBeenCalledWith(
        7,
        PiDigestRunStatusEnum.COMPLETED,
        { pi_count: 3, sent_count: 3, failed_count: 0 },
        null,
      );
    });
  });

  describe('recipients (R-PDS-006, R-PDS-008)', () => {
    it('blank PI email, with delegates, Prod: never sent, FAILED, not re-aggregated [forward pointer 1]', async () => {
      const own = new Date('2026-11-20T07:00:00.000Z');
      digest.aggregateAll.mockResolvedValue([
        makePayload('C1', 'pi1@example.org'),
        makePayload('C2', '  '),
      ]);
      deliveryLog.lastSentEndByCarnet.mockResolvedValue(lastSent({ C2: own }));
      recipientsRepo.activeDelegateEmailsByCarnet.mockResolvedValue(
        new Map([['C2', ['delegate@example.org']]]),
      );

      digest.aggregateForPi.mockResolvedValue(makePayload('C2', '  ', own));

      await service.run(makeRun(PROD), makeConfig());

      expect(digest.aggregateForPi).not.toHaveBeenCalled();
      expect(sent().map((email) => email.subject)).toEqual([
        `Digest C1 ${BASE_START.toISOString()}`,
      ]);
      const failed = rowOf('C2');
      expect(failed.status).toBe(PiDigestLogStatusEnum.FAILED);
      expect(failed.error_message).toBe('PI has no email address');
      expect(failed.content_snapshot).toBeNull();
      expect(failed.subject).toBeNull();
      expect(failed.to_emails).toEqual([]);
      expect(failed.cc_emails).toEqual([]);
      expect(failed.intended_to_emails).toEqual([]);
      expect(failed.intended_cc_emails).toEqual(['delegate@example.org']);
      expect(renderer.renderMany.mock.calls[0][0]).toHaveLength(1);
    });

    it('blank PI email whose own start equals the batch start: FAILED, snapshot is the payload built', async () => {
      const blank = makePayload('C2', '');
      digest.aggregateAll.mockResolvedValue([blank]);

      await service.run(makeRun(PROD), makeConfig());

      expect(messages.sendEmailConfirmed).not.toHaveBeenCalled();
      const failed = rowOf('C2');
      expect(failed.error_message).toBe('PI has no email address');
      expect(failed.content_snapshot).toEqual(blank);
    });

    it('TEST with test addresses: to = the test addresses, cc [], intended = the real ones', async () => {
      digest.aggregateAll.mockResolvedValue([
        makePayload('C1', 'pi1@example.org'),
      ]);
      recipientsRepo.activeDelegateEmailsByCarnet.mockResolvedValue(
        new Map([
          ['C1', ['d1@example.org', 'D1@example.org ', 'd2@example.org']],
        ]),
      );
      const config = makeConfig();
      config.testAddresses = ['qa@example.org', 'qa2@example.org'];

      await service.run(makeRun(TEST), config);

      expect(sent()).toStrictEqual([
        {
          subject: `Digest C1 ${BASE_START.toISOString()}`,
          to: ['qa@example.org', 'qa2@example.org'],
          cc: [],
          message: {
            socketFile: Buffer.from('<html><body>Digest C1</body></html>'),
          },
        },
      ]);
      const row = rowOf('C1');
      expect(row.environment).toBe(TEST);
      expect(row.to_emails).toEqual(['qa@example.org', 'qa2@example.org']);
      expect(row.cc_emails).toEqual([]);
      expect(row.intended_to_emails).toEqual(['pi1@example.org']);
      expect(row.intended_cc_emails).toEqual([
        'd1@example.org',
        'd2@example.org',
      ]);
    });

    it('TEST with no test address: SENT to the real recipients, intended = actual', async () => {
      digest.aggregateAll.mockResolvedValue(threePis());
      recipientsRepo.activeDelegateEmailsByCarnet.mockResolvedValue(
        new Map([['C1', ['d1@example.org']]]),
      );
      const config = makeConfig();
      config.testAddresses = [];

      await service.run(makeRun(TEST), config);

      expect(messages.sendEmailConfirmed).toHaveBeenCalledTimes(3);
      expect(sent()[0]).toStrictEqual({
        subject: `Digest C1 ${BASE_START.toISOString()}`,
        to: ['pi1@example.org'],
        cc: ['d1@example.org'],
        message: {
          socketFile: Buffer.from('<html><body>Digest C1</body></html>'),
        },
      });
      expect(rows()).toHaveLength(3);
      for (const row of rows()) {
        expect(row.status).toBe(PiDigestLogStatusEnum.SENT);
        expect(row.error_message).toBeNull();
        expect(row.to_emails).toEqual(row.intended_to_emails);
        expect(row.cc_emails).toEqual(row.intended_cc_emails);
      }
      expect(rowOf('C1').to_emails).toEqual(['pi1@example.org']);
      expect(rowOf('C1').cc_emails).toEqual(['d1@example.org']);
      expect(runs.close).toHaveBeenCalledWith(
        7,
        PiDigestRunStatusEnum.COMPLETED,
        { pi_count: 3, sent_count: 3, failed_count: 0 },
        null,
      );
    });

    it('the body is the rendered HTML in socketFile as a Buffer, and text is unset (KZ-001)', async () => {
      digest.aggregateAll.mockResolvedValue([
        makePayload('C1', 'pi1@example.org'),
      ]);

      await service.run(makeRun(), makeConfig());

      const message = sent()[0].message as {
        socketFile?: unknown;
        text?: unknown;
      };
      expect(Buffer.isBuffer(message.socketFile)).toBe(true);
      expect((message.socketFile as Buffer).toString()).toBe(
        '<html><body>Digest C1</body></html>',
      );
      expect(message.text).toBeUndefined();
    });

    it('PROD: the real recipients, the test address ignored, no Bcc', async () => {
      digest.aggregateAll.mockResolvedValue([
        makePayload('C1', 'pi1@example.org'),
      ]);
      recipientsRepo.activeDelegateEmailsByCarnet.mockResolvedValue(
        new Map([['C1', ['d1@example.org']]]),
      );

      await service.run(makeRun(PROD), makeConfig());

      expect(sent()).toStrictEqual([
        {
          subject: `Digest C1 ${BASE_START.toISOString()}`,
          to: ['pi1@example.org'],
          cc: ['d1@example.org'],
          message: {
            socketFile: Buffer.from('<html><body>Digest C1</body></html>'),
          },
        },
      ]);
      const row = rowOf('C1');
      expect(row.to_emails).toEqual(['pi1@example.org']);
      expect(row.cc_emails).toEqual(['d1@example.org']);
      expect(row.intended_to_emails).toEqual(row.to_emails);
      expect(row.intended_cc_emails).toEqual(row.cc_emails);
    });

    it('a PI with no activity gets the counts-only digest and a SENT row', async () => {
      const quiet = makePayload('C1', 'pi1@example.org', BASE_START, true);
      digest.aggregateAll.mockResolvedValue([quiet]);

      await service.run(makeRun(), makeConfig());

      expect(sent()).toHaveLength(1);
      const row = rowOf('C1');
      expect(row.status).toBe(PiDigestLogStatusEnum.SENT);
      expect(row.content_snapshot).toEqual(quiet);
    });
  });

  describe('periods (R-PDS-005, DD-2)', () => {
    it('mixed starts: one aggregateAll from baseStart, one aggregateForPi per exception, and the exception is rendered and sent for its own period', async () => {
      const own = new Date('2026-11-10T07:00:00.000Z');
      digest.aggregateAll.mockResolvedValue(threePis());
      deliveryLog.lastSentEndByCarnet.mockResolvedValue(lastSent({ C2: own }));
      digest.aggregateForPi.mockResolvedValue(
        makePayload('C2', 'pi2@example.org', own),
      );

      await service.run(makeRun(), makeConfig());

      expect(digest.aggregateAll).toHaveBeenCalledTimes(1);
      expect(digest.aggregateAll).toHaveBeenCalledWith({
        start: BASE_START,
        end: END,
      });
      expect(digest.aggregateForPi).toHaveBeenCalledTimes(1);
      expect(digest.aggregateForPi).toHaveBeenCalledWith('C2', {
        start: own,
        end: END,
      });
      expect(sent().map((email) => email.subject)).toEqual([
        `Digest C1 ${BASE_START.toISOString()}`,
        `Digest C2 ${own.toISOString()}`,
        `Digest C3 ${BASE_START.toISOString()}`,
      ]);
      expect(rowOf('C2').period_start).toEqual(own);
      expect(rowOf('C1').period_start).toEqual(BASE_START);
      expect(rowOf('C1').period_end).toEqual(END);
    });

    it('first run (no run has sent anything): baseStart is the weekly default and nobody is re-aggregated [forward pointer 3]', async () => {
      runs.lastSentRunStart.mockResolvedValue(null);
      deliveryLog.lastSentEndByCarnet.mockResolvedValue(new Map());
      digest.aggregateAll.mockResolvedValue(
        threePis().map((p) => makePayload(p.pi.carnet, p.pi.email, WEEK_START)),
      );

      await service.run(makeRun(), makeConfig());

      expect(digest.aggregateAll).toHaveBeenCalledWith({
        start: WEEK_START,
        end: END,
      });
      expect(digest.aggregateForPi).not.toHaveBeenCalled();
      expect(rowOf('C1').period_start).toEqual(WEEK_START);
    });

    it('first run, biweekly: the default start is 14 days back', async () => {
      runs.lastSentRunStart.mockResolvedValue(null);
      deliveryLog.lastSentEndByCarnet.mockResolvedValue(new Map());
      digest.aggregateAll.mockResolvedValue([
        makePayload('C1', 'pi1@example.org', FORTNIGHT_START),
      ]);
      const config = makeConfig();
      config.frequency = 'biweekly';

      await service.run(makeRun(), config);

      expect(digest.aggregateAll).toHaveBeenCalledWith({
        start: FORTNIGHT_START,
        end: END,
      });
    });

    it('a PI new to the log joins a batch that started later: it is aggregated on its own from the default start', async () => {
      deliveryLog.lastSentEndByCarnet.mockResolvedValue(new Map());
      digest.aggregateAll.mockResolvedValue([
        makePayload('C1', 'pi1@example.org'),
      ]);
      digest.aggregateForPi.mockResolvedValue(
        makePayload('C1', 'pi1@example.org', WEEK_START),
      );

      await service.run(makeRun(), makeConfig());

      expect(digest.aggregateForPi).toHaveBeenCalledWith('C1', {
        start: WEEK_START,
        end: END,
      });
    });

    it('a 90-day-old start is passed through, not shortened', async () => {
      const old = new Date(END.getTime() - 90 * DAY_MS);
      digest.aggregateAll.mockResolvedValue([
        makePayload('C1', 'pi1@example.org'),
      ]);
      deliveryLog.lastSentEndByCarnet.mockResolvedValue(lastSent({ C1: old }));
      digest.aggregateForPi.mockResolvedValue(
        makePayload('C1', 'pi1@example.org', old),
      );

      await service.run(makeRun(), makeConfig());

      expect(digest.aggregateForPi).toHaveBeenCalledWith('C1', {
        start: old,
        end: END,
      });
      expect(rowOf('C1').period_start).toEqual(old);
    });

    it('reads both lookups for the run environment', async () => {
      digest.aggregateAll.mockResolvedValue([]);

      await service.run(makeRun(TEST), makeConfig());

      expect(deliveryLog.lastSentEndByCarnet).toHaveBeenCalledWith(TEST);
      expect(runs.lastSentRunStart).toHaveBeenCalledWith(TEST);
    });
  });

  describe('the run itself (R-PDS-004, R-PDS-011)', () => {
    it('a config mutated after the run started has no effect', async () => {
      digest.aggregateAll.mockResolvedValue([
        makePayload('C1', 'pi1@example.org'),
      ]);
      const config = makeConfig();
      recipientsRepo.activeDelegateEmailsByCarnet.mockImplementation(() => {
        config.testAddresses.length = 0;
        config.testAddresses.push('late@example.org');
        config.frequency = 'biweekly';
        return Promise.resolve(new Map());
      });

      await service.run(makeRun(TEST), config);

      expect(sent().map((email) => email.to)).toEqual([['qa@example.org']]);
      expect(rowOf('C1').status).toBe(PiDigestLogStatusEnum.SENT);
    });

    it('sends one at a time, in carnet order, whatever order aggregateAll returned', async () => {
      const [c1, c2, c3] = threePis();
      digest.aggregateAll.mockResolvedValue([c3, c1, c2]);
      let inFlight = 0;
      let maxInFlight = 0;
      const order: string[] = [];
      messages.sendEmailConfirmed.mockImplementation(
        async (email: EmailBody) => {
          inFlight++;
          maxInFlight = Math.max(maxInFlight, inFlight);
          order.push((email.to as string[])[0]);
          await new Promise((resolve) => setImmediate(resolve));
          inFlight--;
        },
      );

      await service.run(makeRun(), makeConfig());

      expect(order).toEqual([
        'pi1@example.org',
        'pi2@example.org',
        'pi3@example.org',
      ]);
      expect(maxInFlight).toBe(1);
      expect(c1.pi.carnet).toBe('C1');
      expect(c2.pi.carnet).toBe('C2');
      expect(c3.pi.carnet).toBe('C3');
    });

    it('logs the summary line with the slot, counts, duration and timezone', async () => {
      digest.aggregateAll.mockImplementation(() => {
        jest.setSystemTime(new Date(END.getTime() + 25));
        return Promise.resolve(threePis());
      });
      messages.sendEmailConfirmed
        .mockResolvedValueOnce(undefined)
        .mockRejectedValueOnce(new Error('broker timeout'))
        .mockResolvedValueOnce(undefined);

      await service.run(makeRun(), makeConfig());

      expect(logged).toContain(
        '[PiDigestDeliveryService] pi-digest run env=PROD slot=2026-12-07T07:00:00.000Z pis=3 sent=2 failed=1 ms=25 tz=Europe/Paris',
      );
    });

    it('a close that affects no row (swept as interrupted) is a warning and the run does not throw', async () => {
      digest.aggregateAll.mockResolvedValue([
        makePayload('C1', 'pi1@example.org'),
      ]);
      runs.close.mockResolvedValue(0);

      await expect(
        service.run(makeRun(), makeConfig()),
      ).resolves.toBeUndefined();

      expect(
        logged.some((line) => line.includes('was no longer RUNNING')),
      ).toBe(true);
    });

    it('a close that throws is only logged', async () => {
      digest.aggregateAll.mockResolvedValue([
        makePayload('C1', 'pi1@example.org'),
      ]);
      runs.close.mockRejectedValue(new Error('close failed'));

      await expect(
        service.run(makeRun(), makeConfig()),
      ).resolves.toBeUndefined();

      expect(runs.close).toHaveBeenCalledTimes(1);
      expect(logged.some((line) => line.includes('close failed'))).toBe(true);
    });

    it('every row carries the four email lists as arrays, never null [forward pointer 4]', async () => {
      const own = new Date('2026-11-20T07:00:00.000Z');
      digest.aggregateAll.mockResolvedValue([
        makePayload('C1', 'pi1@example.org'),
        makePayload('C2', ''),
        makePayload('C3', 'pi3@example.org'),
        makePayload('C4', 'pi4@example.org'),
      ]);
      deliveryLog.lastSentEndByCarnet.mockResolvedValue(
        lastSent({ C2: own, C4: own }),
      );
      digest.aggregateForPi.mockRejectedValue(new Error('boom'));
      messages.sendEmailConfirmed
        .mockResolvedValueOnce(undefined)
        .mockRejectedValueOnce(new Error('rejected'));

      await service.run(makeRun(), makeConfig());

      expect(rows()).toHaveLength(4);
      for (const row of rows()) {
        for (const list of [
          row.to_emails,
          row.cc_emails,
          row.intended_to_emails,
          row.intended_cc_emails,
        ]) {
          expect(Array.isArray(list)).toBe(true);
        }
      }
    });
  });

  describe('logs (NFR-PDS-003)', () => {
    it('contain no address and no body, whatever the outcome', async () => {
      const own = new Date('2026-11-20T07:00:00.000Z');
      digest.aggregateAll.mockResolvedValue([
        makePayload('C1', 'pi1@example.org'),
        makePayload('C2', 'pi2@example.org'),
        makePayload('C3', ''),
        makePayload('C4', 'pi4@example.org'),
        makePayload('C5', 'pi5@example.org'),
      ]);
      deliveryLog.lastSentEndByCarnet.mockResolvedValue(lastSent({ C4: own }));
      digest.aggregateForPi.mockRejectedValue(new Error('aggregation broke'));
      recipientsRepo.activeDelegateEmailsByCarnet.mockResolvedValue(
        new Map([['C1', ['d1@example.org']]]),
      );
      deliveryLog.insert.mockImplementation((row: PiDigestDeliveryLogInsert) =>
        row.carnet === 'C5'
          ? Promise.reject(new Error('insert failed'))
          : Promise.resolve(1),
      );
      renderer.renderMany.mockImplementation(
        (payloads: readonly PiDigestPayloadDto[]) =>
          Promise.resolve(
            payloads.map(
              (payload): PiDigestRenderManyResult =>
                payload.pi.carnet === 'C2'
                  ? {
                      carnet: 'C2',
                      ok: false,
                      error: new PiDigestRenderException('render broke'),
                    }
                  : {
                      carnet: payload.pi.carnet,
                      ok: true,
                      email: {
                        subject: 'S',
                        html: '<html><body>secret body</body></html>',
                      },
                    },
            ),
          ),
      );
      messages.sendEmailConfirmed.mockRejectedValueOnce(new Error('timeout'));

      await service.run(makeRun(), makeConfig());

      expect(logged.length).toBeGreaterThan(5);
      expect(logged.some((line) => line.includes('carnet=C3'))).toBe(true);
      for (const line of logged) {
        expect(line).not.toContain('@');
        expect(line).not.toContain('<html');
        expect(line).not.toContain('secret body');
      }
    });
  });

  describe('snapshot is what was rendered (R-PDS-010)', () => {
    it('rendering a SENT row snapshot again with the real renderer and template gives the same subject', async () => {
      const findOne = jest
        .fn()
        .mockResolvedValue({ template: PI_ACTIVITY_DIGEST_TEMPLATE_HTML });
      const realRenderer = new PiDigestEmailRenderer(
        { getRepository: () => ({ findOne }) } as unknown as DataSource,
        { ARI_CLIENT_HOST: 'https://star.example' } as unknown as AppConfig,
      );
      await build(realRenderer);
      const payload = makePayload('C1', 'pi1@example.org');
      payload.period = {
        start: '2026-11-01T00:00:00.000Z',
        end: '2026-11-16T00:00:00.000Z',
      };
      digest.aggregateAll.mockResolvedValue([payload]);
      const config = makeConfig();

      await service.run(makeRun(), config);

      const row = rowOf('C1');
      expect(row.status).toBe(PiDigestLogStatusEnum.SENT);
      expect(row.subject).toBe('STAR Portfolio Digest | 1-15 November 2026');
      const again = await realRenderer.render(
        row.content_snapshot as unknown as PiDigestPayloadDto,
      );
      expect(again.subject).toBe(row.subject);
      expect(sent()[0].subject).toBe(again.subject);
      expect((sent()[0].message.socketFile as Buffer).toString()).toBe(
        again.html,
      );
    });
  });
});
