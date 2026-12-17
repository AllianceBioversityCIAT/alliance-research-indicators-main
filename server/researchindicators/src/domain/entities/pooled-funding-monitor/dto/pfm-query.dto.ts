import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsEnum,
  IsInt,
  Max,
  Min,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
} from 'class-validator';
import { PfmChipEnum } from '../enum/pfm-chip.enum';
import { PfmScopeEnum } from '../enum/pfm-scope.enum';
import { PfmSyncedStatusEnum } from '../enum/pfm-synced-status.enum';

// @akili-spec docs/specs/bilateral/prms-sync/pooled-funding-monitor — T-05

/** `GET /pooled-funding-monitor/summary`. Never carries a user id (NFR-PFM-001). */
export class PfmSummaryQueryDto {
  @ApiPropertyOptional({
    enum: PfmScopeEnum,
    default: PfmScopeEnum.MINE,
    description:
      "'mine' (default) = only results of projects the authenticated user leads or is an active delegate of; 'all' = whole portfolio.",
  })
  @IsOptional()
  @IsEnum(PfmScopeEnum)
  scope?: PfmScopeEnum;
}

/** `GET /pooled-funding-monitor/queue` and `.../queue/projects/:projectCode/results`. */
export class PfmQueueQueryDto extends PfmSummaryQueryDto {
  @ApiPropertyOptional({ description: 'AGRESSO project code (exact match).' })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  project?: string;

  @ApiPropertyOptional({
    description:
      'Science program code; matches the primary OR a contributing SP.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  sp?: string;

  @ApiPropertyOptional({
    type: Number,
    description: 'Result type = indicator id (1, 2, 3, 4 or 6).',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  type?: number;

  @ApiPropertyOptional({
    example: '2026-06',
    description:
      'UTC month (YYYY-MM): only results with an ACCEPTED sync to PRMS that month (a Sync activity bar).',
  })
  @IsOptional()
  @Matches(/^\d{4}-(0[1-9]|1[0-2])$/)
  synced_month?: string;

  @ApiPropertyOptional({ enum: PfmChipEnum })
  @IsOptional()
  @IsEnum(PfmChipEnum)
  chip?: PfmChipEnum;
}

export class PfmProjectParamDto {
  @ApiProperty({ description: 'AGRESSO project code.' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  projectCode!: string;
}

/** `GET /pooled-funding-monitor/synced-results` (Stats tab "Results sent to CGIAR"). */
export class PfmSyncedResultsQueryDto extends PfmSummaryQueryDto {
  @ApiPropertyOptional({
    description: 'PRIMARY Science Program code (same rule as sp_coverage).',
  })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  sp?: string;

  @ApiPropertyOptional({
    type: Number,
    description: 'Result type = indicator id.',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  type?: number;

  @ApiPropertyOptional({
    enum: PfmSyncedStatusEnum,
    description: 'PRMS review status.',
  })
  @IsOptional()
  @IsEnum(PfmSyncedStatusEnum)
  status?: PfmSyncedStatusEnum;

  @ApiPropertyOptional({
    description:
      'Case-insensitive text over result code, title, project code and project name.',
  })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @MaxLength(100)
  search?: string;

  @ApiPropertyOptional({ type: Number, default: 1, minimum: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @ApiPropertyOptional({
    type: Number,
    default: 10,
    minimum: 1,
    maximum: 100,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;
}
