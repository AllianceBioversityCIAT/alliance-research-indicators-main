// @akili-spec institutional-performance/kpi-reporting
import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Put,
  Query,
  Req,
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
  ApiOperation,
  ApiParam,
  ApiQuery,
  ApiTags,
} from '@nestjs/swagger';
import { RequestWithUser } from '../../shared/global-dto/request-with-user.dto';
import { HumanCredentialGuard } from '../../shared/guards/human-credential.guard';
import { RolesGuard } from '../../shared/guards/roles.guard';
import { ResponseUtils } from '../../shared/utils/response.utils';
import { KpiExceptionFilter } from '../institutional-kpis/kpi-exception.filter';
import { DashboardKpiDto } from './dto/dashboard-kpi.dto';
import { ReopenReportDto } from './dto/reopen-report.dto';
import {
  ReportHomeQueryDto,
  ReportKpiYearParamDto,
  ReportPageQueryDto,
  ReportUnitParamDto,
  ReportYearQueryDto,
} from './dto/report-query.dto';
import {
  KpiReportDto,
  KpiReportPageDto,
  ReportContextDto,
  ReportHomeDto,
} from './dto/report-swagger.dto';
import { SaveReportDto } from './dto/save-report.dto';
import { ReportReadService } from './report-read.service';
import { ReportWriteService } from './report-write.service';

// KPI reporting API (design 4, 6, 9; R-RPT-004, NFR-RPT-002).
// Mounted at `/api/kpi-reporting`, unversioned (no `@Version`).
//
// Declaration order matters: the LITERAL routes `context` and `read` are
// declared before `:kpiYearId`, otherwise `GET /read` is read as a KPI year id
// (child 4 JD-9). `GET /` (R1) has no segment to clash with.
//
// Authorization is NOT `@Roles`: reads (R0, R1, R2, R6) are open to any
// authenticated caller, machine credentials included (D-9), and the writes
// (R3, R4, R5) are decided by `ReportingAccessService` inside the write
// pipeline (design 6: ODS Admin / System Admin write any unit; a director or
// delegate writes their own unit; everyone else is 403). What the controller
// adds on every write is `HumanCredentialGuard`: a machine token carries the
// roles of its responsible user, so without it a machine credential owned by
// an ODS Admin would write as `Admin` (T-05 pointer, NFR-RPT-002).
// `RolesGuard` stays on the class for its `!user` check on handlers that
// declare `@Roles`; none here does.
//
// The caller is `request.user`, the EFFECTIVE identity (the target while an
// admin simulates a profile), passed as a parameter to the services.
// Errors: `KpiExceptionFilter` (lock conflict 1213/1205 -> retryable 409, raw
// error -> fixed 500) is the one child 4 uses (B-15, JD-W3).
//
// No `SetUpInterceptor` on purpose, as child 4's controller: nothing here reads
// `PortfolioUtil` or `ResultsUtil`, and that interceptor runs BEFORE the
// ValidationPipe, so a malformed query would be a 500 instead of a 400.

const reportingPipe = new ValidationPipe({
  whitelist: true,
  forbidNonWhitelisted: true,
  transform: true,
});

const WRITE_FORBIDDEN =
  'The caller is not an ODS Admin or System Admin and is not a director or delegate of the unit, the unit does not contribute to the KPI year, or the request used a machine (app-secret) credential: writes need a signed-in user.';

const WRITE_CONFLICT =
  'The report version is stale (the error names who saved last and when, as `changedBy` and `changedAt`), the KPI year is not published or is not of the reporting year, reporting is closed (units only; an ODS Admin or System Admin still writes), or the state does not allow the action (a submitted report is not edited by a unit; only a submitted report is reopened). A 409 "Another change is in progress, try again" is a lock conflict and is safe to retry.';

@Controller()
@ApiTags('KPI reporting')
@ApiBearerAuth()
@UseGuards(RolesGuard)
@UseFilters(KpiExceptionFilter)
export class KpiReportingController {
  constructor(
    private readonly read: ReportReadService,
    private readonly write: ReportWriteService,
  ) {}

  // R0 - literal, before `:kpiYearId`.
  @Get('context')
  @ApiOperation({
    summary: "Reporting year, switch, deadline and the caller's units",
    description:
      'Feeds the year strip, the "Reporting is closed" banner and the "my department" badge. The portfolio is the one active portfolio whose range contains the reporting year: 409 when the reporting year is unset, when no portfolio covers it, or when several do. Open to any authenticated user or machine credential.',
  })
  @ApiOkResponse({ type: ReportContextDto })
  @ApiConflictResponse({
    description:
      'The reporting year is not set, or no portfolio (or more than one) covers it',
  })
  getContext(@Req() request: RequestWithUser) {
    return this.read.context(request.user).then((data) =>
      ResponseUtils.format({
        description: 'KPI reporting context found',
        data,
        status: HttpStatus.OK,
      }),
    );
  }

  // R6 - literal, before `:kpiYearId`.
  @Get('read')
  @ApiOperation({
    summary: 'Consumer read of the reported KPIs of one year (dashboard)',
    description:
      'One element per published KPI year of the year, with the same numbers the pages show (R-RPT-010 AC.3). Only SUBMITTED reports count; drafts never appear. `[]` when the year has no published KPI. `units[].unitTarget` is returned in every target mode (R2 nulls it outside By unit mode). Open to any authenticated user or machine credential.',
  })
  @ApiQuery({ name: 'year', type: Number, required: true, example: 2026 })
  @ApiOkResponse({ type: DashboardKpiDto, isArray: true })
  @ApiBadRequestResponse({
    description: 'year is missing, invalid or out of range',
  })
  @ApiConflictResponse({
    description:
      'The reporting year is not set, or no portfolio (or more than one) covers it',
  })
  @UsePipes(reportingPipe)
  readDashboard(@Query() query: ReportYearQueryDto) {
    return this.read.dashboardRead(query.year).then((data) =>
      ResponseUtils.format({
        description: 'KPI reports found',
        data,
        status: HttpStatus.OK,
      }),
    );
  }

  // R1
  @Get()
  @ApiOperation({
    summary: 'Home of a year: tiles, department selector and one row per KPI',
    description:
      "Published KPI years only. Each row carries one status chip per contributing unit and the calculator numbers. Filters and sorting are the client's. Open to any authenticated user or machine credential.",
  })
  @ApiQuery({ name: 'year', type: Number, required: true, example: 2026 })
  @ApiQuery({
    name: 'unitId',
    type: Number,
    required: false,
    description: 'Permanent org unit id; absent = all departments and units',
  })
  @ApiOkResponse({ type: ReportHomeDto })
  @ApiBadRequestResponse({
    description: 'year or unitId is missing, invalid or out of range',
  })
  @ApiConflictResponse({
    description:
      'The reporting year is not set, or no portfolio (or more than one) covers it',
  })
  @UsePipes(reportingPipe)
  getHome(@Req() request: RequestWithUser, @Query() query: ReportHomeQueryDto) {
    return this.read.home(request.user, query.year, query.unitId).then((data) =>
      ResponseUtils.format({
        description: 'KPI reporting home found',
        data,
        status: HttpStatus.OK,
      }),
    );
  }

  // R2 - the parametrised routes come last.
  @Get(':kpiYearId')
  @ApiOperation({
    summary: 'One KPI year with the report of every contributing unit',
    description:
      'Header, cards and `reports[]` with `canEdit` and `rowVersion` per unit. A Draft KPI year is 404, as an unknown id: reads hide it. Open to any authenticated user or machine credential.',
  })
  @ApiParam({ name: 'kpiYearId', type: Number, example: 14 })
  @ApiQuery({
    name: 'unitId',
    type: Number,
    required: false,
    description:
      'Permanent org unit id whose report is the form; absent = the first contributing unit the caller belongs to',
  })
  @ApiOkResponse({ type: KpiReportPageDto })
  @ApiBadRequestResponse({
    description: 'kpiYearId or unitId is not a positive integer',
  })
  @ApiNotFoundResponse({
    description: 'The KPI year does not exist, or it is not published',
  })
  @UsePipes(reportingPipe)
  getPage(
    @Req() request: RequestWithUser,
    @Param() params: ReportKpiYearParamDto,
    @Query() query: ReportPageQueryDto,
  ) {
    return this.read
      .page(request.user, params.kpiYearId, query.unitId)
      .then((data) =>
        ResponseUtils.format({
          description: 'KPI report page found',
          data,
          status: HttpStatus.OK,
        }),
      );
  }

  // R3
  @Put(':kpiYearId/units/:orgUnitId')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: "Save a unit's report (draft, or changes by an ODS editor)",
    description:
      'One endpoint for Save draft and Save changes. `rowVersion` is the version the client read, or null for "I expect no report yet". An omitted `value` or `description` is unchanged; null clears it. A unit member cannot write a submitted report (409); an ODS Admin or System Admin can, and the report stays Submitted: the submit rules re-run and an edit that leaves it incomplete is 400 with `missing`. The caller\'s capacity is the unit acronym, or Admin for an editor. Machine credentials are 403.',
  })
  @ApiParam({ name: 'kpiYearId', type: Number, example: 14 })
  @ApiParam({
    name: 'orgUnitId',
    type: Number,
    example: 12,
    description: 'Permanent org unit id',
  })
  @ApiBody({ type: SaveReportDto })
  @ApiOkResponse({ type: KpiReportDto })
  @ApiBadRequestResponse({
    description:
      'Every invalid field, one error each; or `missing` on a submitted report left incomplete',
  })
  @ApiNotFoundResponse({ description: 'The KPI year does not exist' })
  @ApiConflictResponse({ description: WRITE_CONFLICT })
  @ApiForbiddenResponse({ description: WRITE_FORBIDDEN })
  @UseGuards(HumanCredentialGuard)
  @UsePipes(reportingPipe)
  save(
    @Req() request: RequestWithUser,
    @Param() params: ReportUnitParamDto,
    @Body() dto: SaveReportDto,
  ) {
    return this.write
      .save(request.user, params.kpiYearId, params.orgUnitId, dto)
      .then((data) =>
        ResponseUtils.format({
          description: 'KPI report saved',
          data,
          status: HttpStatus.OK,
        }),
      );
  }

  // R4
  @Post(':kpiYearId/units/:orgUnitId/submit')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: "Submit a unit's report",
    description:
      'Same body as R3: the changes are saved and the report is submitted in one transaction. 400 with `missing` (value, description) when a submit rule fails; nothing changes. Machine credentials are 403.',
  })
  @ApiParam({ name: 'kpiYearId', type: Number, example: 14 })
  @ApiParam({
    name: 'orgUnitId',
    type: Number,
    example: 12,
    description: 'Permanent org unit id',
  })
  @ApiBody({ type: SaveReportDto })
  @ApiOkResponse({ type: KpiReportDto })
  @ApiBadRequestResponse({
    description:
      'Invalid fields, or `{ missing: [...] }` listing what the submit needs',
  })
  @ApiNotFoundResponse({ description: 'The KPI year does not exist' })
  @ApiConflictResponse({ description: WRITE_CONFLICT })
  @ApiForbiddenResponse({ description: WRITE_FORBIDDEN })
  @UseGuards(HumanCredentialGuard)
  @UsePipes(reportingPipe)
  submit(
    @Req() request: RequestWithUser,
    @Param() params: ReportUnitParamDto,
    @Body() dto: SaveReportDto,
  ) {
    return this.write
      .submit(request.user, params.kpiYearId, params.orgUnitId, dto)
      .then((data) =>
        ResponseUtils.format({
          description: 'KPI report submitted',
          data,
          status: HttpStatus.OK,
        }),
      );
  }

  // R5
  @Post(':kpiYearId/units/:orgUnitId/reopen')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Reopen a submitted report',
    description:
      'Moves a Submitted report back to Draft. 409 when the report is not Submitted or the version is stale. Machine credentials are 403.',
  })
  @ApiParam({ name: 'kpiYearId', type: Number, example: 14 })
  @ApiParam({
    name: 'orgUnitId',
    type: Number,
    example: 12,
    description: 'Permanent org unit id',
  })
  @ApiBody({ type: ReopenReportDto })
  @ApiOkResponse({ type: KpiReportDto })
  @ApiBadRequestResponse({ description: 'rowVersion is missing or invalid' })
  @ApiNotFoundResponse({ description: 'The KPI year does not exist' })
  @ApiConflictResponse({ description: WRITE_CONFLICT })
  @ApiForbiddenResponse({ description: WRITE_FORBIDDEN })
  @UseGuards(HumanCredentialGuard)
  @UsePipes(reportingPipe)
  reopen(
    @Req() request: RequestWithUser,
    @Param() params: ReportUnitParamDto,
    @Body() dto: ReopenReportDto,
  ) {
    return this.write
      .reopen(request.user, params.kpiYearId, params.orgUnitId, dto)
      .then((data) =>
        ResponseUtils.format({
          description: 'KPI report reopened',
          data,
          status: HttpStatus.OK,
        }),
      );
  }
}
