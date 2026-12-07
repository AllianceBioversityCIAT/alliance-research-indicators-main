// @akili-spec changes/pi-activity-digest/pi-digest-schedule
import { AppConfig } from '../../../shared/utils/app-config.util';
import { PiDigestEnvironmentEnum } from './enum/pi-digest-delivery.enum';

/**
 * `ARI_IS_PRODUCTION === true` is PROD; anything else is TEST (DD-15). Shared by
 * the scheduler and the manual send so the rule cannot drift.
 */
export function piDigestEnvironment(
  appConfig: AppConfig,
): PiDigestEnvironmentEnum {
  return appConfig.ARI_IS_PRODUCTION === true
    ? PiDigestEnvironmentEnum.PROD
    : PiDigestEnvironmentEnum.TEST;
}
