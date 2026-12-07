// @akili-spec changes/pi-activity-digest/pi-digest-aggregation
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsIn,
  IsISO8601,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
} from 'class-validator';

/** UTC instant: a trailing Z or a numeric offset. Offset-less values are local and rejected. */
const UTC_OFFSET = /(?:Z|[+-]\d{2}:\d{2})$/;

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
      'Period start, ISO 8601 UTC with a Z or numeric offset. Required together with end; omit both for the weekly default. Offset-less values are rejected.',
    example: '2026-11-18T10:00:00.000Z',
  })
  @IsOptional()
  @IsISO8601({ strict: true })
  @Matches(UTC_OFFSET, {
    message: 'start must be UTC with a Z or numeric offset',
  })
  start?: string;

  @ApiPropertyOptional({
    type: String,
    description:
      'Period end, ISO 8601 UTC with a Z or numeric offset, exclusive. Required together with start; omit both for the weekly default. Offset-less values are rejected.',
    example: '2026-11-25T10:00:00.000Z',
  })
  @IsOptional()
  @IsISO8601({ strict: true })
  @Matches(UTC_OFFSET, {
    message: 'end must be UTC with a Z or numeric offset',
  })
  end?: string;

  @ApiPropertyOptional({
    enum: ['json', 'html'],
    description:
      'json (default) returns the digest payload. html returns the email subject and HTML inside the same envelope. Any other value is rejected.',
    example: 'html',
  })
  @IsOptional()
  @IsIn(['json', 'html'])
  format?: 'json' | 'html';
}
