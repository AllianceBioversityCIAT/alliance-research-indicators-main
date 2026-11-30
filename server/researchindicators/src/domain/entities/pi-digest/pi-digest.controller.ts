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
  ApiExtraModels,
  ApiOkResponse,
  ApiOperation,
  ApiQuery,
  ApiTags,
  getSchemaPath,
} from '@nestjs/swagger';
import { Roles } from '../../shared/decorators/roles.decorator';
import { SecRolesEnum } from '../../shared/enum/sec_role.enum';
import { RolesGuard } from '../../shared/guards/roles.guard';
import { ResponseUtils } from '../../shared/utils/response.utils';
import { PiDigestEmailDto } from './dto/pi-digest-email.dto';
import { PiDigestPayloadDto } from './dto/pi-digest-payload.dto';
import { PiDigestPreviewQueryDto } from './dto/pi-digest-preview.query.dto';
import { PiDigestEmailRenderer } from './email/pi-digest-email.renderer';
import {
  defaultPeriod,
  PiDigestPeriodBounds,
  validatePeriod,
} from './period/pi-digest-period';
import { PiDigestService } from './pi-digest.service';

@ApiTags('PI Digest')
@ApiBearerAuth()
@ApiExtraModels(PiDigestPayloadDto, PiDigestEmailDto)
@Roles(SecRolesEnum.SYSTEM_ADMIN)
@UseGuards(RolesGuard)
@Controller()
export class PiDigestController {
  constructor(
    private readonly piDigestService: PiDigestService,
    private readonly piDigestEmailRenderer: PiDigestEmailRenderer,
  ) {}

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
  @ApiQuery({
    name: 'format',
    required: false,
    enum: ['json', 'html'],
    description:
      'json (default) returns the digest payload. html returns the email subject and HTML inside the same envelope. Any other value is rejected.',
    example: 'html',
  })
  @ApiOkResponse({
    description:
      'format json or omitted returns the digest payload. format=html returns { subject, html } inside the same envelope.',
    schema: {
      oneOf: [
        { $ref: getSchemaPath(PiDigestPayloadDto) },
        { $ref: getSchemaPath(PiDigestEmailDto) },
      ],
    },
  })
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
    if (query.format === 'html') {
      const email = await this.piDigestEmailRenderer.render(data);
      return ResponseUtils.format({
        data: email,
        description: 'PI digest email preview',
        status: HttpStatus.OK,
        errors: null,
      });
    }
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
