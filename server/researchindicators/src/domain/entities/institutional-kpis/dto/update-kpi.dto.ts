// @akili-spec institutional-performance/institutional-indicators
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsInt,
  IsNotEmpty,
  ValidateIf,
  IsString,
  MaxLength,
  Min,
} from 'class-validator';
import { KpiFieldsDto } from './kpi-fields.dto';

/**
 * K5 body (R-KPI-015): the row version read, plus any fields to change. An
 * omitted field is unchanged; a changed `indicatorElementId` moves the KPI for
 * this year only (R-KPI-007).
 */
export class UpdateKpiDto extends KpiFieldsDto {
  @ApiProperty({ type: Number, description: 'The row version the client read' })
  @IsInt()
  @Min(1)
  rowVersion!: number;

  @ApiPropertyOptional({ type: Number })
  @ValidateIf((_, value) => value !== undefined)
  @IsInt()
  @Min(1)
  indicatorElementId?: number;

  @ApiPropertyOptional({ type: String, maxLength: 500 })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @ValidateIf((_, value) => value !== undefined)
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  statement?: string;
}
