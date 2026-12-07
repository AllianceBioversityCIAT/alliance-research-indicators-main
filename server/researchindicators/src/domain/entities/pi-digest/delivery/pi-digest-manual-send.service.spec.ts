// @akili-spec changes/pi-activity-digest/pi-digest-schedule
import {
  BadGatewayException,
  BadRequestException,
  Logger,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { AppConfig } from '../../../shared/utils/app-config.util';
import { EnvAppConfigUtil } from '../../../shared/utils/env-app-config.util';
import { EmailBody } from '../../../tools/broker/dto/mailer.dto';
import { MessageMicroservice } from '../../../tools/broker/message.microservice';
import { PiDigestPayloadDto } from '../dto/pi-digest-payload.dto';
import { PiDigestEmailRenderer } from '../email/pi-digest-email.renderer';
import { PiDigestService } from '../pi-digest.service';
import { PiDigestManualSendService } from './pi-digest-manual-send.service';
import { PiDigestRecipientsRepository } from './repositories/pi-digest-recipients.repository';

const DAY_MS = 24 * 60 * 60 * 1000;
const NOW = new Date('2026-12-07T10:30:00.000Z');
const PI_EMAIL = 'pi@example.org';
const DELEGATE = 'delegate@example.org';
const TEST_ADDRESS = 'qa@example.org';

const read = (value: string | null) => ({ value, found: value !== null });

const payload = (email = PI_EMAIL): PiDigestPayloadDto =>
  ({ pi: { carnet: 'C1', email } }) as PiDigestPayloadDto;

describe('PiDigestManualSendService', () => {
  let service: PiDigestManualSendService;
  let appConfig: { ARI_IS_PRODUCTION: boolean };
  let envConfig: {
    PI_DIGEST_ENABLED: jest.Mock;
    PI_DIGEST_FREQUENCY: jest.Mock;
    PI_DIGEST_TEST_TO_EMAIL: jest.Mock;
  };
  let digest: { aggregateForPi: jest.Mock };
  let renderer: { render: jest.Mock };
  let recipients: { activeDelegateEmailsByCarnet: jest.Mock };
  let messages: { sendEmailConfirmed: jest.Mock; sendEmail: jest.Mock };
  let logged: string[];

  const sent = (): EmailBody[] =>
    messages.sendEmailConfirmed.mock.calls.map((call) => call[0] as EmailBody);

  async function build(): Promise<void> {
    appConfig = { ARI_IS_PRODUCTION: false };
    envConfig = {
      PI_DIGEST_ENABLED: jest.fn().mockResolvedValue(read('false')),
      PI_DIGEST_FREQUENCY: jest.fn().mockResolvedValue(read('biweekly')),
      PI_DIGEST_TEST_TO_EMAIL: jest.fn().mockResolvedValue(read(TEST_ADDRESS)),
    };
    digest = { aggregateForPi: jest.fn().mockResolvedValue(payload()) };
    renderer = {
      render: jest.fn().mockResolvedValue({
        subject: 'STAR Portfolio Digest | test',
        html: '<html><body>digest</body></html>',
      }),
    };
    recipients = {
      activeDelegateEmailsByCarnet: jest
        .fn()
        .mockResolvedValue(new Map([['C1', [DELEGATE]]])),
    };
    messages = {
      sendEmailConfirmed: jest.fn().mockResolvedValue(undefined),
      // The fire-and-forget method: it would swallow a rejected send (falsifier d).
      sendEmail: jest.fn().mockResolvedValue(undefined),
    };
    // No run or delivery-log repository is registered: the module must still
    // compile, which is the structural proof that the service needs neither (DD-19).
    const moduleRef = await Test.createTestingModule({
      providers: [
        PiDigestManualSendService,
        { provide: AppConfig, useValue: appConfig },
        { provide: EnvAppConfigUtil, useValue: envConfig },
        { provide: PiDigestService, useValue: digest },
        { provide: PiDigestEmailRenderer, useValue: renderer },
        { provide: PiDigestRecipientsRepository, useValue: recipients },
        { provide: MessageMicroservice, useValue: messages },
      ],
    }).compile();
    service = moduleRef.get(PiDigestManualSendService);
  }

  beforeEach(async () => {
    logged = [];
    for (const level of ['log', 'error', 'warn', 'debug'] as const) {
      jest
        .spyOn(Logger.prototype, level)
        .mockImplementation((message: unknown) => {
          logged.push(String(message));
        });
    }
    await build();
  });

  afterEach(() => jest.restoreAllMocks());

  describe('the period (DD-18)', () => {
    it('biweekly is exactly [now - 14d, now)', async () => {
      await service.send('C1', NOW);

      expect(digest.aggregateForPi).toHaveBeenCalledWith('C1', {
        start: new Date(NOW.getTime() - 14 * DAY_MS),
        end: NOW,
      });
    });

    it('weekly is exactly [now - 7d, now)', async () => {
      envConfig.PI_DIGEST_FREQUENCY.mockResolvedValue(read(' WEEKLY '));

      const result = await service.send('C1', NOW);

      expect(digest.aggregateForPi).toHaveBeenCalledWith('C1', {
        start: new Date(NOW.getTime() - 7 * DAY_MS),
        end: NOW,
      });
      expect(result.period).toEqual({
        start: '2026-11-30T10:30:00.000Z',
        end: '2026-12-07T10:30:00.000Z',
      });
      expect(result.frequency).toBe('weekly');
    });
  });

  describe('recipients (R-PDS-006, R-PDS-008)', () => {
    it('TEST redirects to the test address with an empty CC', async () => {
      const result = await service.send('C1', NOW);

      expect(sent()).toEqual([
        {
          subject: 'STAR Portfolio Digest | test',
          to: [TEST_ADDRESS],
          cc: [],
          message: {
            socketFile: Buffer.from('<html><body>digest</body></html>'),
          },
        },
      ]);
      expect(result).toEqual({
        carnet: 'C1',
        environment: 'TEST',
        frequency: 'biweekly',
        period: {
          start: '2026-11-23T10:30:00.000Z',
          end: '2026-12-07T10:30:00.000Z',
        },
        subject: 'STAR Portfolio Digest | test',
        to: [TEST_ADDRESS],
        cc: [],
      });
    });

    it('the body is the rendered HTML in socketFile as a Buffer, and text is unset (KZ-001)', async () => {
      await service.send('C1', NOW);

      const message = sent()[0].message as {
        socketFile?: unknown;
        text?: unknown;
      };
      expect(Buffer.isBuffer(message.socketFile)).toBe(true);
      expect((message.socketFile as Buffer).toString()).toBe(
        '<html><body>digest</body></html>',
      );
      expect(message.text).toBeUndefined();
    });

    it('TEST without a test address sends to the real To and CC', async () => {
      envConfig.PI_DIGEST_TEST_TO_EMAIL.mockResolvedValue(read(' , '));

      const result = await service.send('C1', NOW);

      expect(sent()).toHaveLength(1);
      expect(sent()[0].to).toEqual([PI_EMAIL]);
      expect(sent()[0].cc).toEqual([DELEGATE]);
      expect(result.environment).toBe('TEST');
      expect(result.to).toEqual([PI_EMAIL]);
      expect(result.cc).toEqual([DELEGATE]);
    });

    it('PROD sends To the PI and CC the delegates', async () => {
      appConfig.ARI_IS_PRODUCTION = true;
      envConfig.PI_DIGEST_TEST_TO_EMAIL.mockResolvedValue(read(null));

      const result = await service.send('C1', NOW);

      expect(sent()).toEqual([
        {
          subject: 'STAR Portfolio Digest | test',
          to: [PI_EMAIL],
          cc: [DELEGATE],
          message: {
            socketFile: Buffer.from('<html><body>digest</body></html>'),
          },
        },
      ]);
      expect(result.environment).toBe('PROD');
      expect(result.to).toEqual([PI_EMAIL]);
      expect(result.cc).toEqual([DELEGATE]);
      expect(recipients.activeDelegateEmailsByCarnet).toHaveBeenCalledWith([
        'C1',
      ]);
    });

    it('ENABLED=false does not stop the send (DD-17)', async () => {
      // ENABLED is false in every fake here; the scheduled parser would answer `disabled`.
      await service.send('C1', NOW);

      expect(sent()).toHaveLength(1);
      expect(envConfig.PI_DIGEST_ENABLED).not.toHaveBeenCalled();
    });
  });

  describe('rejections send nothing', () => {
    it('a blank PI email is 422 before any delegate lookup', async () => {
      digest.aggregateForPi.mockResolvedValue(payload('   '));

      await expect(service.send('C1', NOW)).rejects.toBeInstanceOf(
        UnprocessableEntityException,
      );
      expect(recipients.activeDelegateEmailsByCarnet).not.toHaveBeenCalled();
      expect(sent()).toEqual([]);
      expect(messages.sendEmail).not.toHaveBeenCalled();
    });

    it('a carnet that is not a PI is 404, passed through', async () => {
      const notFound = new NotFoundException('Carnet is not a PI');
      digest.aggregateForPi.mockRejectedValue(notFound);

      await expect(service.send('NOPE', NOW)).rejects.toBe(notFound);
      expect(sent()).toEqual([]);
    });

    it.each([
      ['missing', read(null), 'FREQUENCY is missing'],
      ['monthly', read(' monthly '), "FREQUENCY is 'monthly'"],
    ])(
      '%s FREQUENCY is 400 naming the key and the value',
      async (_, value, text) => {
        envConfig.PI_DIGEST_FREQUENCY.mockResolvedValue(value);

        const error = await service.send('C1', NOW).catch((e: unknown) => e);

        expect(error).toBeInstanceOf(BadRequestException);
        expect((error as BadRequestException).message).toContain(text);
        expect(digest.aggregateForPi).not.toHaveBeenCalled();
        expect(sent()).toEqual([]);
      },
    );
  });

  describe('a rejected send (R-PDS-009)', () => {
    it('is 502, and a fire-and-forget send would not have caught it', async () => {
      messages.sendEmailConfirmed.mockRejectedValue(new Error('timeout 30000'));

      await expect(service.send('C1', NOW)).rejects.toBeInstanceOf(
        BadGatewayException,
      );
      expect(messages.sendEmail).not.toHaveBeenCalled();
    });
  });

  describe('what it writes (NFR-PDS-003, DD-19)', () => {
    it('logs one line with the carnet, env, outcome and reason, and no address or HTML', async () => {
      await service.send('C1', NOW);
      messages.sendEmailConfirmed.mockRejectedValue(new Error('down'));
      await service.send('C1', NOW).catch(() => undefined);

      const lines = logged.filter((line) =>
        line.includes('pi-digest manual send'),
      );
      expect(lines).toEqual([
        '[PiDigestManualSendService] pi-digest manual send carnet=C1 env=TEST outcome=sent reason=ok',
        '[PiDigestManualSendService] pi-digest manual send carnet=C1 env=TEST outcome=failed reason=send_failed',
      ]);
      for (const line of logged) {
        expect(line).not.toContain('@');
        expect(line).not.toContain('<html');
      }
    });
  });
});
