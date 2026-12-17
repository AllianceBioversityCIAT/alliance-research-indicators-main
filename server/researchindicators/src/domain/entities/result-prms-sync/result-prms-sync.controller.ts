import {
  BadRequestException,
  Controller,
  Get,
  HttpException,
  HttpStatus,
  Post,
  Query,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiQuery,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { ResultOwner } from '../../shared/decorators/result-owner.decorator';
import { Roles } from '../../shared/decorators/roles.decorator';
import { GetResultVersion } from '../../shared/decorators/versioning.decorator';
import { SecRolesEnum } from '../../shared/enum/sec_role.enum';
import { ResultOwnerGuard } from '../../shared/guards/result-owner.guard';
import { RolesGuard } from '../../shared/guards/roles.guard';
import { SetUpInterceptor } from '../../shared/Interceptors/setup.interceptor';
import { ResponseUtils } from '../../shared/utils/response.utils';
import { ResultsUtil } from '../../shared/utils/results.util';
import {
  PRMS_SYNC_HISTORY_FOUND,
  PrmsSyncHistoryDto,
} from './dto/prms-sync-history.dto';
import {
  PRMS_SYNC_HTTP_DESCRIPTIONS,
  PrmsSyncResponseDto,
  PrmsSyncStatusDto,
} from './dto/prms-sync.dto';
import { PrmsSyncHistoryReader } from './prms-sync-history.reader';
import { ResultPrmsSyncStatusReader } from './result-prms-sync-status.reader';
import {
  PrmsSyncNoRowRefusalException,
  PrmsSyncPersistedRefusalException,
  PrmsSyncResponseData,
  ResultPrmsSyncService,
} from './result-prms-sync.service';
import { PrmsSyncOutcome } from '../../tools/prms-normalizer/enum/prms-sync-outcome.enum';

const httpExceptionDescription = (error: HttpException): string => {
  const payload = error.getResponse();
  if (typeof payload === 'string') {
    return payload;
  }
  if (payload && typeof payload === 'object' && 'message' in payload) {
    const message = (payload as { message: unknown }).message;
    if (typeof message === 'string') {
      return message;
    }
    if (Array.isArray(message)) {
      return message.map(String).join('; ');
    }
  }
  return error.message;
};

const PUSH_YEAR_MESSAGE = 'pushYear must be an integer from 1901 to 2155';

/** MySQL YEAR bounds. Absent or blank means "use the resolved row's year". */
const parsePushYear = (raw: unknown): number | undefined => {
  if (raw == null || raw === '') {
    return undefined;
  }
  if (typeof raw !== 'string' || !/^\d+$/.test(raw)) {
    throw new BadRequestException(PUSH_YEAR_MESSAGE);
  }
  const year = Number(raw);
  if (year < 1901 || year > 2155) {
    throw new BadRequestException(PUSH_YEAR_MESSAGE);
  }
  return year;
};

/**
 * No-row gate refusals (`persistsRow: false`). The envelope still carries the
 * full data contract so `attempt_number` is explicit `null`, never absent and
 * never `0`. `gate_entry_id` names the gate entry; claim collision and
 * already-synced inside the lock leave it null. `http_status` inside data is
 * null: no PRMS call ran.
 */
const noRowRefusalData = (
  failureReason: string,
  entryId?: string | null,
): PrmsSyncResponseData => ({
  outcome: PrmsSyncOutcome.REFUSED_BY_STAR,
  attempt_number: null,
  http_status: null,
  request_id: null,
  prms_result_code: null,
  failure_reason: failureReason,
  gate_entry_id: entryId ?? null,
});

const isNoRowRefusalStatus = (status: number): boolean =>
  status === HttpStatus.NOT_FOUND || status === HttpStatus.CONFLICT;

const syncHttp = (
  data: PrmsSyncResponseData,
): { status: HttpStatus; description: string } => {
  switch (data.outcome) {
    case PrmsSyncOutcome.ACCEPTED:
      return {
        status: HttpStatus.OK,
        description: PRMS_SYNC_HTTP_DESCRIPTIONS.accepted,
      };
    case PrmsSyncOutcome.REJECTED_BY_PRMS:
    case PrmsSyncOutcome.AUTH_FAILED:
      return {
        status: HttpStatus.BAD_GATEWAY,
        description: PRMS_SYNC_HTTP_DESCRIPTIONS.rejectedByPrms,
      };
    case PrmsSyncOutcome.RETRYABLE:
    case PrmsSyncOutcome.TRANSPORT_FAILED:
    case PrmsSyncOutcome.UNKNOWN:
      return {
        status: HttpStatus.SERVICE_UNAVAILABLE,
        description: PRMS_SYNC_HTTP_DESCRIPTIONS.transportOrRetryable,
      };
    default:
      return {
        status: HttpStatus.OK,
        description: PRMS_SYNC_HTTP_DESCRIPTIONS.accepted,
      };
  }
};

// @sdd-spec docs/specs/bilateral/prms-sync/sync-engine — T-13 / R-PRMS-001, R-PRMS-014, NFR-PRMS-004
@ApiTags('Result PRMS Sync')
@ApiBearerAuth()
@UseInterceptors(SetUpInterceptor)
@UseGuards(RolesGuard)
@Controller()
export class ResultPrmsSyncController {
  constructor(
    private readonly resultPrmsSyncService: ResultPrmsSyncService,
    private readonly statusReader: ResultPrmsSyncStatusReader,
    private readonly historyReader: PrmsSyncHistoryReader,
    private readonly resultsUtil: ResultsUtil,
  ) {}

  @Post()
  @GetResultVersion()
  @ApiOperation({
    summary: 'Send an Approved result to the PRMS Normalizer',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    type: PrmsSyncResponseDto,
    description: PRMS_SYNC_HTTP_DESCRIPTIONS.accepted,
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: PRMS_SYNC_HTTP_DESCRIPTIONS.notFound,
  })
  @ApiResponse({
    status: HttpStatus.CONFLICT,
    type: PrmsSyncResponseDto,
    description: PRMS_SYNC_HTTP_DESCRIPTIONS.conflict,
  })
  @ApiResponse({
    status: HttpStatus.UNPROCESSABLE_ENTITY,
    description: PRMS_SYNC_HTTP_DESCRIPTIONS.unprocessable,
  })
  @ApiResponse({
    status: HttpStatus.BAD_GATEWAY,
    description: PRMS_SYNC_HTTP_DESCRIPTIONS.rejectedByPrms,
  })
  @ApiResponse({
    status: HttpStatus.SERVICE_UNAVAILABLE,
    description: PRMS_SYNC_HTTP_DESCRIPTIONS.transportOrRetryable,
  })
  @ApiResponse({
    status: HttpStatus.FORBIDDEN,
    description:
      'Only a Center Admin or System Admin can send a result to PRMS manually',
  })
  // @akili-spec changes/prms-auto-sync R-PAS-005: manual sync is admin-only.
  @Roles(SecRolesEnum.CENTER_ADMIN, SecRolesEnum.SYSTEM_ADMIN)
  @ResultOwner()
  @UseGuards(RolesGuard, ResultOwnerGuard)
  async sync() {
    try {
      const data = await this.resultPrmsSyncService.sync(
        this.resultsUtil.resultId,
      );
      const { status, description } = syncHttp(data);
      return ResponseUtils.format({
        description,
        status,
        data,
      });
    } catch (error) {
      if (error instanceof PrmsSyncPersistedRefusalException) {
        return ResponseUtils.format({
          description: httpExceptionDescription(error),
          status: error.getStatus(),
          data: error.responseData,
        });
      }
      if (error instanceof PrmsSyncNoRowRefusalException) {
        const description = httpExceptionDescription(error);
        return ResponseUtils.format({
          description,
          status: error.getStatus(),
          data: noRowRefusalData(description, error.entryId),
        });
      }
      if (error instanceof HttpException) {
        const status = error.getStatus();
        const description = httpExceptionDescription(error);
        return ResponseUtils.format({
          description,
          status,
          ...(isNoRowRefusalStatus(status)
            ? { data: noRowRefusalData(description) }
            : {}),
        });
      }
      throw error;
    }
  }

  @Get()
  @GetResultVersion()
  @ApiOperation({
    summary: 'Read PRMS sync state and last attempt for a result',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    type: PrmsSyncStatusDto,
    description: PRMS_SYNC_HTTP_DESCRIPTIONS.statusFound,
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: PRMS_SYNC_HTTP_DESCRIPTIONS.notFound,
  })
  @ApiQuery({ name: 'pushYear', required: false })
  @Roles(
    SecRolesEnum.CONTRIBUTOR,
    SecRolesEnum.CENTER_ADMIN,
    SecRolesEnum.SYSTEM_ADMIN,
  )
  @ResultOwner()
  @UseGuards(RolesGuard, ResultOwnerGuard)
  async getStatus(@Query('pushYear') pushYear?: string) {
    try {
      const year = parsePushYear(pushYear);
      const data = await this.statusReader.getStatus(
        this.resultsUtil.resultId,
        year,
      );
      return ResponseUtils.format({
        description: PRMS_SYNC_HTTP_DESCRIPTIONS.statusFound,
        status: HttpStatus.OK,
        data,
      });
    } catch (error) {
      if (error instanceof HttpException) {
        return ResponseUtils.format({
          description: httpExceptionDescription(error),
          status: error.getStatus(),
        });
      }
      throw error;
    }
  }

  @Get('history')
  @GetResultVersion()
  @ApiOperation({
    summary: 'Read the PRMS synchronization history for a result',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    type: PrmsSyncHistoryDto,
    description: PRMS_SYNC_HISTORY_FOUND,
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: PRMS_SYNC_HTTP_DESCRIPTIONS.notFound,
  })
  @Roles(
    SecRolesEnum.CONTRIBUTOR,
    SecRolesEnum.CENTER_ADMIN,
    SecRolesEnum.SYSTEM_ADMIN,
  )
  @ResultOwner()
  @UseGuards(RolesGuard, ResultOwnerGuard)
  async getHistory() {
    try {
      const data = await this.historyReader.getHistory(
        this.resultsUtil.resultId,
      );
      return ResponseUtils.format({
        description: PRMS_SYNC_HISTORY_FOUND,
        status: HttpStatus.OK,
        data,
      });
    } catch (error) {
      if (error instanceof HttpException) {
        return ResponseUtils.format({
          description: httpExceptionDescription(error),
          status: error.getStatus(),
        });
      }
      throw error;
    }
  }
}
