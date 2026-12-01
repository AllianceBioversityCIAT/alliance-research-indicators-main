// @akili-spec institutional-performance/institutional-indicators
import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { KpiTargetMode } from '../institutional-kpis.types';
import { IsKpiTargetNumber } from './kpi-target-number.decorator';
import { KpiUnitDto } from './kpi-unit.dto';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

const trimEach = ({ value }: { value: unknown }) =>
  Array.isArray(value)
    ? value.map((item) => (typeof item === 'string' ? item.trim() : item))
    : value;

const ID_MAX_ITEMS = 200;

/**
 * Optional fields shared by K4 and K5. There is deliberately NO `id`, `code`,
 * `number`, `targetValue` sum or audit field: the pipe's `whitelist` +
 * `forbidNonWhitelisted` turns an Id in the body into `400` (R-KPI-005).
 * `null` clears an optional value on K5; an omitted property is unchanged.
 * `targetMode`, `jointReporting`, `owners`, `custodians` and `units` are NOT
 * nullable (`target_mode` is NOT NULL; a collection is replaced, not cleared
 * with `null`): an explicit `null` is `400` at the edge, never a later `500`.
 */
export class KpiFieldsDto {
  @ApiPropertyOptional({ type: Number, nullable: true })
  @IsOptional()
  @IsInt()
  @Min(1)
  objectiveId?: number | null;

  @ApiPropertyOptional({ type: Number, nullable: true })
  @IsOptional()
  @IsInt()
  @Min(1)
  unitValueId?: number | null;

  @ApiPropertyOptional({ type: Number, nullable: true })
  @IsOptional()
  @IsInt()
  @Min(1)
  directionValueId?: number | null;

  @ApiPropertyOptional({ type: Number, nullable: true })
  @IsOptional()
  @IsInt()
  @Min(1)
  frequencyValueId?: number | null;

  @ApiPropertyOptional({ type: Number, nullable: true })
  @IsOptional()
  @IsInt()
  @Min(1)
  levelValueId?: number | null;

  @ApiPropertyOptional({ type: String, nullable: true, maxLength: 100 })
  @Transform(trim)
  @IsOptional()
  @IsString()
  @MaxLength(100)
  baseline?: string | null;

  @ApiPropertyOptional({
    type: Number,
    nullable: true,
    description: 'Ignored in BY_UNIT mode: the server stores the unit sum',
  })
  @IsOptional()
  @IsKpiTargetNumber()
  targetValue?: number | null;

  @ApiPropertyOptional({ enum: KpiTargetMode })
  @ValidateIf((_, value) => value !== undefined)
  @IsIn(Object.values(KpiTargetMode))
  targetMode?: KpiTargetMode;

  @ApiPropertyOptional({ type: Boolean, nullable: true })
  @IsOptional()
  @IsBoolean()
  presentToSmt?: boolean | null;

  @ApiPropertyOptional({ type: Boolean })
  @ValidateIf((_, value) => value !== undefined)
  @IsBoolean()
  jointReporting?: boolean;

  @ApiPropertyOptional({ type: String, nullable: true, maxLength: 500 })
  @Transform(trim)
  @IsOptional()
  @IsString()
  @MaxLength(500)
  dataSource?: string | null;

  @ApiPropertyOptional({ type: String, nullable: true, maxLength: 500 })
  @Transform(trim)
  @IsOptional()
  @IsString()
  @MaxLength(500)
  evidence?: string | null;

  @ApiPropertyOptional({ type: String, nullable: true, maxLength: 2000 })
  @Transform(trim)
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  calculationMethod?: string | null;

  @ApiPropertyOptional({ type: String, nullable: true, maxLength: 2000 })
  @Transform(trim)
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  comments?: string | null;

  @ApiPropertyOptional({
    type: [String],
    description:
      'Owner carnets in position order; replaces the set when present',
  })
  @Transform(trimEach)
  @ValidateIf((_, value) => value !== undefined)
  @IsArray()
  @ArrayMaxSize(ID_MAX_ITEMS)
  @IsString({ each: true })
  @IsNotEmpty({ each: true })
  @MaxLength(10, { each: true })
  owners?: string[];

  @ApiPropertyOptional({
    type: [String],
    description:
      'Custodian carnets in position order; replaces the set when present',
  })
  @Transform(trimEach)
  @ValidateIf((_, value) => value !== undefined)
  @IsArray()
  @ArrayMaxSize(ID_MAX_ITEMS)
  @IsString({ each: true })
  @IsNotEmpty({ each: true })
  @MaxLength(10, { each: true })
  custodians?: string[];

  @ApiPropertyOptional({
    type: [KpiUnitDto],
    description:
      'Contributing units in position order; replaces the set when present',
  })
  @ValidateIf((_, value) => value !== undefined)
  @IsArray()
  @ArrayMaxSize(ID_MAX_ITEMS)
  @ValidateNested({ each: true })
  @Type(() => KpiUnitDto)
  units?: KpiUnitDto[];
}
