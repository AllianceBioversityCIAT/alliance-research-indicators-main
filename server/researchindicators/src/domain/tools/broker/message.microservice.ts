import { Injectable } from '@nestjs/common';
import { RmqRecordBuilder, RmqRecordOptions } from '@nestjs/microservices';
import { firstValueFrom } from 'rxjs';
import { BrokerConnectionBase } from './base/broker-base.connection';
import { LoggerUtil } from '../../shared/utils/logger.util';
import { ConfigMessageSocketDto, EmailBody } from './dto/mailer.dto';
import { AppConfig } from '../../shared/utils/app-config.util';

/**
 * Per-message timeout of `sendEmailConfirmed`. It travels as an RMQ record
 * option, so `ChannelWrapper` drops a still-queued message and rejects
 * (design DD-14, P-20).
 */
const SEND_CONFIRMED_TIMEOUT_MS = 30000;

@Injectable()
export class MessageMicroservice extends BrokerConnectionBase {
  private _logger: LoggerUtil = new LoggerUtil({
    name: MessageMicroservice.name,
  });

  constructor(private readonly _appConfig: AppConfig) {
    super(_appConfig.ARI_MESSAGE_QUEUE);
  }

  get auth() {
    return {
      password: this._appConfig.ARI_MS_MESSAGE_SECRET,
      username: this._appConfig.ARI_MS_MESSAGE_CLIENT_ID,
    };
  }

  private buildEmailMessage(message: EmailBody): ConfigMessageSocketDto {
    return {
      auth: this.auth,
      data: {
        environment: this._appConfig.ARI_MIS_ENV,
        from: {
          email: this._appConfig.ARI_FROM_EMAIL,
          name: this._appConfig.ARI_FROM_EMAIL_NAME,
        },
        emailBody: {
          subject: message?.subject,
          to: message?.to,
          cc: message?.cc,
          bcc: message?.bcc,
          message: {
            text: message?.message?.text,
            socketFile: message?.message?.socketFile,
          },
        },
      },
    };
  }

  async sendEmail(message: EmailBody) {
    this.client.emit('send', this.buildEmailMessage(message));
    this._logger._log(`Email "${message.subject}" in process to send`);
  }

  /**
   * Same message as `sendEmail`, but awaited: it resolves once the broker
   * client has handed the message over and rejects on an emit error or after
   * {@link SEND_CONFIRMED_TIMEOUT_MS}. A timed-out message that was still
   * queued is dropped, not published later (design DD-14).
   */
  async sendEmailConfirmed(message: EmailBody): Promise<void> {
    const options: RmqRecordOptions & { timeout: number } = {
      timeout: SEND_CONFIRMED_TIMEOUT_MS,
    };
    const record = new RmqRecordBuilder<ConfigMessageSocketDto>(
      this.buildEmailMessage(message),
    )
      .setOptions(options)
      .build();
    await firstValueFrom(this.client.emit('send', record));
    this._logger._log(`Email "${message.subject}" accepted by the broker`);
  }
}
