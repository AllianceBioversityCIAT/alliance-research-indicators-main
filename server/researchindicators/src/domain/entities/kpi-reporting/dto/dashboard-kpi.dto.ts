// @akili-spec institutional-performance/kpi-reporting
import { ApiProperty } from '@nestjs/swagger';
import { KpiTargetMode } from '../../institutional-kpis/institutional-kpis.types';
import { ReportChipStatus } from '../kpi-reporting.types';

/**
 * Swagger shape of one element of R6 (`GET /read?year`, R-RPT-018, B-20). It
 * mirrors `DashboardKpi` in `kpi-reporting.types.ts` field for field;
 * `dashboard-kpi.dto.spec.ts` asserts mutual assignability, so a field added
 * to one and not the other stops compiling. The envelope is not repeated: the
 * array of this class is what `data` holds.
 */

export class DashboardNamedRefDto {
  @ApiProperty({ type: Number })
  id!: number;

  @ApiProperty({ type: String, example: 'A1' })
  code!: string;

  @ApiProperty({ type: String })
  name!: string;
}

export class DashboardObjectiveDto {
  @ApiProperty({ type: Number })
  id!: number;

  @ApiProperty({ type: String })
  code!: string;

  @ApiProperty({ type: String })
  statement!: string;
}

export class DashboardLevelDto {
  @ApiProperty({ type: String })
  code!: string;

  @ApiProperty({ type: String })
  label!: string;
}

export class DashboardDirectionDto {
  @ApiProperty({ type: String })
  code!: string;

  @ApiProperty({ type: String })
  label!: string;

  @ApiProperty({
    type: Boolean,
    description:
      'The `lower_is_better` attribute: % of target is target / value',
  })
  lowerIsBetter!: boolean;
}

export class DashboardUnitOfMeasureDto {
  @ApiProperty({ type: String })
  code!: string;

  @ApiProperty({ type: String })
  label!: string;

  @ApiProperty({
    type: String,
    enum: ['SUM', 'AVERAGE', 'ALL_YES'],
    description: 'The `aggregation` attribute of the unit of measure',
  })
  aggregation!: string;
}

export class DashboardKpiUnitDto {
  @ApiProperty({ type: Number, description: 'Permanent org unit id' })
  id!: number;

  @ApiProperty({ type: String, nullable: true })
  acronym!: string | null;

  @ApiProperty({ type: String })
  name!: string;

  @ApiProperty({ enum: ReportChipStatus, enumName: 'ReportChipStatus' })
  status!: ReportChipStatus;

  @ApiProperty({
    type: Number,
    nullable: true,
    description:
      'The submitted value; null for a Draft or Not started unit (drafts never reach the dashboard read)',
  })
  value!: number | null;

  @ApiProperty({ type: Number, nullable: true })
  unitTarget!: number | null;

  @ApiProperty({
    type: Number,
    nullable: true,
    description:
      'Unit progress from SUBMITTED values; null outside By unit mode',
  })
  progressPercent!: number | null;
}

export class DashboardKpiDto {
  @ApiProperty({ type: Number })
  kpiYearId!: number;

  @ApiProperty({ type: Number })
  kpiId!: number;

  @ApiProperty({ type: String, example: 'KPI-003' })
  code!: string;

  @ApiProperty({ type: Number, example: 2026 })
  year!: number;

  @ApiProperty({ type: Number })
  portfolioId!: number;

  @ApiProperty({ type: String })
  statement!: string;

  @ApiProperty({ type: DashboardNamedRefDto, nullable: true })
  area!: DashboardNamedRefDto | null;

  @ApiProperty({ type: DashboardNamedRefDto, nullable: true })
  dimension!: DashboardNamedRefDto | null;

  @ApiProperty({ type: DashboardNamedRefDto })
  indicator!: DashboardNamedRefDto;

  @ApiProperty({ type: DashboardObjectiveDto, nullable: true })
  objective!: DashboardObjectiveDto | null;

  @ApiProperty({ type: DashboardLevelDto, nullable: true })
  level!: DashboardLevelDto | null;

  @ApiProperty({ type: Boolean, nullable: true })
  presentToSmt!: boolean | null;

  @ApiProperty({ type: DashboardDirectionDto, nullable: true })
  direction!: DashboardDirectionDto | null;

  @ApiProperty({ type: DashboardUnitOfMeasureDto, nullable: true })
  unitOfMeasure!: DashboardUnitOfMeasureDto | null;

  @ApiProperty({ enum: KpiTargetMode, enumName: 'KpiTargetMode' })
  targetMode!: KpiTargetMode;

  @ApiProperty({ type: Number, nullable: true })
  targetValue!: number | null;

  @ApiProperty({
    type: Number,
    nullable: true,
    description:
      'From SUBMITTED reports only (R-RPT-010); null when nothing is submitted',
  })
  value!: number | null;

  @ApiProperty({ type: String, example: 'Sum of submitted' })
  methodLine!: string;

  @ApiProperty({
    type: Number,
    nullable: true,
    description: 'Whole number capped at 100; null when no target or no value',
  })
  percentOfTarget!: number | null;

  @ApiProperty({ type: Boolean })
  targetSet!: boolean;

  @ApiProperty({ type: Boolean })
  reachingTarget!: boolean;

  @ApiProperty({ type: Number })
  submitted!: number;

  @ApiProperty({ type: Number })
  total!: number;

  @ApiProperty({ type: Boolean })
  partial!: boolean;

  @ApiProperty({ type: String, example: 'Partial · 1 of 3 submitted' })
  completenessChip!: string;

  @ApiProperty({ type: Number })
  draft!: number;

  @ApiProperty({ type: Number })
  notStarted!: number;

  @ApiProperty({ type: [DashboardKpiUnitDto] })
  units!: DashboardKpiUnitDto[];
}
