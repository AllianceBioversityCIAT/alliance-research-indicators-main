// @akili-spec institutional-performance/kpi-reporting
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsInt,
  IsOptional,
  IsString,
  Min,
  MaxLength,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { IsKpiTargetNumber } from '../../institutional-kpis/dto/kpi-target-number.decorator';

/**
 * Longest description accepted: `description` is a `text` column (65,535 bytes)
 * and utf8mb4 uses up to 4 bytes per character, so 16,000 characters always fit.
 */
export const REPORT_DESCRIPTION_MAX = 16000;

/**
 * One shared contribution entry of R3 / R4 (R-RPT-020, design 4): the value
 * shared, a required description and the units involved. The unit-of-measure
 * rules, the own-unit refusal and the structure check run in the service
 * (`ReportRules`), so every failure comes back with the entry's index.
 * `value` and `description` are validated by type here only; a missing or
 * blank one is reported by the rules as a field error.
 */
export class SharedContributionDto {
  @ApiProperty({
    type: Number,
    description: 'Value shared, in the KPI-year unit of measure',
  })
  @IsKpiTargetNumber()
  value!: number;

  @ApiProperty({
    type: String,
    maxLength: REPORT_DESCRIPTION_MAX,
    description: 'What was shared; required',
  })
  @IsString()
  @MaxLength(REPORT_DESCRIPTION_MAX)
  description!: string;

  @ApiProperty({
    type: [Number],
    description:
      'Units involved (org unit ids in the reporting year structure); at least one, never the report own unit',
  })
  @IsArray()
  @IsInt({ each: true })
  @Min(1, { each: true })
  orgUnitIds!: number[];
}

/**
 * R3 body, and R4 (submit) takes the same one (design 4). `rowVersion` is the
 * version the client read, or `null` for "I expect no report yet" (R3
 * semantics). An omitted `value` or `description` is unchanged; `null` clears
 * it (the same convention as child 4's K5). The value is a finite JSON number
 * below 1e14 in absolute value with at most 4 decimals (design 5.1 step 1); the
 * unit of measure's own rules run later, in the service (R-RPT-006).
 *
 * `sharedContributions` [I2] is the whole list of entries: omitted = unchanged,
 * `[]` = remove them all, given = replace the set (R-RPT-020). With entries the
 * value is their sum and a typed `value` is a `400`.
 */
export class SaveReportDto {
  @ApiProperty({
    type: Number,
    nullable: true,
    description:
      'The report version the client read; null when the client expects no report yet',
  })
  @ValidateIf((_, value) => value !== null)
  @IsInt()
  @Min(1)
  rowVersion!: number | null;

  @ApiPropertyOptional({
    type: Number,
    nullable: true,
    description: 'Value in the KPI-year unit of measure; null clears it',
  })
  @IsOptional()
  @IsKpiTargetNumber()
  value?: number | null;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    maxLength: REPORT_DESCRIPTION_MAX,
    description: 'Overall description; blank or null clears it',
  })
  @IsOptional()
  @IsString()
  @MaxLength(REPORT_DESCRIPTION_MAX)
  description?: string | null;

  @ApiPropertyOptional({
    type: [SharedContributionDto],
    description:
      'Shared contributions, joint-reporting KPI-years only; the list replaces the stored one, [] removes all',
  })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => SharedContributionDto)
  sharedContributions?: SharedContributionDto[];
}
