// @akili-spec institutional-performance/kpi-reporting
import { ApiProperty } from '@nestjs/swagger';
import { KpiTargetMode } from '../../institutional-kpis/institutional-kpis.types';
import {
  KpiReportCapacity,
  KpiReportStatus,
  ReportYearState,
} from '../kpi-reporting.types';

/**
 * Response shapes of R0-R5 for Swagger (requirements 9). The envelope
 * `{ data, status, ... }` is not repeated: each `type` below is what `data`
 * holds. R6 has its own file (`dashboard-kpi.dto.ts`).
 *
 * `ReportContextDto` and `KpiReportDto` mirror `kpi-reporting.types.ts` field
 * for field; `report-swagger.dto.spec.ts` asserts mutual assignability. The
 * R1 and R2 documents are large and nested, so their rows, tiles and reports
 * are documented as objects whose fields are listed in the property
 * descriptions; their exact TypeScript shape is `ReportHome` / `KpiReportPage`.
 */

export class ReportUnitRefDto {
  @ApiProperty({ type: Number, description: 'Permanent org unit id' })
  id!: number;

  @ApiProperty({ type: String, nullable: true })
  acronym!: string | null;

  @ApiProperty({ type: String })
  name!: string;
}

export class ReportYearStateDto {
  @ApiProperty({ type: Number, example: 2026 })
  year!: number;

  @ApiProperty({
    type: String,
    enum: ['OPEN', 'CLOSED', 'NOT_OPEN'],
    description:
      'The reporting year follows the switch; earlier years are CLOSED; the next one is NOT_OPEN',
  })
  state!: ReportYearState;
}

/** R0 */
export class ReportContextDto {
  @ApiProperty({ type: Number, example: 2026 })
  reportingYear!: number;

  @ApiProperty({
    type: Boolean,
    description: 'The reporting switch (`KPI.REPORTING_OPEN`)',
  })
  open!: boolean;

  @ApiProperty({
    type: Number,
    description:
      'The one active portfolio whose range contains the reporting year',
  })
  portfolioId!: number;

  @ApiProperty({
    type: String,
    nullable: true,
    description:
      'Free-text deadline of that portfolio-year; null when none is saved',
  })
  deadline!: string | null;

  @ApiProperty({ type: [ReportYearStateDto] })
  years!: ReportYearStateDto[];

  @ApiProperty({
    type: [ReportUnitRefDto],
    description:
      'Units the caller directs or is delegate of in the reporting year; empty without a carnet',
  })
  myUnits!: ReportUnitRefDto[];

  @ApiProperty({
    type: Boolean,
    description: 'The caller holds ODS Admin or System Admin (write any unit)',
  })
  isEditor!: boolean;
}

/** R1 */
export class ReportHomeDto {
  @ApiProperty({ type: Number })
  year!: number;

  @ApiProperty({ type: String, nullable: true })
  deadline!: string | null;

  @ApiProperty({
    type: Number,
    nullable: true,
    description: 'Echo of the `unitId` query; null = all departments and units',
  })
  selectedUnitId!: number | null;

  @ApiProperty({
    type: Number,
    nullable: true,
    description:
      'Where the page opens when the caller picks nothing: the first unit of the caller; null for an editor',
  })
  defaultUnitId!: number | null;

  @ApiProperty({
    type: Object,
    description:
      'With a unit: { mode: "UNIT", unitId, submitted, total, draft, notStarted, left, lastUpdate }. Without: { mode: "ALL", departmentsFullyReported, kpisFullyReported, kpisReachingTarget }, each { done, total }',
  })
  tiles!: Record<string, unknown>;

  @ApiProperty({
    type: [Object],
    description:
      "Department selector: { id, acronym, name, isMine }, the caller's units first",
  })
  units!: Array<Record<string, unknown>>;

  @ApiProperty({
    type: [Object],
    description:
      'One row per published KPI-year: kpiYearId, kpiId, code, statement, area, dimension, indicator, unitOfMeasure, targetMode, targetValue, the calculator numbers (value, methodLine, percentOfTarget, targetSet, reachingTarget, submitted, total, partial, completenessChip, draft, notStarted), units[] (one status chip per contributing unit) and unitStatus',
  })
  rows!: Array<Record<string, unknown>>;
}

/** R2 */
export class KpiReportStructureUnitDto {
  @ApiProperty({ type: Number, description: 'Permanent org unit id' })
  id!: number;

  @ApiProperty({ type: String })
  name!: string;

  @ApiProperty({ type: String, nullable: true })
  acronym!: string | null;

  @ApiProperty({
    type: Number,
    nullable: true,
    description: "The parent unit in that year's version, else null",
  })
  parentId!: number | null;
}

export class KpiReportPageDto {
  @ApiProperty({ type: Number })
  kpiYearId!: number;

  @ApiProperty({ type: Number })
  kpiId!: number;

  @ApiProperty({ type: String, example: 'KPI-003' })
  code!: string;

  @ApiProperty({ type: Number })
  year!: number;

  @ApiProperty({ type: Number })
  portfolioId!: number;

  @ApiProperty({ type: String })
  statement!: string;

  @ApiProperty({
    type: String,
    nullable: true,
    description:
      'Null: the client shows "Calculation not defined yet in KPI setup."',
  })
  calculationMethod!: string | null;

  @ApiProperty({ type: Object, nullable: true })
  area!: Record<string, unknown> | null;

  @ApiProperty({ type: Object, nullable: true })
  dimension!: Record<string, unknown> | null;

  @ApiProperty({ type: Object })
  indicator!: Record<string, unknown>;

  @ApiProperty({
    type: Object,
    nullable: true,
    description:
      '{ id, code, label, metadata } with the typed metadata for the form',
  })
  unitOfMeasure!: Record<string, unknown> | null;

  @ApiProperty({
    type: Object,
    nullable: true,
    description: '{ code, label, lowerIsBetter }',
  })
  direction!: Record<string, unknown> | null;

  @ApiProperty({ type: [Object], description: '{ carnet, name }' })
  owners!: Array<Record<string, unknown>>;

  @ApiProperty({ type: [Object], description: '{ carnet, name }' })
  custodians!: Array<Record<string, unknown>>;

  @ApiProperty({ type: Number })
  contributingUnits!: number;

  @ApiProperty({ enum: KpiTargetMode, enumName: 'KpiTargetMode' })
  targetMode!: KpiTargetMode;

  @ApiProperty({
    type: Object,
    description:
      '{ target: { value, byUnit }, progress }: the target card (byUnit lists each unit target in By unit mode, null otherwise) and the calculator numbers of the KPI-year',
  })
  cards!: Record<string, unknown>;

  @ApiProperty({
    type: [Object],
    description:
      "One per contributing unit in KPI setup order: id, acronym, name, status, value, description, rowVersion (null = not started; send it back to R3), lastSavedAt, lastSavedBy, lastSavedCapacity, submittedAt, unitTarget and progress (By unit mode only), canEdit (a write right on this report: editor, or member of the unit, in the reporting year; the client combines it with R0 `open` and `status`), isMine, sharedContributions (the report's own stored entries { value, description, orgUnitIds }, in entry order, units ascending; [] without any), evidence (the report's evidence links { id, url, label } in the order added; `id` goes back in R3/R4 `keepEvidenceIds`; [] without any)",
  })
  reports!: Array<Record<string, unknown>>;

  @ApiProperty({
    type: Object,
    nullable: true,
    description:
      "{ id, acronym, name, contributes }: the `unitId` query, else the caller's first contributing unit",
  })
  selectedUnit!: Record<string, unknown> | null;

  @ApiProperty({
    type: [Object],
    description:
      "Shared with the selected unit: entries of OTHER units' reports (any status, Draft included) that name the selected unit or one of its sub-units in the KPI year's structure, as { fromUnit: { id, acronym, name }, status, value, description, date }. Never part of the selected unit's value. [] when no unit is selected or the KPI year is not joint-reporting.",
  })
  sharedWithMe!: Array<Record<string, unknown>>;

  @ApiProperty({
    type: Boolean,
    description: "The KPI year's joint-reporting flag.",
  })
  jointReporting!: boolean;

  @ApiProperty({
    type: [KpiReportStructureUnitDto],
    description:
      "The org units covering the KPI year's year (same covering-year rule as the sub-unit lookup), by unit id ascending, for the shared-with picker. [] unless the KPI year is joint-reporting.",
  })
  structure!: KpiReportStructureUnitDto[];
}

export class ReciprocalWarningDto {
  @ApiProperty({ type: Number, description: 'Permanent org unit id of X' })
  unitId!: number;

  @ApiProperty({ type: String, description: "X's acronym, else its name" })
  unitName!: string;

  @ApiProperty({ type: Number, description: "The value of X's entry" })
  value!: number;
}

/** R3, R4 and R5 */
export class KpiReportDto {
  @ApiProperty({ type: Number })
  id!: number;

  @ApiProperty({ type: Number })
  kpiYearId!: number;

  @ApiProperty({ type: Number, description: 'Permanent org unit id' })
  orgUnitId!: number;

  @ApiProperty({ enum: KpiReportStatus, enumName: 'KpiReportStatus' })
  status!: KpiReportStatus;

  @ApiProperty({ type: Number, nullable: true })
  value!: number | null;

  @ApiProperty({ type: String, nullable: true })
  description!: string | null;

  @ApiProperty({
    type: Number,
    description: 'Send it back as `rowVersion` on the next write',
  })
  rowVersion!: number;

  @ApiProperty({ type: Number, description: 'sec_users id' })
  lastSavedBy!: number;

  @ApiProperty({ type: Date })
  lastSavedAt!: Date;

  @ApiProperty({ enum: KpiReportCapacity, enumName: 'KpiReportCapacity' })
  lastSavedCapacity!: KpiReportCapacity;

  @ApiProperty({ type: Number, nullable: true })
  submittedBy!: number | null;

  @ApiProperty({ type: Date, nullable: true })
  submittedAt!: Date | null;

  @ApiProperty({
    type: [ReciprocalWarningDto],
    required: false,
    description:
      'R3 and R4 only: non-blocking warnings, one per entry of another unit (any status) that names this unit or a sub-unit; the save or submit succeeds regardless. Absent on R5.',
  })
  warnings?: ReciprocalWarningDto[];
}
