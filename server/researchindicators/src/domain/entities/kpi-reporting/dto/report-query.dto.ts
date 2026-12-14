// @akili-spec institutional-performance/kpi-reporting
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, Max, Min } from 'class-validator';

/**
 * Edge shapes of the reporting endpoints R0-R6 (design 4). The controller
 * applies a `whitelist` + `forbidNonWhitelisted` pipe, so an unknown query
 * field is a `400`. Path ids are validated here, before any service runs: a
 * non-integer or out-of-range id never reaches `capacityFor` (T-05 pointer).
 */

/** R6: the year to read. */
export class ReportYearQueryDto {
  @ApiProperty({ type: Number, example: 2026 })
  @Type(() => Number)
  @IsInt()
  @Min(2000)
  @Max(2100)
  year!: number;
}

/** R1: the year plus the optional unit filter. */
export class ReportHomeQueryDto extends ReportYearQueryDto {
  @ApiPropertyOptional({
    type: Number,
    example: 12,
    description:
      'Permanent org unit id. Absent = all departments and units. A unit that contributes to no KPI of the year gives an empty list',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  unitId?: number;
}

/** R2: the optional unit whose report is the form. */
export class ReportPageQueryDto {
  @ApiPropertyOptional({
    type: Number,
    example: 12,
    description:
      'Permanent org unit id. Absent = the first contributing unit the caller belongs to',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  unitId?: number;
}

/** R2, R3, R4 and R5 path id. */
export class ReportKpiYearParamDto {
  @ApiProperty({ type: Number, example: 14 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  kpiYearId!: number;
}

/** R3, R4 and R5 path ids. */
export class ReportUnitParamDto extends ReportKpiYearParamDto {
  @ApiProperty({
    type: Number,
    example: 12,
    description: 'Permanent org unit id',
  })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  orgUnitId!: number;
}
