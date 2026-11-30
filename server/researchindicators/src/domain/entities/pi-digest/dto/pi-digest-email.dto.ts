// @akili-spec changes/pi-activity-digest/pi-digest-email
import { ApiProperty } from '@nestjs/swagger';

/**
 * `data` for GET /api/pi-digest/preview when `format=html`.
 * The HTML stays inside the envelope (D-PDE-5).
 */
export class PiDigestEmailDto {
  @ApiProperty({
    type: String,
    description: 'Email subject, including the period label',
    example: 'STAR Portfolio Digest | 18-25 November 2026',
  })
  subject!: string;

  @ApiProperty({
    type: String,
    description: 'Rendered HTML of the digest email',
    example: '<p>Hello,</p>',
  })
  html!: string;
}
