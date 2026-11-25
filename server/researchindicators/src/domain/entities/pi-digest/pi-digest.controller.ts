// @akili-spec changes/pi-activity-digest/pi-digest-aggregation
import {
  BadRequestException,
  Controller,
  Get,
  HttpStatus,
  Query,
  UseGuards,
  UsePipes,
  ValidationPipe,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOkResponse,
  ApiOperation,
  ApiQuery,
  ApiTags,
} from '@nestjs/swagger';
import { Roles } from '../../shared/decorators/roles.decorator';
import { SecRolesEnum } from '../../shared/enum/sec_role.enum';
import { RolesGuard } from '../../shared/guards/roles.guard';
import { ResponseUtils } from '../../shared/utils/response.utils';
import { PiDigestPayloadDto } from './dto/pi-digest-payload.dto';
import { PiDigestPreviewQueryDto } from './dto/pi-digest-preview.query.dto';
import {
  defaultPeriod,
  PiDigestPeriodBounds,
  validatePeriod,
} from './period/pi-digest-period';
import { PiDigestService } from './pi-digest.service';

@ApiTags('PI Digest')
@ApiBearerAuth()
@Roles(SecRolesEnum.SYSTEM_ADMIN)
@UseGuards(RolesGuard)
@Controller()
export class PiDigestController {
  constructor(private readonly piDigestService: PiDigestService) {}

  @Get('preview')
  @ApiOperation({
    summary: 'Preview one PI activity digest',
    description:
      'Returns the digest payload for a PI carnet. Does not send email and does not write.',
  })
  @ApiQuery({
    name: 'carnet',
    required: true,
    type: String,
    description: 'Staff carnet of the PI whose digest to preview',
    example: 'C12345',
  })
  @ApiQuery({
    name: 'start',
    required: false,
    type: String,
    description:
      'Period start, ISO 8601 UTC. Must include a Z or numeric offset (offset-less values are rejected). Send with end, or omit both for the weekly default.',
    example: '2026-11-18T10:00:00.000Z',
  })
  @ApiQuery({
    name: 'end',
    required: false,
    type: String,
    description:
      'Period end, ISO 8601 UTC, exclusive. Must include a Z or numeric offset (offset-less values are rejected). Send with start, or omit both for the weekly default.',
    example: '2026-11-25T10:00:00.000Z',
  })
  @ApiOkResponse({ type: PiDigestPayloadDto })
  @UsePipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  )
  async preview(@Query() query: PiDigestPreviewQueryDto) {
    const data = await this.piDigestService.aggregateForPi(
      query.carnet,
      this.periodFrom(query),
    );
    return ResponseUtils.format({
      data,
      description: 'PI digest payload',
      status: HttpStatus.OK,
      errors: null,
    });
  }

  /**
   * `validatePeriod` throws a plain Error. The pipe already rejected an
   * empty string, so both bounds empty never reaches here as `''`.
   */
  private periodFrom(query: PiDigestPreviewQueryDto): PiDigestPeriodBounds {
    try {
      validatePeriod(query.start, query.end);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Invalid period';
      throw new BadRequestException(message);
    }
    if (query.start && query.end) {
      return {
        start: new Date(query.start),
        end: new Date(query.end),
      };
    }
    return defaultPeriod('weekly', new Date());
  }
}
