// @akili-spec institutional-performance/institutional-indicators
import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsInt,
  IsNotEmpty,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { KpiFieldsDto } from './kpi-fields.dto';

/**
 * K4 body (R-KPI-006): indicator and statement are the only required fields.
 * The year of a KPI is fixed here; K5 cannot change it.
 */
export class CreateKpiDto extends KpiFieldsDto {
  @ApiProperty({ type: Number, example: 2 })
  @IsInt()
  @Min(1)
  portfolioId!: number;

  @ApiProperty({ type: Number, example: 2026 })
  @IsInt()
  @Min(2000)
  @Max(2100)
  year!: number;

  @ApiProperty({
    type: Number,
    description: 'Indicator-level framework element',
  })
  @IsInt()
  @Min(1)
  indicatorElementId!: number;

  @ApiProperty({ type: String, maxLength: 500 })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  statement!: string;
}
