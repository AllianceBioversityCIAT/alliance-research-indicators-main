// @akili-spec institutional-performance/institutional-indicators
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsInt, IsOptional, Min } from 'class-validator';
import { IsKpiTargetNumber } from './kpi-target-number.decorator';

/** One contributing unit of a KPI year, in position order (R-KPI-012). */
export class KpiUnitDto {
  @ApiProperty({ type: Number, example: 12 })
  @IsInt()
  @Min(1)
  orgUnitId!: number;

  @ApiPropertyOptional({
    type: Number,
    nullable: true,
    description: 'Only meaningful in BY_UNIT mode; ignored otherwise',
  })
  @IsOptional()
  @IsKpiTargetNumber()
  unitTarget?: number | null;
}
