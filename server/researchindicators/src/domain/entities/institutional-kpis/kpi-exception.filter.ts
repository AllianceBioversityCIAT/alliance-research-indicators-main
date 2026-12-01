// @akili-spec institutional-performance/institutional-indicators
import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  InternalServerErrorException,
} from '@nestjs/common';
import { GlobalExceptions } from '../../shared/error-management/global.exception';
import { LoggerUtil } from '../../shared/utils/logger.util';
import { conflict } from './kpi-errors';

export const KPI_CHANGE_IN_PROGRESS =
  'Another change is in progress, try again';
export const KPI_UNEXPECTED_FAILURE = 'The KPI request could not be completed';

/** MySQL `ER_LOCK_DEADLOCK` and `ER_LOCK_WAIT_TIMEOUT`: both mean another writer holds a lock we need. */
const MYSQL_DEADLOCK_ERRNO = 1213;
const MYSQL_LOCK_WAIT_TIMEOUT_ERRNO = 1205;

/**
 * TypeORM wraps the driver error in `QueryFailedError`, which copies the
 * driver's `errno` / `code` onto itself; a bare driver error carries them too.
 */
export const isLockConflict = (error: unknown): boolean => {
  const e = error as {
    errno?: unknown;
    code?: unknown;
    driverError?: { errno?: unknown; code?: unknown };
  } | null;
  const errno = e?.errno ?? e?.driverError?.errno;
  const code = e?.code ?? e?.driverError?.code;
  return (
    errno === MYSQL_DEADLOCK_ERRNO ||
    errno === MYSQL_LOCK_WAIT_TIMEOUT_ERRNO ||
    code === 'ER_LOCK_DEADLOCK' ||
    code === 'ER_LOCK_WAIT_TIMEOUT'
  );
};

/**
 * Module-scoped filter of the KPI controller (design §4.1 envelope; T-08
 * forward pointer). It changes nothing for a `HttpException` (those go to
 * `GlobalExceptions` untouched: validation, guards, 400/404/409 of the rules)
 * and maps only the two things the services let escape as a raw error:
 *
 * - a MySQL deadlock (1213: the portfolio lock order can cycle with child 3's
 *   `updateObjective`) or lock wait timeout (1205: the portfolio row lock held
 *   by a slow writer); the transaction has rolled back either way. Both become
 *   `409` {@link KPI_CHANGE_IN_PROGRESS}, safe to retry;
 * - any other raw error (a report-count provider that throws, a driver error)
 *   becomes a `500` with a fixed description, so the provider's or the SQL's
 *   own message never reaches the client. The original is logged.
 *
 * Scoped with `@UseFilters` on the KPI controller only: `GlobalExceptions`
 * itself is not changed (narrow blast radius).
 */
@Catch()
export class KpiExceptionFilter implements ExceptionFilter {
  private readonly logger = new LoggerUtil({ name: KpiExceptionFilter.name });
  private readonly delegate = new GlobalExceptions();

  catch(exception: unknown, host: ArgumentsHost): void {
    this.delegate.catch(this.translate(exception, host), host);
  }

  private translate(exception: unknown, host: ArgumentsHost): unknown {
    if (exception instanceof HttpException) return exception;
    const request = host.switchToHttp().getRequest<{ method?: string }>();
    const stack = (exception as { stack?: string } | null)?.stack ?? '';
    if (isLockConflict(exception)) {
      this.logger._error(stack, { method: request?.method });
      return conflict(KPI_CHANGE_IN_PROGRESS, { retryable: true });
    }
    this.logger._error(stack, { method: request?.method });
    return new InternalServerErrorException({
      message: { description: KPI_UNEXPECTED_FAILURE },
    });
  }
}
