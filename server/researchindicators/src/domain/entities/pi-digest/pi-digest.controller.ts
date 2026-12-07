// @akili-spec changes/pi-activity-digest/pi-digest-aggregation
import {
  BadRequestException,
  Controller,
  Body,
  Get,
  HttpStatus,
  Post,
  Query,
  UseGuards,
  UsePipes,
  ValidationPipe,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiBody,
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
import { PiDigestManualSendDto } from './dto/pi-digest-manual-send.dto';
import { PiDigestEmailDto } from './dto/pi-digest-email.dto';
import { PiDigestPayloadDto } from './dto/pi-digest-payload.dto';
import { PiDigestPreviewQueryDto } from './dto/pi-digest-preview.query.dto';
import { PiDigestEmailRenderer } from './email/pi-digest-email.renderer';
import {
  defaultPeriod,
  PiDigestPeriodBounds,
  validatePeriod,
} from './period/pi-digest-period';
import { PiDigestManualSendService } from './delivery/pi-digest-manual-send.service';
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
    private readonly piDigestManualSendService: PiDigestManualSendService,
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

  @Post('send')
  @ApiOperation({
    summary: 'Send the digest of one PI now',
    description:
      'Sends the digest of the PI named by carnet, without waiting for the slot. The period is the last 7 days (weekly) or 14 days (biweekly), from the configured FREQUENCY. Works whether ENABLED is true or false. Writes nothing to the run table or the delivery log. Outside Prod, when a test address is configured the email goes only to it, with an empty CC; with none configured it goes to the real recipients (the non-Prod mail environment has a mediator).',
  })
  @ApiBody({ type: PiDigestManualSendDto })
  @ApiOkResponse({
    description:
      'The send was confirmed. Returns carnet, environment, frequency, period (ISO UTC), subject and the actual to and cc. 400 invalid carnet or FREQUENCY, 404 not a PI, 422 PI without email, 502 send not confirmed.',
  })
  @UsePipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  )
  async send(@Body() body: PiDigestManualSendDto) {
    const data = await this.piDigestManualSendService.send(body.carnet);
    return ResponseUtils.format({
      data,
      description: 'PI digest sent',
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
