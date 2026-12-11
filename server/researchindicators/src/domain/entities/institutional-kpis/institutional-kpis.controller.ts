// @akili-spec institutional-performance/institutional-indicators
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Put,
  Query,
  UseFilters,
  UseGuards,
  UsePipes,
  ValidationPipe,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiBody,
  ApiConflictResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiCreatedResponse,
  ApiOperation,
  ApiParam,
  ApiQuery,
  ApiTags,
} from '@nestjs/swagger';
import { Roles } from '../../shared/decorators/roles.decorator';
import { SecRolesEnum } from '../../shared/enum/sec_role.enum';
import { HumanCredentialGuard } from '../../shared/guards/human-credential.guard';
import { RolesGuard } from '../../shared/guards/roles.guard';
import { ResponseUtils } from '../../shared/utils/response.utils';
import { CreateKpiDto } from './dto/create-kpi.dto';
import {
  CarryForwardKpiDto,
  DeleteKpiQueryDto,
  KpiHistoryQueryDto,
  KpiPortfolioQueryDto,
  KpiStatusChangeDto,
  KpiUnitsQueryDto,
  KpiYearIdParamDto,
  KpiYearListQueryDto,
  KpiYearQueryDto,
  ReportingDeadlineDto,
} from './dto/kpi-query.dto';
import {
  KpiCarryForwardDto,
  KpiChangeEntryDto,
  KpiContextDto,
  KpiDeadlineTextDto,
  KpiDeletedDto,
  KpiNextCodeDto,
  KpiUnitOptionDto,
  KpiYearDetailDto,
  KpiYearListDto,
} from './dto/kpi-swagger.dto';
import { UpdateKpiDto } from './dto/update-kpi.dto';
import { KpiYearStatus } from './institutional-kpis.types';
import { KpiExceptionFilter } from './kpi-exception.filter';
import { KpiReadService } from './kpi-read.service';
import { KpiWriteService } from './kpi-write.service';

// Institutional KPIs API (design §4, §8; R-KPI-023, NFR-KPI-003, NFR-KPI-005).
// Mounted at `/api/institutional-kpis`, unversioned (no `@Version`).
//
// Declaration order matters: every LITERAL route (`context`, `next-code`,
// `units`, `read`, `history`, `carry-forward`, `deadline`) is declared before
// `:kpiYearId`, otherwise `GET /context` is read as a KPI year id (JD-9).
//
// Admin reads (R) and every write (W): ODS_ADMIN or SYSTEM_ADMIN (SYSTEM_ADMIN
// also bypasses in RolesGuard). Center Admin and Technical Support are not in
// the list. Writes also carry HumanCredentialGuard: a machine token is 403 even
// when its responsible user is an admin. K11 (consumer read) declares NO
// `@Roles`: any authenticated user, machine tokens included.
// Errors: `KpiExceptionFilter` (lock conflict 1213/1205 -> 409, raw error -> fixed 500).
//
// No `SetUpInterceptor` on purpose: nothing in this module reads `PortfolioUtil` or
// `ResultsUtil`, and that interceptor runs BEFORE the ValidationPipe, so
// `?portfolioId=abc` reached `Number('abc')` in SQL and was a 500 instead of the
// 400 of design section 4 (observed red in the app-boot e2e, T-11 attempt 2).

const kpiPipe = new ValidationPipe({
  whitelist: true,
  forbidNonWhitelisted: true,
  transform: true,
});

const ADMIN_FORBIDDEN =
  'The caller lacks ODS Admin or System Admin. Center Admin, Technical Support and every other role are denied. System Admin bypasses the role list.';

const WRITE_FORBIDDEN =
  'The caller lacks ODS Admin or System Admin, or authenticated with a machine (app-secret) credential: writes need a signed-in user.';

const YEAR_READ_ONLY =
  'The year is before the reporting year (rule "year_read_only"): past years are read-only for every role, System Admin included. When the reporting year is unset nothing is locked.';

const VERSION_CONFLICT = `The row version is stale, or a business rule blocks the change (SMT cap, joint reporting seam, reports exist). A 409 with "Another change is in progress, try again" is a lock conflict and is safe to retry. ${YEAR_READ_ONLY}`;

@Controller()
@ApiTags('Institutional KPIs')
@ApiBearerAuth()
@UseGuards(RolesGuard)
@UseFilters(KpiExceptionFilter)
export class InstitutionalKpisController {
  constructor(
    private readonly read: KpiReadService,
    private readonly write: KpiWriteService,
  ) {}

  // K0
  @Get('context')
  @ApiOperation({
    summary: 'Portfolio year range with a KPI count per year',
    description:
      'Feeds the year selector: one row per portfolio year, count = KPI years of that year.',
  })
  @ApiQuery({ name: 'portfolioId', type: Number, required: true, example: 2 })
  @ApiOkResponse({ type: KpiContextDto })
  @ApiBadRequestResponse({ description: 'portfolioId is missing or invalid' })
  @ApiNotFoundResponse({ description: 'The portfolio does not exist' })
  @ApiForbiddenResponse({ description: ADMIN_FORBIDDEN })
  @Roles(SecRolesEnum.ODS_ADMIN, SecRolesEnum.SYSTEM_ADMIN)
  @UsePipes(kpiPipe)
  getContext(@Query() query: KpiPortfolioQueryDto) {
    return this.read.getContext(query.portfolioId).then((data) =>
      ResponseUtils.format({
        description: 'KPI context found',
        data,
        status: HttpStatus.OK,
      }),
    );
  }

  // K3 — literal, before `:kpiYearId`.
  @Get('next-code')
  @ApiOperation({
    summary: 'Preview of the next KPI Id',
    description:
      'A preview only: nothing is reserved. The server assigns the Id on save.',
  })
  @ApiQuery({ name: 'portfolioId', type: Number, required: true, example: 2 })
  @ApiOkResponse({ type: KpiNextCodeDto })
  @ApiBadRequestResponse({ description: 'portfolioId is missing or invalid' })
  @ApiNotFoundResponse({ description: 'The portfolio does not exist' })
  @ApiForbiddenResponse({ description: ADMIN_FORBIDDEN })
  @Roles(SecRolesEnum.ODS_ADMIN, SecRolesEnum.SYSTEM_ADMIN)
  @UsePipes(kpiPipe)
  getNextCode(@Query() query: KpiPortfolioQueryDto) {
    return this.read.getNextCode(query.portfolioId).then((data) =>
      ResponseUtils.format({
        description: 'Next KPI code found',
        data,
        status: HttpStatus.OK,
      }),
    );
  }

  // K10 — literal.
  @Get('units')
  @ApiOperation({
    summary: 'Organisational units of a year, for the unit picker',
    description:
      'A projection of the organisational structure year view: id, code, name, acronym, level and parent.',
  })
  @ApiQuery({ name: 'year', type: Number, required: true, example: 2026 })
  @ApiOkResponse({ type: KpiUnitOptionDto, isArray: true })
  @ApiBadRequestResponse({ description: 'year is missing or invalid' })
  @ApiForbiddenResponse({ description: ADMIN_FORBIDDEN })
  @Roles(SecRolesEnum.ODS_ADMIN, SecRolesEnum.SYSTEM_ADMIN)
  @UsePipes(kpiPipe)
  getUnits(@Query() query: KpiUnitsQueryDto) {
    return this.read.getUnits(query.year).then((data) =>
      ResponseUtils.format({
        description: 'KPI units found',
        data,
        status: HttpStatus.OK,
      }),
    );
  }

  // K11 — literal. Consumer read: NO @Roles (any authenticated caller).
  @Get('read')
  @ApiOperation({
    summary: 'Consumer read of the KPIs of one portfolio-year',
    description:
      'Open to any authenticated user or machine credential (R-KPI-021). People carry carnet, name, email and isActive only. A year with no KPIs is an empty array.',
  })
  @ApiQuery({ name: 'portfolioId', type: Number, required: true, example: 2 })
  @ApiQuery({ name: 'year', type: Number, required: true, example: 2026 })
  @ApiOkResponse({ type: KpiYearDetailDto, isArray: true })
  @ApiBadRequestResponse({
    description: 'A query field is invalid or the year is out of range',
  })
  @ApiNotFoundResponse({ description: 'The portfolio does not exist' })
  @UsePipes(kpiPipe)
  readYear(@Query() query: KpiYearQueryDto) {
    return this.read.readYear(query.portfolioId, query.year).then((data) =>
      ResponseUtils.format({
        description: 'KPIs found',
        data,
        status: HttpStatus.OK,
      }),
    );
  }

  // K8 — literal.
  @Get('history')
  @ApiOperation({
    summary: 'Change log of a portfolio-year, newest first',
    description:
      'Keyed by portfolio, year and an optional KPI identity id, so a KPI deleted in the year stays reachable.',
  })
  @ApiQuery({ name: 'portfolioId', type: Number, required: true, example: 2 })
  @ApiQuery({ name: 'year', type: Number, required: true, example: 2026 })
  @ApiQuery({
    name: 'kpiId',
    type: Number,
    required: false,
    description: 'KPI identity id (not the KPI year id)',
  })
  @ApiOkResponse({ type: KpiChangeEntryDto, isArray: true })
  @ApiBadRequestResponse({
    description: 'A query field is invalid or the year is out of range',
  })
  @ApiNotFoundResponse({ description: 'The portfolio does not exist' })
  @ApiForbiddenResponse({ description: ADMIN_FORBIDDEN })
  @Roles(SecRolesEnum.ODS_ADMIN, SecRolesEnum.SYSTEM_ADMIN)
  @UsePipes(kpiPipe)
  getHistory(@Query() query: KpiHistoryQueryDto) {
    return this.read
      .getHistory(query.portfolioId, query.year, query.kpiId)
      .then((data) =>
        ResponseUtils.format({
          description: 'KPI history found',
          data,
          status: HttpStatus.OK,
        }),
      );
  }

  // K1
  @Get()
  @ApiOperation({
    summary: 'KPI list of a portfolio-year with completeness and cards',
    description:
      'Rows, the three summary cards of the whole year, the reporting deadline and the SMT count per indicator.',
  })
  @ApiQuery({ name: 'portfolioId', type: Number, required: true, example: 2 })
  @ApiQuery({ name: 'year', type: Number, required: true, example: 2026 })
  @ApiQuery({
    name: 'status',
    enum: KpiYearStatus,
    required: false,
    description:
      'Only the rows with this status (R-RPT-001). The cards and the SMT count stay those of the whole year',
  })
  @ApiOkResponse({ type: KpiYearListDto })
  @ApiBadRequestResponse({
    description: 'A query field is invalid or the year is out of range',
  })
  @ApiNotFoundResponse({ description: 'The portfolio does not exist' })
  @ApiForbiddenResponse({ description: ADMIN_FORBIDDEN })
  @Roles(SecRolesEnum.ODS_ADMIN, SecRolesEnum.SYSTEM_ADMIN)
  @UsePipes(kpiPipe)
  getYearList(@Query() query: KpiYearListQueryDto) {
    return this.read
      .getYearList(query.portfolioId, query.year, query.status)
      .then((data) =>
        ResponseUtils.format({
          description: 'KPI list found',
          data,
          status: HttpStatus.OK,
        }),
      );
  }

  // K4
  @Post()
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary: 'Create a KPI year',
    description:
      'The server assigns the KPI Id. Targets are JSON numbers, |x| < 1e14, at most 4 decimals. An unknown body field (an id included) is 400. Returns the full KPI year.',
  })
  @ApiBody({ type: CreateKpiDto })
  @ApiCreatedResponse({ type: KpiYearDetailDto })
  @ApiBadRequestResponse({ description: 'Every invalid field, one error each' })
  @ApiConflictResponse({ description: VERSION_CONFLICT })
  @ApiForbiddenResponse({ description: WRITE_FORBIDDEN })
  @Roles(SecRolesEnum.ODS_ADMIN, SecRolesEnum.SYSTEM_ADMIN)
  @UseGuards(HumanCredentialGuard)
  @UsePipes(kpiPipe)
  create(@Body() dto: CreateKpiDto) {
    return this.write
      .create(dto)
      .then((result) => this.read.getDetail(result.kpiYearId))
      .then((data) =>
        ResponseUtils.format({
          description: 'KPI created',
          data,
          status: HttpStatus.CREATED,
        }),
      );
  }

  // K7 — literal.
  @Post('carry-forward')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Copy every KPI of a year to the next year',
    description:
      'Single transaction. Unit targets and the target value start empty; the previous target is the source target. 400 when fromYear is the last year or has no KPIs; 409 when the next year has no objectives or already has KPIs.',
  })
  @ApiBody({ type: CarryForwardKpiDto })
  @ApiOkResponse({ type: KpiCarryForwardDto })
  @ApiBadRequestResponse({
    description: 'Last year of the portfolio, or an empty source year',
  })
  @ApiConflictResponse({ description: VERSION_CONFLICT })
  @ApiNotFoundResponse({ description: 'The portfolio does not exist' })
  @ApiForbiddenResponse({ description: WRITE_FORBIDDEN })
  @Roles(SecRolesEnum.ODS_ADMIN, SecRolesEnum.SYSTEM_ADMIN)
  @UseGuards(HumanCredentialGuard)
  @UsePipes(kpiPipe)
  carryForward(@Body() dto: CarryForwardKpiDto) {
    return this.write
      .carryForward(dto.portfolioId, dto.fromYear)
      .then((result) =>
        ResponseUtils.format({
          description: 'KPIs carried forward',
          data: {
            copied: result.copied,
            withoutObjective: result.withoutObjective,
          },
          status: HttpStatus.OK,
        }),
      );
  }

  // K9 — literal.
  @Put('deadline')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Save or clear the reporting deadline of a portfolio-year',
    description:
      'text is required, at most 200 characters; an empty string clears the deadline. An absent or null text is 400. The response text is null when no deadline is saved.',
  })
  @ApiBody({ type: ReportingDeadlineDto })
  @ApiOkResponse({ type: KpiDeadlineTextDto })
  @ApiBadRequestResponse({
    description: 'text is missing, null or longer than 200 characters',
  })
  @ApiConflictResponse({ description: YEAR_READ_ONLY })
  @ApiNotFoundResponse({ description: 'The portfolio does not exist' })
  @ApiForbiddenResponse({ description: WRITE_FORBIDDEN })
  @Roles(SecRolesEnum.ODS_ADMIN, SecRolesEnum.SYSTEM_ADMIN)
  @UseGuards(HumanCredentialGuard)
  @UsePipes(kpiPipe)
  setDeadline(@Body() dto: ReportingDeadlineDto) {
    return this.write
      .setReportingDeadline(dto.portfolioId, dto.year, dto.text)
      .then((result) =>
        ResponseUtils.format({
          description: 'Reporting deadline saved',
          data: { text: result.reportingDeadline },
          status: HttpStatus.OK,
        }),
      );
  }

  // K2 — the parametrised routes come last.
  @Get(':kpiYearId')
  @ApiOperation({
    summary: 'One KPI year in full',
    description:
      'All fields, people, units, control-list values with metadata, previous target, completeness, row version, last update and the report counts.',
  })
  @ApiParam({ name: 'kpiYearId', type: Number, example: 14 })
  @ApiOkResponse({ type: KpiYearDetailDto })
  @ApiBadRequestResponse({ description: 'kpiYearId is not a positive integer' })
  @ApiNotFoundResponse({ description: 'The KPI year does not exist' })
  @ApiForbiddenResponse({ description: ADMIN_FORBIDDEN })
  @Roles(SecRolesEnum.ODS_ADMIN, SecRolesEnum.SYSTEM_ADMIN)
  @UsePipes(kpiPipe)
  getDetail(@Param() params: KpiYearIdParamDto) {
    return this.read.getDetail(params.kpiYearId).then((data) =>
      ResponseUtils.format({
        description: 'KPI found',
        data,
        status: HttpStatus.OK,
      }),
    );
  }

  // K5
  @Patch(':kpiYearId')
  @ApiOperation({
    summary: 'Update a KPI year',
    description:
      'rowVersion is required. An omitted field is unchanged; owners, custodians and units replace the set when present; an explicit null on a non-nullable field is 400. A request that changes nothing returns the KPI year unchanged, same version. A Published KPI year stays Published: an edit that would leave it incomplete is 409 with `missing`. Removing a contributing unit that has a Draft or Submitted report is 409 naming the unit and the status.',
  })
  @ApiParam({ name: 'kpiYearId', type: Number, example: 14 })
  @ApiBody({ type: UpdateKpiDto })
  @ApiOkResponse({ type: KpiYearDetailDto })
  @ApiBadRequestResponse({ description: 'Every invalid field, one error each' })
  @ApiNotFoundResponse({ description: 'The KPI year does not exist' })
  @ApiConflictResponse({ description: VERSION_CONFLICT })
  @ApiForbiddenResponse({ description: WRITE_FORBIDDEN })
  @Roles(SecRolesEnum.ODS_ADMIN, SecRolesEnum.SYSTEM_ADMIN)
  @UseGuards(HumanCredentialGuard)
  @UsePipes(kpiPipe)
  update(@Param() params: KpiYearIdParamDto, @Body() dto: UpdateKpiDto) {
    return this.write
      .update(params.kpiYearId, dto)
      .then((result) => this.read.getDetail(result.kpiYearId))
      .then((data) =>
        ResponseUtils.format({
          description: 'KPI updated',
          data,
          status: HttpStatus.OK,
        }),
      );
  }

  // K12
  @Post(':kpiYearId/publish')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Publish a KPI year (R-RPT-001)',
    description:
      'Only a complete KPI year can be published: 409 with `missing` (the labels of every missing item) otherwise, whatever the client sent. 409 when the row version is stale or the KPI year is already published. Writes a `publish` entry to the change log and returns the full KPI year.',
  })
  @ApiParam({ name: 'kpiYearId', type: Number, example: 14 })
  @ApiBody({ type: KpiStatusChangeDto })
  @ApiOkResponse({ type: KpiYearDetailDto })
  @ApiBadRequestResponse({ description: 'kpiYearId or rowVersion is invalid' })
  @ApiNotFoundResponse({ description: 'The KPI year does not exist' })
  @ApiConflictResponse({ description: VERSION_CONFLICT })
  @ApiForbiddenResponse({ description: WRITE_FORBIDDEN })
  @Roles(SecRolesEnum.ODS_ADMIN, SecRolesEnum.SYSTEM_ADMIN)
  @UseGuards(HumanCredentialGuard)
  @UsePipes(kpiPipe)
  publish(@Param() params: KpiYearIdParamDto, @Body() dto: KpiStatusChangeDto) {
    return this.write
      .publish(params.kpiYearId, dto.rowVersion)
      .then((result) => this.read.getDetail(result.kpiYearId))
      .then((data) =>
        ResponseUtils.format({
          description: 'KPI published',
          data,
          status: HttpStatus.OK,
        }),
      );
  }

  // K13
  @Post(':kpiYearId/unpublish')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Move a published KPI year back to draft (R-RPT-001)',
    description:
      'Only when no unit has a Draft or Submitted report for it: 409 naming the count otherwise, and nothing changes. 409 when the row version is stale or the KPI year is not published. Writes an `unpublish` entry to the change log and returns the full KPI year.',
  })
  @ApiParam({ name: 'kpiYearId', type: Number, example: 14 })
  @ApiBody({ type: KpiStatusChangeDto })
  @ApiOkResponse({ type: KpiYearDetailDto })
  @ApiBadRequestResponse({ description: 'kpiYearId or rowVersion is invalid' })
  @ApiNotFoundResponse({ description: 'The KPI year does not exist' })
  @ApiConflictResponse({ description: VERSION_CONFLICT })
  @ApiForbiddenResponse({ description: WRITE_FORBIDDEN })
  @Roles(SecRolesEnum.ODS_ADMIN, SecRolesEnum.SYSTEM_ADMIN)
  @UseGuards(HumanCredentialGuard)
  @UsePipes(kpiPipe)
  unpublish(
    @Param() params: KpiYearIdParamDto,
    @Body() dto: KpiStatusChangeDto,
  ) {
    return this.write
      .unpublish(params.kpiYearId, dto.rowVersion)
      .then((result) => this.read.getDetail(result.kpiYearId))
      .then((data) =>
        ResponseUtils.format({
          description: 'KPI moved back to draft',
          data,
          status: HttpStatus.OK,
        }),
      );
  }

  // K6
  @Delete(':kpiYearId')
  @ApiOperation({
    summary: 'Delete one KPI year',
    description:
      'Physical delete of the selected year after the snapshot is logged. Other years of the KPI are untouched and the Id is never reused. 409 when the row version is stale or reports exist.',
  })
  @ApiParam({ name: 'kpiYearId', type: Number, example: 14 })
  @ApiQuery({
    name: 'rowVersion',
    type: Number,
    required: true,
    description: 'The row version the client read',
  })
  @ApiOkResponse({ type: KpiDeletedDto })
  @ApiBadRequestResponse({ description: 'kpiYearId or rowVersion is invalid' })
  @ApiNotFoundResponse({ description: 'The KPI year does not exist' })
  @ApiConflictResponse({ description: VERSION_CONFLICT })
  @ApiForbiddenResponse({ description: WRITE_FORBIDDEN })
  @Roles(SecRolesEnum.ODS_ADMIN, SecRolesEnum.SYSTEM_ADMIN)
  @UseGuards(HumanCredentialGuard)
  @UsePipes(kpiPipe)
  remove(
    @Param() params: KpiYearIdParamDto,
    @Query() query: DeleteKpiQueryDto,
  ) {
    return this.write
      .delete(params.kpiYearId, query.rowVersion)
      .then((result) =>
        ResponseUtils.format({
          description: 'KPI deleted',
          data: { id: result.kpiYearId },
          status: HttpStatus.OK,
        }),
      );
  }
}
