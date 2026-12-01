import { ApiPropertyOptional } from '@nestjs/swagger';
import {
  ArrayNotEmpty,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';
import { ControlListAttributeDataType } from '../entities/control-list-attribute.entity';

/**
 * CL3 (R-KPI-001): every field optional (omitted = unchanged). `key` and
 * `dataType` are accepted ONLY so a change can be refused with a named
 * error (409 on a system attribute, 400 otherwise): the key and the type are
 * immutable. `null` clears `description`, `min`, `max` and `defaultValue`.
 * `is_system` is not whitelisted (400).
 */
export class UpdateControlListAttributeDto {
  @ApiPropertyOptional({ type: String, description: 'Immutable' })
  @IsOptional()
  @IsString()
  @Matches(/^[a-z][a-z0-9_]{1,49}$/)
  key?: string;

  @ApiPropertyOptional({ enum: ControlListAttributeDataType })
  @IsOptional()
  @IsEnum(ControlListAttributeDataType)
  dataType?: ControlListAttributeDataType;

  @ApiPropertyOptional({ type: String, maxLength: 150 })
  @ValidateIf((dto: UpdateControlListAttributeDto) => dto.name !== undefined)
  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  name?: string;

  @ApiPropertyOptional({ type: String, maxLength: 500, nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string | null;

  @ApiPropertyOptional({
    type: [String],
    description: 'On a system attribute choices can only be added',
  })
  @ValidateIf((dto: UpdateControlListAttributeDto) => dto.choices !== undefined)
  @IsArray()
  @ArrayNotEmpty()
  @ArrayUnique()
  @IsString({ each: true })
  @IsNotEmpty({ each: true })
  @MaxLength(100, { each: true })
  choices?: string[];

  @ApiPropertyOptional({ type: Number, nullable: true })
  @IsOptional()
  @IsNumber({ allowNaN: false, allowInfinity: false })
  min?: number | null;

  @ApiPropertyOptional({ type: Number, nullable: true })
  @IsOptional()
  @IsNumber({ allowNaN: false, allowInfinity: false })
  max?: number | null;

  @ApiPropertyOptional({ type: Boolean })
  @ValidateIf(
    (dto: UpdateControlListAttributeDto) => dto.isRequired !== undefined,
  )
  @IsBoolean()
  isRequired?: boolean;

  @ApiPropertyOptional({
    nullable: true,
    oneOf: [{ type: 'boolean' }, { type: 'number' }, { type: 'string' }],
  })
  @IsOptional()
  defaultValue?: boolean | number | string | null;

  @ApiPropertyOptional({ type: Number, minimum: 0 })
  @ValidateIf(
    (dto: UpdateControlListAttributeDto) => dto.displayOrder !== undefined,
  )
  @IsInt()
  @Min(0)
  displayOrder?: number;
}
