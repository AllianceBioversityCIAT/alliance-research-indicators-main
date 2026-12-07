// @akili-spec changes/pi-activity-digest/pi-digest-schedule
import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsNotEmpty, IsString } from 'class-validator';

/** Body of POST /api/pi-digest/send (R-PDS-012). */
export class PiDigestManualSendDto {
  @ApiProperty({
    type: String,
    description: 'Staff carnet of the PI whose digest to send now',
    example: 'C12345',
  })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty()
  carnet!: string;
}
