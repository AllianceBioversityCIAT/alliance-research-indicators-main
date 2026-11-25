// @akili-spec changes/pi-activity-digest/pi-digest-aggregation
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsISO8601, IsNotEmpty, IsOptional, IsString } from 'class-validator';

/**
 * Query parameters for GET /api/pi-digest/preview.
 * Both `start` and `end` absent means the weekly default period.
 */
export class PiDigestPreviewQueryDto {
  @ApiProperty({
    type: String,
    description: 'Staff carnet of the PI whose digest to preview',
    example: 'C12345',
  })
  @IsString()
  @IsNotEmpty()
  carnet!: string;

  @ApiPropertyOptional({
    type: String,
    description:
      'Period start, ISO 8601. Required together with end; omit both for the weekly default.',
    example: '2026-11-18T10:00:00.000Z',
  })
  @IsOptional()
  @IsISO8601()
  start?: string;

  @ApiPropertyOptional({
    type: String,
    description:
      'Period end, ISO 8601, exclusive. Required together with start; omit both for the weekly default.',
    example: '2026-11-25T10:00:00.000Z',
  })
  @IsOptional()
  @IsISO8601()
  end?: string;
}
