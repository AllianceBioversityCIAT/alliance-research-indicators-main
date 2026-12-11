// @akili-spec institutional-performance/institutional-indicators
import { ApiProperty } from '@nestjs/swagger';
import { KpiTargetMode, KpiYearStatus } from '../institutional-kpis.types';

/**
 * Response shapes of K0-K11 for Swagger (NFR-KPI-005). They mirror
 * `kpi-read.types.ts` field for field; `institutional-kpis.swagger.spec.ts`
 * asserts mutual assignability with those types, so a field added to one and
 * not the other stops compiling. The envelope `{ data, status, ... }` is not
 * repeated here: each `type` below is what `data` holds.
 */

export class KpiContextYearDto {
  @ApiProperty({ type: Number, example: 2026 })
  year!: number;

  @ApiProperty({ type: Number, description: 'KPI years of that year (JD-3)' })
  count!: number;

  @ApiProperty({
    type: String,
    enum: ['past', 'reporting', 'planning'],
    nullable: true,
    description:
      'Phase relative to the reporting year; null when the reporting year is unset',
  })
  phase!: 'past' | 'reporting' | 'planning' | null;
}

export class KpiContextDto {
  @ApiProperty({ type: Number })
  currentYear!: number;

  @ApiProperty({ type: Number })
  startYear!: number;

  @ApiProperty({ type: Number })
  endYear!: number;

  @ApiProperty({ type: [KpiContextYearDto] })
  years!: KpiContextYearDto[];

  @ApiProperty({
    type: Number,
    description:
      'The reporting year when in range, else the current year when in range, else the first year',
  })
  defaultYear!: number;

  @ApiProperty({
    type: Number,
    nullable: true,
    description: 'KPI reporting year (app_config); null when unset or unusable',
  })
  reportingYear!: number | null;
}

export class KpiValueDto {
  @ApiProperty({ type: Number })
  id!: number;

  @ApiProperty({ type: String })
  listKey!: string;

  @ApiProperty({ type: String })
  code!: string;

  @ApiProperty({ type: String })
  label!: string;

  @ApiProperty({ type: Boolean })
  isActive!: boolean;

  @ApiProperty({
    type: 'object',
    additionalProperties: true,
    description: 'Typed metadata of the control-list value',
  })
  metadata!: Record<string, boolean | number | string | null>;
}

/**
 * The people fields of a KPI, and nothing else: carnet, name, email and the
 * active flag (P-33). K11 is open to any authenticated caller, so this class
 * must not widen.
 */
export class KpiPersonDto {
  @ApiProperty({ type: String })
  carnet!: string;

  @ApiProperty({ type: String })
  name!: string;

  @ApiProperty({ type: String, nullable: true })
  email!: string | null;

  @ApiProperty({
    type: Boolean,
    description:
      'An inactive person already stored stays and is shown as inactive',
  })
  isActive!: boolean;
}

export class KpiUnitViewDto {
  @ApiProperty({ type: Number })
  orgUnitId!: number;

  @ApiProperty({ type: String, nullable: true })
  code!: string | null;

  @ApiProperty({ type: String })
  name!: string;

  @ApiProperty({ type: String, nullable: true })
  acronym!: string | null;

  @ApiProperty({
    type: Boolean,
    description: 'false: the unit is not in the KPI year structure',
  })
  inYearStructure!: boolean;

  @ApiProperty({
    type: Number,
    nullable: true,
    description: 'As stored; a Yes/No unit reads 1 or 0',
  })
  unitTarget!: number | null;
}

export class KpiIndicatorRefDto {
  @ApiProperty({ type: Number })
  id!: number;

  @ApiProperty({ type: String })
  code!: string;

  @ApiProperty({ type: String })
  name!: string;
}

export class KpiIndicatorDto extends KpiIndicatorRefDto {
  @ApiProperty({
    type: [KpiIndicatorRefDto],
    description: 'Ancestors of the indicator, area first',
  })
  path!: KpiIndicatorRefDto[];
}

export class KpiObjectiveDto {
  @ApiProperty({ type: Number })
  id!: number;

  @ApiProperty({ type: String })
  code!: string;

  @ApiProperty({ type: String })
  statement!: string;
}

export class KpiLastUpdatedDto {
  @ApiProperty({ type: String, nullable: true })
  by!: string | null;

  @ApiProperty({ type: String, nullable: true })
  at!: string | null;
}

/** K2, K4, K5 (data) and K11 (array of). */
export class KpiYearDetailDto {
  @ApiProperty({ type: Number })
  id!: number;

  @ApiProperty({ type: Number })
  kpiId!: number;

  @ApiProperty({ type: String, example: 'KPI-001' })
  code!: string;

  @ApiProperty({ type: Number })
  number!: number;

  @ApiProperty({ type: Number })
  portfolioId!: number;

  @ApiProperty({ type: Number })
  year!: number;

  @ApiProperty({ type: KpiIndicatorDto })
  indicator!: KpiIndicatorDto;

  @ApiProperty({ type: KpiObjectiveDto, nullable: true })
  objective!: KpiObjectiveDto | null;

  @ApiProperty({ type: String })
  statement!: string;

  @ApiProperty({ type: String, nullable: true })
  calculationMethod!: string | null;

  @ApiProperty({ type: KpiValueDto, nullable: true })
  unit!: KpiValueDto | null;

  @ApiProperty({ type: KpiValueDto, nullable: true })
  direction!: KpiValueDto | null;

  @ApiProperty({ type: KpiValueDto, nullable: true })
  frequency!: KpiValueDto | null;

  @ApiProperty({ type: KpiValueDto, nullable: true })
  level!: KpiValueDto | null;

  @ApiProperty({ type: String, nullable: true })
  baseline!: string | null;

  @ApiProperty({ type: Number, nullable: true })
  targetValue!: number | null;

  @ApiProperty({ type: Number, nullable: true })
  previousTarget!: number | null;

  @ApiProperty({ enum: KpiTargetMode, enumName: 'KpiTargetMode' })
  targetMode!: KpiTargetMode;

  @ApiProperty({ type: Boolean, nullable: true })
  presentToSmt!: boolean | null;

  @ApiProperty({ type: Boolean })
  jointReporting!: boolean;

  @ApiProperty({ type: String, nullable: true })
  dataSource!: string | null;

  @ApiProperty({ type: String, nullable: true })
  evidence!: string | null;

  @ApiProperty({ type: String, nullable: true })
  comments!: string | null;

  @ApiProperty({ type: String, nullable: true })
  readiness!: string | null;

  @ApiProperty({ type: String, nullable: true })
  legacyOwnerText!: string | null;

  @ApiProperty({ type: [KpiPersonDto] })
  owners!: KpiPersonDto[];

  @ApiProperty({ type: [KpiPersonDto] })
  custodians!: KpiPersonDto[];

  @ApiProperty({ type: [KpiUnitViewDto] })
  units!: KpiUnitViewDto[];

  @ApiProperty({
    type: [String],
    description: 'Ordered labels of every missing item',
  })
  completeness!: string[];

  @ApiProperty({
    enum: KpiYearStatus,
    enumName: 'KpiYearStatus',
    description:
      'DRAFT or PUBLISHED (R-RPT-001). Only PUBLISHED KPI years are reportable',
  })
  status!: KpiYearStatus;

  @ApiProperty({ type: Number })
  rowVersion!: number;

  @ApiProperty({ type: KpiLastUpdatedDto })
  lastUpdated!: KpiLastUpdatedDto;

  @ApiProperty({ type: Number, description: 'From the report-count seam' })
  reports!: number;

  @ApiProperty({ type: Number })
  sharedContributions!: number;
}

export class KpiListRowDto {
  @ApiProperty({ type: Number })
  id!: number;

  @ApiProperty({ type: Number })
  kpiId!: number;

  @ApiProperty({ type: String })
  code!: string;

  @ApiProperty({ type: Number })
  number!: number;

  @ApiProperty({ type: String })
  statement!: string;

  @ApiProperty({ type: KpiIndicatorRefDto })
  indicator!: KpiIndicatorRefDto;

  @ApiProperty({ type: KpiObjectiveDto, nullable: true })
  objective!: KpiObjectiveDto | null;

  @ApiProperty({ type: KpiValueDto, nullable: true })
  unit!: KpiValueDto | null;

  @ApiProperty({ type: KpiValueDto, nullable: true })
  level!: KpiValueDto | null;

  @ApiProperty({ enum: KpiTargetMode, enumName: 'KpiTargetMode' })
  targetMode!: KpiTargetMode;

  @ApiProperty({ type: Number, nullable: true })
  targetValue!: number | null;

  @ApiProperty({ type: Boolean, nullable: true })
  presentToSmt!: boolean | null;

  @ApiProperty({ type: Boolean })
  jointReporting!: boolean;

  @ApiProperty({ type: [KpiPersonDto] })
  owners!: KpiPersonDto[];

  @ApiProperty({ type: [KpiPersonDto] })
  custodians!: KpiPersonDto[];

  @ApiProperty({ type: [KpiUnitViewDto] })
  units!: KpiUnitViewDto[];

  @ApiProperty({ type: [String] })
  completeness!: string[];

  @ApiProperty({ enum: KpiYearStatus, enumName: 'KpiYearStatus' })
  status!: KpiYearStatus;
}

export class KpiCardDefinedDto {
  @ApiProperty({ type: Number })
  count!: number;

  @ApiProperty({ type: Number })
  indicatorsWithKpis!: number;

  @ApiProperty({ type: Number })
  indicatorsWithoutKpis!: number;
}

export class KpiCardSmtDto {
  @ApiProperty({ type: Number })
  count!: number;

  @ApiProperty({ type: Number })
  indicatorsWithKpisNoneSelected!: number;
}

export class KpiCardMissingDto {
  @ApiProperty({ type: Number })
  itemCount!: number;

  @ApiProperty({ type: Number })
  kpisAffected!: number;
}

export class KpiCardsDto {
  @ApiProperty({ type: KpiCardDefinedDto })
  kpisDefined!: KpiCardDefinedDto;

  @ApiProperty({ type: KpiCardSmtDto })
  kpisToSmt!: KpiCardSmtDto;

  @ApiProperty({ type: KpiCardMissingDto })
  requiredDataMissing!: KpiCardMissingDto;
}

export class KpiIndicatorSmtDto {
  @ApiProperty({ type: Number })
  indicatorId!: number;

  @ApiProperty({ type: Number })
  smtCount!: number;
}

/** K1. */
export class KpiYearListDto {
  @ApiProperty({ type: Number })
  year!: number;

  @ApiProperty({ type: String, nullable: true })
  deadline!: string | null;

  @ApiProperty({ type: [KpiListRowDto] })
  rows!: KpiListRowDto[];

  @ApiProperty({ type: KpiCardsDto })
  cards!: KpiCardsDto;

  @ApiProperty({ type: [KpiIndicatorSmtDto] })
  indicatorSmt!: KpiIndicatorSmtDto[];
}

/** K3. */
export class KpiNextCodeDto {
  @ApiProperty({ type: String, example: 'KPI-136' })
  code!: string;
}

/** K6. */
export class KpiDeletedDto {
  @ApiProperty({ type: Number, description: 'The deleted KPI year id' })
  id!: number;
}

/** K7. */
export class KpiCarryForwardDto {
  @ApiProperty({ type: Number })
  copied!: number;

  @ApiProperty({
    type: Number,
    description: 'Copied rows whose objective has no same-code objective',
  })
  withoutObjective!: number;
}

/** K8. */
export class KpiChangeEntryDto {
  @ApiProperty({ type: Number })
  id!: number;

  @ApiProperty({ type: Number, nullable: true })
  kpiId!: number | null;

  @ApiProperty({ type: String, nullable: true })
  code!: string | null;

  @ApiProperty({
    type: String,
    enum: [
      'seed',
      'create',
      'update',
      'move',
      'delete',
      'carry_forward',
      'deadline',
      'publish',
      'unpublish',
    ],
  })
  action!:
    | 'seed'
    | 'create'
    | 'update'
    | 'move'
    | 'delete'
    | 'carry_forward'
    | 'deadline'
    | 'publish'
    | 'unpublish';

  @ApiProperty({ type: String, nullable: true })
  by!: string | null;

  @ApiProperty({ type: String, description: 'ISO timestamp' })
  at!: string;

  @ApiProperty({
    type: 'object',
    additionalProperties: true,
    description: 'As stored: { field: { old, new } }, unknown keys included',
  })
  changes!: Record<string, { old: unknown; new: unknown }>;

  @ApiProperty({
    type: 'object',
    additionalProperties: true,
    description:
      'Readable text for the fields of `changes` that hold an id or a carnet, as the editor shows them: { field: { old, new } }, a side is null when empty and a reference that no longer exists reads "#<id> (removed)". Fields without a reference have no entry.',
  })
  display!: Record<string, { old: string | null; new: string | null }>;
}

/** K9. */
export class KpiDeadlineTextDto {
  @ApiProperty({
    type: String,
    nullable: true,
    description: 'null when no deadline is saved (also after a clear)',
  })
  text!: string | null;
}

/** K10. */
export class KpiUnitOptionDto {
  @ApiProperty({ type: Number })
  id!: number;

  @ApiProperty({ type: String })
  code!: string;

  @ApiProperty({ type: String })
  name!: string;

  @ApiProperty({ type: String, nullable: true })
  acronym!: string | null;

  @ApiProperty({ type: String, nullable: true })
  level!: string | null;

  @ApiProperty({ type: String, nullable: true })
  levelCode!: string | null;

  @ApiProperty({ type: Number, nullable: true })
  parentId!: number | null;
}
