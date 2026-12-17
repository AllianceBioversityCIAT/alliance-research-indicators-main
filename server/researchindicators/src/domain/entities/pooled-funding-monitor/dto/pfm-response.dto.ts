import { ApiProperty } from '@nestjs/swagger';
import { PfmChipEnum } from '../enum/pfm-chip.enum';
import { PfmMappingStateEnum } from '../enum/pfm-mapping-state.enum';
import { PfmPrmsStatusEnum } from '../enum/pfm-prms-status.enum';
import { PfmScopeEnum } from '../enum/pfm-scope.enum';

// @akili-spec docs/specs/bilateral/prms-sync/pooled-funding-monitor — T-05
// Swagger-only shapes of design §4. The runtime values are built by the pure
// functions in derivation/ and returned as plain objects.

export class PfmKpisDto {
  @ApiProperty() projects: number;
  @ApiProperty() projects_total: number;
  @ApiProperty() monitored: number;
  @ApiProperty() need_attention: number;
  @ApiProperty() synced: number;
  @ApiProperty() in_prms_scope: number;
}

export class PfmPipelineStageDto {
  @ApiProperty() key: string;
  @ApiProperty({ enum: ['in_star', 'in_prms', 'out_of_scope'] }) group: string;
  @ApiProperty() value: number;
}

export class PfmPipelineDto {
  @ApiProperty() total: number;
  @ApiProperty() in_scope: number;
  @ApiProperty() not_synced: number;
  @ApiProperty() in_prms: number;
  @ApiProperty() out_of_scope: number;
  @ApiProperty({ type: [PfmPipelineStageDto] }) stages: PfmPipelineStageDto[];
}

export class PfmSpCoverageDto {
  @ApiProperty() code: string;
  @ApiProperty() name: string;
  @ApiProperty() synced: number;
  @ApiProperty() total: number;
}

export class PfmSyncedTypeDto {
  @ApiProperty({ description: 'Result type (indicator) id.' }) id: number;
  @ApiProperty() name: string;
  @ApiProperty({ description: 'Results of this type already in PRMS.' })
  synced: number;
}

export class PfmJourneyDto {
  @ApiProperty({
    description:
      'Contributing projects of the scope: total, with results, without results.',
  })
  projects: { total: number; with_results: number; without_results: number };
  @ApiProperty({
    description:
      'Every result by status. Draft includes Returned; Submitted includes Under review; approved is STAR only; completed_in_tip are the TIP Knowledge Products (final in TIP).',
  })
  star: {
    draft: number;
    submitted: number;
    approved: number;
    completed_in_tip: number;
  };
  @ApiProperty({
    description: 'Approved results by their CGIAR Portfolio answer.',
  })
  answer: { not_answered: number; contributes: number; no_sp: number };
  @ApiProperty({ description: 'Approved, contributing results by mapping.' })
  mapping: { incomplete: number; complete: number };
  @ApiProperty({
    description:
      'Approved, contributing, mapped results: ready to sync or synced (rejected is part of synced).',
  })
  sync: { ready: number; synced: number; rejected: number };
}

export class PfmProjectDelegateDto {
  @ApiProperty({ example: 'Jane Doe' }) name: string;
  @ApiProperty({ nullable: true, example: 'j.doe@cgiar.org' })
  email: string | null;
  @ApiProperty({ description: 'False when the user is no longer active.' })
  is_active: boolean;
}

export class PfmProjectMappingDto {
  @ApiProperty() id: number;
  @ApiProperty() is_active: boolean;
  @ApiProperty({ nullable: true }) justification: string | null;
  @ApiProperty({ nullable: true }) changed_at: string | null;
  @ApiProperty({ nullable: true }) changed_by: string | null;
}

export class PfmPortfolioProjectDto {
  @ApiProperty() code: string;
  @ApiProperty({ nullable: true }) name: string | null;
  @ApiProperty({ nullable: true }) lead_pi: string | null;
  @ApiProperty({ nullable: true, example: 'Ongoing' }) status: string | null;
  @ApiProperty({
    type: [PfmProjectDelegateDto],
    description: 'Active PI delegates.',
  })
  delegates: PfmProjectDelegateDto[];
  @ApiProperty({ description: 'Monitored results of the project.' })
  results: number;
  @ApiProperty({
    type: PfmProjectMappingDto,
    nullable: true,
    description:
      'Current-year bilateral mapping. Inactive = declared "no results this year" (the project stays listed, out of the journey). Null when the project has no mapping.',
  })
  mapping: PfmProjectMappingDto | null;
}

export class PfmMonthlyDto {
  @ApiProperty({ example: '2026-10' }) month: string;
  @ApiProperty() synced: number;
}

export class PfmChipCountsDto {
  @ApiProperty() all: number;
  @ApiProperty() attention: number;
  @ApiProperty() mapping: number;
  @ApiProperty() ready: number;
  @ApiProperty() prms_rejected: number;
  @ApiProperty() synced: number;
  @ApiProperty({
    description:
      'Not approved by the PI in STAR yet, in PRMS scope, not in PRMS.',
  })
  awaiting_pi: number;
  @ApiProperty({
    description: 'No SP contribution (out of scope), not in PRMS.',
  })
  no_sp: number;
  @ApiProperty({ description: 'In PRMS, pending review.' })
  prms_pending: number;
  @ApiProperty({ description: 'In PRMS, approved.' })
  prms_approved: number;
}

export class PfmProjectProgressDto {
  @ApiProperty() code: string;
  @ApiProperty({ nullable: true }) name: string | null;
  @ApiProperty({ nullable: true }) lead_pi: string | null;
  @ApiProperty() total: number;
  @ApiProperty({ description: 'In PRMS (any review status) or out of scope.' })
  done: number;
  @ApiProperty() remaining: number;
  @ApiProperty({ description: 'Mapping pending or incomplete.' })
  to_map: number;
  @ApiProperty({ description: 'Mapping complete, not in PRMS yet.' })
  ready: number;
  @ApiProperty() in_prms: number;
  @ApiProperty() out_of_scope: number;
  @ApiProperty() pending_review: number;
  @ApiProperty() approved: number;
  @ApiProperty() rejected: number;
}

export class PfmRejectionReasonDto {
  @ApiProperty({ description: "PRMS justification, or 'No reason given'." })
  reason: string;
  @ApiProperty() count: number;
}

export class PfmSummaryResponseDto {
  @ApiProperty({ enum: PfmScopeEnum }) scope: PfmScopeEnum;
  @ApiProperty({
    description:
      'True when the authenticated user leads or is an active delegate of at least one contributing project, whatever scope is selected.',
  })
  is_pi_of_any: boolean;
  @ApiProperty({
    description:
      'True when the authenticated user leads or is an active delegate of at least one project, contributing or not.',
  })
  manages_any_project: boolean;
  @ApiProperty({ type: PfmKpisDto }) kpis: PfmKpisDto;
  @ApiProperty({ type: PfmPipelineDto }) pipeline: PfmPipelineDto;
  @ApiProperty({ type: [PfmSpCoverageDto] }) sp_coverage: PfmSpCoverageDto[];
  @ApiProperty({ type: [PfmMonthlyDto] }) monthly: PfmMonthlyDto[];
  @ApiProperty({
    description:
      'Distinct monitored results with an ACCEPTED sync in the current UTC calendar year.',
  })
  synced_this_year: number;
  @ApiProperty({
    nullable: true,
    example: 2026,
    description:
      'The monitored report year (OICR.REPORTING_YEAR) every number of the page belongs to.',
  })
  report_year: number | null;
  @ApiProperty({
    type: [PfmSyncedTypeDto],
    description:
      'Results already in PRMS (any review status) by result type, most first.',
  })
  synced_by_type: PfmSyncedTypeDto[];
  @ApiProperty({
    type: PfmJourneyDto,
    description: 'Coverage tab stages, each a subset of the one before.',
  })
  journey: PfmJourneyDto;
  @ApiProperty({
    type: [PfmPortfolioProjectDto],
    description:
      'Contributing projects of the scope, most results first; projects without results included.',
  })
  portfolio_projects: PfmPortfolioProjectDto[];
  @ApiProperty({
    type: [PfmProjectProgressDto],
    description: 'Per project, furthest behind (most remaining) first.',
  })
  project_progress: PfmProjectProgressDto[];
  @ApiProperty({ type: [PfmRejectionReasonDto] })
  prms_rejection_reasons: PfmRejectionReasonDto[];
  @ApiProperty({
    type: PfmChipCountsDto,
    description: 'Quick-view counts of the whole scope (no filters).',
  })
  chip_counts: PfmChipCountsDto;
}

export class PfmCodeNameDto {
  @ApiProperty() code: string;
  @ApiProperty() name: string;
}

export class PfmSpGroupOptionDto {
  @ApiProperty() category: string;
  @ApiProperty({ type: [PfmCodeNameDto] }) items: PfmCodeNameDto[];
}

export class PfmTypeOptionDto {
  @ApiProperty() id: number;
  @ApiProperty() name: string;
}

export class PfmFilterOptionsDto {
  @ApiProperty({ type: [PfmCodeNameDto] }) projects: PfmCodeNameDto[];
  @ApiProperty({ type: [PfmSpGroupOptionDto] })
  science_programs: PfmSpGroupOptionDto[];
  @ApiProperty({ type: [PfmTypeOptionDto] }) types: PfmTypeOptionDto[];
}

export class PfmGroupCountsDto {
  @ApiProperty() approved: number;
  @ApiProperty() pending: number;
  @ApiProperty() rejected: number;
  @ApiProperty() out_of_scope: number;
  @ApiProperty() not_sent: number;
}

export class PfmGroupDto {
  @ApiProperty() code: string;
  @ApiProperty({ nullable: true, type: String }) name: string | null;
  @ApiProperty({ nullable: true, type: String }) lead_pi: string | null;
  @ApiProperty({ nullable: true, type: String }) donor: string | null;
  @ApiProperty() result_count: number;
  @ApiProperty() attention: number;
  @ApiProperty({ type: PfmGroupCountsDto }) counts: PfmGroupCountsDto;
}

export class PfmTotalsDto {
  @ApiProperty() results: number;
  @ApiProperty() projects: number;
  @ApiProperty() monitored_total: number;
}

export class PfmQueueResponseDto {
  @ApiProperty({ type: PfmFilterOptionsDto })
  filter_options: PfmFilterOptionsDto;
  @ApiProperty({
    type: PfmChipCountsDto,
    description: `Counts over the filtered set BEFORE the chip is applied. Chips: ${Object.values(PfmChipEnum).join(', ')}.`,
  })
  chip_counts: PfmChipCountsDto;
  @ApiProperty({ type: [PfmGroupDto] }) groups: PfmGroupDto[];
  @ApiProperty({ type: PfmTotalsDto }) totals: PfmTotalsDto;
}

export class PfmSpRefDto {
  @ApiProperty() code: string;
  @ApiProperty() name: string;
  @ApiProperty({ nullable: true, type: String }) color: string | null;
}

export class PfmScienceProgramDto {
  @ApiProperty() code: string;
  @ApiProperty() name: string;
  @ApiProperty() primary: boolean;
  @ApiProperty({ nullable: true, type: String }) color: string | null;
}

export class PfmResultRowDto {
  @ApiProperty({
    example: 'STAR-1234',
    description: 'Platform + official code.',
  })
  result_code: string;
  @ApiProperty({ example: 'STAR' }) platform_code: string;
  @ApiProperty({
    description:
      'Reported in another platform (TIP); its mapping counts like a STAR one (DD-PFM-43).',
  })
  is_external: boolean;
  @ApiProperty({ example: 1234 }) official_code: number;
  @ApiProperty() report_year: number;
  @ApiProperty({
    type: [Number],
    description: 'Active snapshot years, newest first.',
  })
  snapshot_years: number[];
  @ApiProperty({ nullable: true, type: String }) title: string | null;
  @ApiProperty({ nullable: true, type: String }) type: string | null;
  @ApiProperty({
    nullable: true,
    type: String,
    description: 'Creator display name (first + last); null when unresolved.',
  })
  creator: string | null;
  @ApiProperty() star_label: string;
  @ApiProperty() star_status_id: number;
  @ApiProperty({
    nullable: true,
    type: String,
    description:
      'result_status.name: the status text the Results Center shows; null when unresolved.',
  })
  star_status_name: string | null;
  @ApiProperty({
    nullable: true,
    type: Object,
    description:
      'result_status.config ({ color: { border, text, background }, icon: { color, name } }); null when unset.',
  })
  star_status_config: Record<string, unknown> | null;
  @ApiProperty({
    nullable: true,
    type: String,
    description:
      'result_status.description: tooltip text of the STAR status tag; null when unset.',
  })
  star_status_description: string | null;
  @ApiProperty() pi_line: string;
  @ApiProperty({
    nullable: true,
    type: String,
    description:
      '"Approved dd Mon yyyy" (UTC) when the row is approved and an approval date exists; else null.',
  })
  star_approved_label: string | null;
  @ApiProperty({
    type: [PfmScienceProgramDto],
    description:
      'Every active SP of the result, the primary first (primary=true). `color` is the SP accent, null when unset.',
  })
  science_programs: PfmScienceProgramDto[];
  @ApiProperty({ enum: PfmMappingStateEnum }) mapping_state: string;
  @ApiProperty() mapping_note: string;
  @ApiProperty() sp_line: string;
  @ApiProperty({ type: PfmSpRefDto, nullable: true })
  primary_sp: PfmSpRefDto | null;
  @ApiProperty({ type: [PfmSpRefDto] }) contributing: PfmSpRefDto[];
  @ApiProperty({ enum: PfmPrmsStatusEnum }) prms_status: string;
  @ApiProperty() prms_hint: string;
  @ApiProperty({
    description:
      'Server-formatted "dd Mon, HH:mm" (UTC); "—" when results.updated_at is null.',
  })
  updated_at: string;
  @ApiProperty({
    nullable: true,
    description: 'updated_at as ISO-8601 UTC, for sorting; null when unknown.',
  })
  updated_at_iso: string | null;
}

export class PfmSyncedResultRowDto {
  @ApiProperty({ example: 'STAR-1234' }) result_code: string;
  @ApiProperty({ example: 'STAR' }) platform_code: string;
  @ApiProperty({ description: 'Reported in TIP.' }) is_external: boolean;
  @ApiProperty({ example: 1234 }) official_code: number;
  @ApiProperty() report_year: number;
  @ApiProperty({ type: [Number] }) snapshot_years: number[];
  @ApiProperty() star_status_id: number;
  @ApiProperty({ nullable: true, type: String }) title: string | null;
  @ApiProperty() indicator_id: number;
  @ApiProperty({ nullable: true, type: String, description: 'Indicator name.' })
  type: string | null;
  @ApiProperty() project_code: string;
  @ApiProperty({ nullable: true, type: String }) project_name: string | null;
  @ApiProperty({ type: PfmSpRefDto, nullable: true })
  primary_sp: PfmSpRefDto | null;
  @ApiProperty({ enum: ['Pending Review', 'Approved', 'Rejected'] })
  prms_status: string;
}

export class PfmSyncedResultsResponseDto {
  @ApiProperty({ type: [PfmSyncedResultRowDto] })
  items: PfmSyncedResultRowDto[];
  @ApiProperty({ description: 'Rows matching the filters, before paging.' })
  total: number;
  @ApiProperty() page: number;
  @ApiProperty() limit: number;
}
