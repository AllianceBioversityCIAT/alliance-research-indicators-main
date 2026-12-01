import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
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
 * CL2 (R-KPI-001): declares an attribute on a list. `is_system` is
 * deliberately NOT a field: `ValidationPipe({ forbidNonWhitelisted: true })`
 * turns it into a 400 (only seed migrations set the system flag).
 * Cross-field rules (choices only for CHOICE, bounds only for NUMBER, the
 * default valid for the type) need the data type and live in
 * `ControlListMetadataService`.
 */
export class CreateControlListAttributeDto {
  @ApiProperty({
    type: String,
    description:
      'Attribute key, unique within the list and immutable after create',
    example: 'decimals',
    pattern: '^[a-z][a-z0-9_]{1,49}$',
  })
  @IsString()
  @Matches(/^[a-z][a-z0-9_]{1,49}$/)
  key!: string;

  @ApiProperty({ type: String, maxLength: 150 })
  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  name!: string;

  @ApiPropertyOptional({ type: String, maxLength: 500 })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;

  @ApiProperty({ enum: ControlListAttributeDataType })
  @IsEnum(ControlListAttributeDataType)
  dataType!: ControlListAttributeDataType;

  @ApiPropertyOptional({
    type: [String],
    description: 'Required and non-empty for CHOICE; forbidden otherwise',
  })
  @ValidateIf((dto: CreateControlListAttributeDto) => dto.choices !== undefined)
  @IsArray()
  @ArrayNotEmpty()
  @ArrayUnique()
  @IsString({ each: true })
  @IsNotEmpty({ each: true })
  @MaxLength(100, { each: true })
  choices?: string[];

  @ApiPropertyOptional({ type: Number, description: 'NUMBER only' })
  @IsOptional()
  @IsNumber({ allowNaN: false, allowInfinity: false })
  min?: number;

  @ApiPropertyOptional({ type: Number, description: 'NUMBER only' })
  @IsOptional()
  @IsNumber({ allowNaN: false, allowInfinity: false })
  max?: number;

  @ApiPropertyOptional({ type: Boolean, default: false })
  @IsOptional()
  @IsBoolean()
  isRequired?: boolean;

  @ApiPropertyOptional({
    description:
      'Default value, typed like the attribute (boolean, number or string)',
    oneOf: [{ type: 'boolean' }, { type: 'number' }, { type: 'string' }],
  })
  @IsOptional()
  defaultValue?: boolean | number | string;

  @ApiPropertyOptional({ type: Number, minimum: 0 })
  @IsOptional()
  @IsInt()
  @Min(0)
  displayOrder?: number;
}
