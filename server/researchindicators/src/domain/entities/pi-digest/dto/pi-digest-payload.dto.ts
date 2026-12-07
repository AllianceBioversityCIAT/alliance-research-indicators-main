// @akili-spec changes/pi-activity-digest/pi-digest-aggregation
import { ApiProperty } from '@nestjs/swagger';
import { PiDigestEventEnum } from '../enum/pi-digest-event.enum';

export class PiDigestPiDto {
  @ApiProperty({ type: String, example: 'C12345' })
  carnet!: string;

  @ApiProperty({
    type: Number,
    nullable: true,
    description:
      'STAR sec_users.sec_user_id, or null when the PI has no STAR account',
    example: 123,
  })
  sec_user_id!: number | null;

  @ApiProperty({ type: String, example: 'Ada Lovelace' })
  name!: string;

  @ApiProperty({ type: String, example: 'a.lovelace@cgiar.org' })
  email!: string;
}

export class PiDigestPeriodDto {
  @ApiProperty({
    type: String,
    description: 'Inclusive period start, ISO 8601',
    example: '2026-11-18T10:00:00.000Z',
  })
  start!: string;

  @ApiProperty({
    type: String,
    description: 'Exclusive period end, ISO 8601',
    example: '2026-11-25T10:00:00.000Z',
  })
  end!: string;
}

export class PiDigestDelegateIdentityDto {
  @ApiProperty({ type: String, example: 'Grace Hopper' })
  name!: string;

  @ApiProperty({ type: String, example: 'g.hopper@cgiar.org' })
  email!: string;
}

export class PiDigestActorDto {
  @ApiProperty({ type: String, example: 'Alan Turing' })
  name!: string;
}

export class PiDigestDelegateChangeDto {
  @ApiProperty({ type: String, example: 'G232' })
  project_code!: string;

  @ApiProperty({ type: String, example: 'CGIAR Fund - PRMS Year 2025' })
  project_title!: string;

  @ApiProperty({ type: PiDigestDelegateIdentityDto })
  delegate!: PiDigestDelegateIdentityDto;

  @ApiProperty({ type: PiDigestActorDto })
  actor!: PiDigestActorDto;

  @ApiProperty({
    type: String,
    description: 'When the assign or revoke was recorded, ISO 8601',
    example: '2026-11-20T15:04:00.000Z',
  })
  at!: string;
}

export class PiDigestProjectRefDto {
  @ApiProperty({ type: String, example: 'G232' })
  project_code!: string;

  @ApiProperty({ type: String, example: 'CGIAR Fund - PRMS Year 2025' })
  project_title!: string;
}

export class PiDigestResultEventDto {
  @ApiProperty({ type: String, example: 'G232' })
  project_code!: string;

  @ApiProperty({ type: String, example: 'STAR-1234' })
  result_code!: string;

  @ApiProperty({ type: String, example: 'Improved bean variety released' })
  result_title!: string;

  @ApiProperty({ type: String, example: 'Knowledge product' })
  indicator!: string;

  @ApiProperty({
    enum: PiDigestEventEnum,
    example: PiDigestEventEnum.COMPLETED_IN_TIP,
  })
  event!: PiDigestEventEnum;

  @ApiProperty({
    type: String,
    description:
      'Event timestamp, ISO 8601. For completed_in_tip this is the STAR arrival time: result_knowledge_products.created_at of the live row, the moment STAR first stored the TIP result. It is not the TIP-side creation date.',
    example: '2026-11-06T00:16:18.086Z',
  })
  at!: string;
}

export class PiDigestUpdatesDto {
  @ApiProperty({ type: () => PiDigestDelegateChangeDto, isArray: true })
  delegates_added!: PiDigestDelegateChangeDto[];

  @ApiProperty({ type: () => PiDigestDelegateChangeDto, isArray: true })
  delegates_removed!: PiDigestDelegateChangeDto[];

  @ApiProperty({ type: () => PiDigestProjectRefDto, isArray: true })
  new_projects!: PiDigestProjectRefDto[];

  @ApiProperty({ type: () => PiDigestResultEventDto, isArray: true })
  result_events!: PiDigestResultEventDto[];
}

export class PiDigestDelegatesPerProjectDto {
  @ApiProperty({ type: String, example: 'G232' })
  project_code!: string;

  @ApiProperty({ type: String, example: 'CGIAR Fund - PRMS Year 2025' })
  project_title!: string;

  @ApiProperty({ type: Number, example: 2 })
  delegates!: number;
}

export class PiDigestStatisticsDto {
  @ApiProperty({ type: Number, example: 8 })
  projects_covered!: number;

  @ApiProperty({ type: Number, example: 5 })
  projects_with_activity!: number;

  @ApiProperty({ type: () => PiDigestProjectRefDto, isArray: true })
  projects_without_results!: PiDigestProjectRefDto[];

  @ApiProperty({ type: Number, example: 12 })
  new_results_in_period!: number;

  @ApiProperty({ type: Number, example: 4 })
  results_synced_to_prms_in_period!: number;

  @ApiProperty({ type: Number, example: 2 })
  delegate_changes_in_period!: number;

  @ApiProperty({ type: () => PiDigestDelegatesPerProjectDto, isArray: true })
  delegates_per_project!: PiDigestDelegatesPerProjectDto[];

  @ApiProperty({ type: Number, example: 18 })
  results_submitted_reporting_year!: number;

  @ApiProperty({ type: Number, example: 2026 })
  reporting_year!: number;
}

export class PiDigestResultRefDto {
  @ApiProperty({ type: String, example: 'G232' })
  project_code!: string;

  @ApiProperty({ type: String, example: 'STAR-1234' })
  result_code!: string;

  @ApiProperty({ type: String, example: 'Improved bean variety released' })
  result_title!: string;

  @ApiProperty({ type: String, example: 'Knowledge product' })
  indicator!: string;
}

export class PiDigestBilateralNotSyncedDto extends PiDigestResultRefDto {
  @ApiProperty({ enum: ['STAR', 'TIP'], example: 'TIP' })
  source!: 'STAR' | 'TIP';
}

export class PiDigestPendingDto {
  @ApiProperty({ type: () => PiDigestResultRefDto, isArray: true })
  results_pending_approval!: PiDigestResultRefDto[];

  @ApiProperty({ type: () => PiDigestBilateralNotSyncedDto, isArray: true })
  bilateral_not_synced!: PiDigestBilateralNotSyncedDto[];

  @ApiProperty({ type: () => PiDigestProjectRefDto, isArray: true })
  projects_without_delegate!: PiDigestProjectRefDto[];
}

export class PiDigestPayloadDto {
  @ApiProperty({ type: PiDigestPiDto })
  pi!: PiDigestPiDto;

  @ApiProperty({ type: PiDigestPeriodDto })
  period!: PiDigestPeriodDto;

  @ApiProperty({ type: Boolean, example: false })
  no_activity!: boolean;

  @ApiProperty({ type: PiDigestUpdatesDto })
  updates!: PiDigestUpdatesDto;

  @ApiProperty({ type: PiDigestStatisticsDto })
  statistics!: PiDigestStatisticsDto;

  @ApiProperty({ type: PiDigestPendingDto })
  pending!: PiDigestPendingDto;
}
