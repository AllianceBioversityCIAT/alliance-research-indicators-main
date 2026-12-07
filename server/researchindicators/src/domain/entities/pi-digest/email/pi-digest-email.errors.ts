// @akili-spec changes/pi-activity-digest/pi-digest-email
import {
  InternalServerErrorException,
  ServiceUnavailableException,
} from '@nestjs/common';

export class PiDigestTemplateMissingException extends ServiceUnavailableException {
  constructor(templateName = 'pi-activity-digest') {
    super(`Template missing: ${templateName}`);
  }
}

export class PiDigestEmailConfigException extends ServiceUnavailableException {
  constructor(setting = 'ARI_CLIENT_HOST') {
    super(`Missing email configuration: ${setting}`);
  }
}

export class PiDigestRenderException extends InternalServerErrorException {
  constructor(message: string) {
    super(message);
  }
}
