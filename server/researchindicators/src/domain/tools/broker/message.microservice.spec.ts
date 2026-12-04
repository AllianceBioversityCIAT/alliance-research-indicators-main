// @akili-spec changes/pi-activity-digest/pi-digest-schedule
import { RmqRecord } from '@nestjs/microservices';
import { Observable, of, throwError } from 'rxjs';
import { AppConfig } from '../../shared/utils/app-config.util';
import { EmailBody } from './dto/mailer.dto';
import { MessageMicroservice } from './message.microservice';

const appConfig = {
  ARI_MESSAGE_QUEUE: 'message-queue',
  ARI_MS_MESSAGE_SECRET: 'secret',
  ARI_MS_MESSAGE_CLIENT_ID: 'client-id',
  ARI_MIS_ENV: 'dev',
  ARI_FROM_EMAIL: 'from@example.test',
  ARI_FROM_EMAIL_NAME: 'STAR',
} as unknown as AppConfig;

const email: EmailBody = {
  subject: 'Subject',
  to: ['to@example.test'],
  cc: ['cc@example.test'],
  bcc: ['bcc@example.test'],
  message: { text: '<p>Body</p>', socketFile: Buffer.from('file') },
};

describe('MessageMicroservice', () => {
  let service: MessageMicroservice;
  let emit: jest.Mock<Observable<unknown>, [string, unknown]>;

  beforeEach(() => {
    service = new MessageMicroservice(appConfig);
    emit = jest.fn().mockReturnValue(of(undefined));
    (service as unknown as { client: { emit: typeof emit } }).client = {
      emit,
    };
  });

  describe('sendEmail', () => {
    it('emits the message object under the "send" pattern, not awaited', async () => {
      await service.sendEmail(email);

      expect(emit).toHaveBeenCalledTimes(1);
      const [pattern, emitted] = emit.mock.calls[0];
      expect(pattern).toBe('send');
      expect(emitted).toMatchSnapshot();
    });
  });

  describe('sendEmailConfirmed', () => {
    it('emits an RmqRecord carrying the same object as sendEmail and a 30 s timeout', async () => {
      await service.sendEmail(email);
      const sendEmailObject = emit.mock.calls[0][1];
      emit.mockClear();

      await service.sendEmailConfirmed(email);

      expect(emit).toHaveBeenCalledTimes(1);
      const [pattern, record] = emit.mock.calls[0];
      expect(pattern).toBe('send');
      expect(record).toBeInstanceOf(RmqRecord);
      expect((record as RmqRecord).data).toEqual(sendEmailObject);
      expect((record as RmqRecord).options).toEqual({ timeout: 30000 });
    });

    it('rejects with the emit error', async () => {
      emit.mockReturnValue(throwError(() => new Error('timeout')));

      await expect(service.sendEmailConfirmed(email)).rejects.toThrow(
        'timeout',
      );
    });

    it('resolves only after the emit observable has emitted', async () => {
      let release: () => void = () => undefined;
      emit.mockReturnValue(
        new Observable((subscriber) => {
          release = () => {
            subscriber.next(undefined);
            subscriber.complete();
          };
        }),
      );
      let settled = false;

      const pending = service.sendEmailConfirmed(email).then(() => {
        settled = true;
      });
      await Promise.resolve();
      expect(settled).toBe(false);

      release();
      await pending;
      expect(settled).toBe(true);
    });
  });
});
