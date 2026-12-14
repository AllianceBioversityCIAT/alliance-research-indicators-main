// @akili-spec institutional-performance/institutional-indicators
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { KpiYearStatus } from '../institutional-kpis.types';

/**
 * Edge shapes of the KPI endpoints other than K4/K5 (design §4). The
 * controller applies a `whitelist` + `forbidNonWhitelisted` pipe, so an
 * unknown query or body field is a `400`. The portfolio's own year range is
 * checked by the services; the 2000-2100 bound here only matches `CreateKpiDto`.
 */

/** K0 and K3. */
export class KpiPortfolioQueryDto {
  @ApiProperty({ type: Number, example: 2 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  portfolioId!: number;
}

/** K1 and K11. */
export class KpiYearQueryDto extends KpiPortfolioQueryDto {
  @ApiProperty({ type: Number, example: 2026 })
  @Type(() => Number)
  @IsInt()
  @Min(2000)
  @Max(2100)
  year!: number;
}

/** K1: the year query plus the optional status filter (R-RPT-001). K11 keeps the plain year query. */
export class KpiYearListQueryDto extends KpiYearQueryDto {
  @ApiPropertyOptional({
    enum: KpiYearStatus,
    enumName: 'KpiYearStatus',
    description:
      'Only the rows with this status. The cards and the SMT count stay those of the whole year',
  })
  @IsOptional()
  @IsEnum(KpiYearStatus)
  status?: KpiYearStatus;
}

/** K8: `kpiId` is the KPI identity id, optional. */
export class KpiHistoryQueryDto extends KpiYearQueryDto {
  @ApiPropertyOptional({
    type: Number,
    description: 'KPI identity id (not the KPI year id)',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  kpiId?: number;
}

/** K10. */
export class KpiUnitsQueryDto {
  @ApiProperty({ type: Number, example: 2026 })
  @Type(() => Number)
  @IsInt()
  @Min(2000)
  @Max(2100)
  year!: number;
}

/** K2, K5 and K6 path id. */
export class KpiYearIdParamDto {
  @ApiProperty({ type: Number, example: 14 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  kpiYearId!: number;
}

/** K6: the row version the client read. */
export class DeleteKpiQueryDto {
  @ApiProperty({ type: Number, description: 'The row version the client read' })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  rowVersion!: number;
}

/**
 * K12 and K13 body: the row version the client read. Strict JSON, as K7: a
 * string or boolean is a 400, never coerced.
 */
export class KpiStatusChangeDto {
  @ApiProperty({ type: Number, description: 'The row version the client read' })
  @IsInt()
  @Min(1)
  rowVersion!: number;
}

/**
 * K7. A JSON body is strict: unlike the query DTOs there is no `@Type(() => Number)`,
 * so `"2"` or `true` is a 400 rather than a coerced number.
 */
export class CarryForwardKpiDto {
  @ApiProperty({ type: Number, example: 2 })
  @IsInt()
  @Min(1)
  portfolioId!: number;

  @ApiProperty({ type: Number, example: 2026 })
  @IsInt()
  @Min(2000)
  @Max(2100)
  fromYear!: number;
}

/** The reporting deadline is free text of at most this length (R-KPI-017). */
export const KPI_DEADLINE_MAX = 200;

/**
 * K9. `text` is required: an empty string clears the deadline, an absent or
 * `null` value is a `400` (the service reads `undefined` as a clear, so the
 * edge must not let it through). The text is trimmed before the length check,
 * as the service trims before saving.
 */
export class ReportingDeadlineDto {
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
    type: String,
    maxLength: KPI_DEADLINE_MAX,
    description: 'Free text; an empty string clears the deadline',
  })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @MaxLength(KPI_DEADLINE_MAX)
  text!: string;
}
