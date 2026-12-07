// @akili-spec changes/pi-activity-digest/pi-digest-schedule
import {
  BadGatewayException,
  BadRequestException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { AppConfig } from '../../../shared/utils/app-config.util';
import { EnvAppConfigUtil } from '../../../shared/utils/env-app-config.util';
import { LoggerUtil } from '../../../shared/utils/logger.util';
import { EmailBody } from '../../../tools/broker/dto/mailer.dto';
import { MessageMicroservice } from '../../../tools/broker/message.microservice';
import { PiDigestEmailRenderer } from '../email/pi-digest-email.renderer';
import { defaultPeriod, PiDigestFrequency } from '../period/pi-digest-period';
import { PiDigestService } from '../pi-digest.service';
import { parsePiDigestManualConfig } from './config/pi-digest-config.parser';
import { PiDigestEnvironmentEnum } from './enum/pi-digest-delivery.enum';
import { piDigestEnvironment } from './pi-digest-environment';
import { buildRecipients } from './recipients/pi-digest-recipients';
import { PiDigestRecipientsRepository } from './repositories/pi-digest-recipients.repository';

export interface PiDigestManualSendResult {
  carnet: string;
  environment: PiDigestEnvironmentEnum;
  frequency: PiDigestFrequency;
  period: { start: string; end: string };
  subject: string;
  /** The addresses the email really went to, after the non-Prod redirect. */
  to: string[];
  cc: string[];
}

/** The `reason=<code>` of the log line. Never an address or a body. */
type ManualReason =
  | 'invalid_frequency'
  | 'not_a_pi'
  | 'aggregation_failed'
  | 'render_failed'
  | 'no_pi_email'
  | 'no_test_address'
  | 'send_failed';

/**
 * Sends the digest of one PI on demand (design §5.5, R-PDS-012). It writes
 * nothing to the run table or the delivery log (DD-19), so it injects neither
 * repository: the scheduled digest cannot be affected by it. The outcome is the
 * return value and one application log line with no address and no body
 * (NFR-PDS-003).
 */
@Injectable()
export class PiDigestManualSendService {
  private readonly logger = new LoggerUtil({
    name: PiDigestManualSendService.name,
  });

  constructor(
    private readonly appConfig: AppConfig,
    private readonly envConfig: EnvAppConfigUtil,
    private readonly digest: PiDigestService,
    private readonly renderer: PiDigestEmailRenderer,
    private readonly recipientsRepository: PiDigestRecipientsRepository,
    private readonly messages: MessageMicroservice,
  ) {}

  async send(
    carnet: string,
    now: Date = new Date(),
  ): Promise<PiDigestManualSendResult> {
    const environment = piDigestEnvironment(this.appConfig);
    const failed = <E extends Error>(reason: ManualReason, error: E): E => {
      this.logLine(carnet, environment, 'failed', reason);
      return error;
    };

    const [frequencyRead, testToEmail] = await Promise.all([
      this.envConfig.PI_DIGEST_FREQUENCY(),
      this.envConfig.PI_DIGEST_TEST_TO_EMAIL(),
    ]);
    const config = parsePiDigestManualConfig({
      frequency: frequencyRead,
      testToEmail,
    });
    if ('error' in config) {
      const { key, value } = config.error;
      throw failed(
        'invalid_frequency',
        new BadRequestException(
          `${key} is ${value === null ? 'missing' : `'${value}'`}; ` +
            `it must be 'weekly' or 'biweekly'`,
        ),
      );
    }

    const period = defaultPeriod(config.frequency, now);

    let payload;
    try {
      payload = await this.digest.aggregateForPi(carnet, period);
    } catch (error) {
      throw failed(
        error instanceof NotFoundException ? 'not_a_pi' : 'aggregation_failed',
        error as Error,
      );
    }

    const piEmail = payload.pi.email;
    if (piEmail.trim() === '') {
      throw failed(
        'no_pi_email',
        new UnprocessableEntityException('The PI has no email address'),
      );
    }
    if (
      environment !== PiDigestEnvironmentEnum.PROD &&
      config.testAddresses.length === 0
    ) {
      throw failed(
        'no_test_address',
        new UnprocessableEntityException(
          'No test address is configured; nothing was sent',
        ),
      );
    }

    const delegates =
      await this.recipientsRepository.activeDelegateEmailsByCarnet([carnet]);
    const { actual } = buildRecipients(
      piEmail,
      delegates.get(carnet) ?? [],
      environment,
      config.testAddresses,
    );

    let email: { subject: string; html: string };
    try {
      email = await this.renderer.render(payload);
    } catch (error) {
      throw failed('render_failed', error as Error);
    }

    const body: EmailBody = {
      subject: email.subject,
      to: actual.to,
      cc: actual.cc,
      message: { text: email.html },
    };
    try {
      await this.messages.sendEmailConfirmed(body);
    } catch {
      throw failed(
        'send_failed',
        new BadGatewayException(
          'The email was not confirmed by the broker and may not have been sent',
        ),
      );
    }

    this.logLine(carnet, environment, 'sent', 'ok');
    return {
      carnet,
      environment,
      frequency: config.frequency,
      period: {
        start: period.start.toISOString(),
        end: period.end.toISOString(),
      },
      subject: email.subject,
      to: actual.to,
      cc: actual.cc,
    };
  }

  private logLine(
    carnet: string,
    environment: PiDigestEnvironmentEnum,
    outcome: 'sent' | 'failed',
    reason: ManualReason | 'ok',
  ): void {
    const line = `pi-digest manual send carnet=${carnet} env=${environment} outcome=${outcome} reason=${reason}`;
    if (outcome === 'sent') this.logger._log(line);
    else this.logger._error(line);
  }
}
