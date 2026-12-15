import { environment } from '@envs/environment';
import { StatusConfig } from '@shared/interfaces/result-config.interface';
// @akili-spec docs/specs/bilateral/prms-sync/pooled-funding-monitor — T-07
// Wire types of design §4, mirrored from the server DTOs/enums in
// server/researchindicators/src/domain/entities/pooled-funding-monitor/. Read-only feature.

export const PFM_SCOPES = ['mine', 'all'] as const;
export type PfmScope = (typeof PFM_SCOPES)[number];

/**
 * 'coverage' is the Overview tab (it merges the old Portfolio coverage and Results queue tabs); the
 * slug stays 'coverage' so links and saved return states that carry ?tab=coverage keep working.
 */
export const PFM_TABS = ['coverage', 'stats'] as const;
export type PfmTab = (typeof PFM_TABS)[number];

/**
 * Tabs hidden per environment. Every tab shows in every environment today (owner 2026-12-07: the
 * Overview is visible in production too); the hook stays so a tab can be held back again. Hidden
 * tabs are left out of the strip, a URL or a return state cannot open them, and the page starts
 * on the first visible tab.
 */
// eslint-disable-next-line @typescript-eslint/no-unused-vars
export const pfmHiddenTabs = (_production: boolean): readonly PfmTab[] => [];
export const PFM_HIDDEN_TABS: readonly PfmTab[] = pfmHiddenTabs(environment.production);
export const PFM_VISIBLE_TABS: readonly PfmTab[] = PFM_TABS.filter(tab => !PFM_HIDDEN_TABS.includes(tab));
export const isPfmTabVisible = (tab: string | null | undefined): tab is PfmTab =>
  (PFM_VISIBLE_TABS as readonly string[]).includes(tab ?? '');

export const PFM_CHIPS = ['all', 'need_attention', 'mapping_incomplete', 'ready_to_sync', 'rejected', 'synced', 'awaiting_pi', 'no_sp_contribution', 'prms_pending', 'prms_approved',
  // One view per journey card: the queue lists exactly what the card counts (server DD-PFM-42).
  'journey_draft', 'journey_submitted', 'journey_approved', 'journey_completed_in_tip', 'journey_not_answered', 'journey_contributes',
  'journey_no_sp', 'journey_mapping_incomplete', 'journey_mapping_complete', 'journey_ready', 'journey_synced'] as const;
export type PfmChip = (typeof PFM_CHIPS)[number];

export const PFM_STAR_LABELS = ['Draft', 'Submitted', 'Under review', 'Approved', 'Returned'] as const;
export type PfmStarLabel = (typeof PFM_STAR_LABELS)[number];

export const PFM_MAPPING_STATES = ['Pending', 'Complete', 'No SP contribution'] as const;
export type PfmMappingState = (typeof PFM_MAPPING_STATES)[number];

export const PFM_PRMS_STATUSES = ['Not sent', 'Pending Review', 'Approved', 'Rejected'] as const;
export type PfmPrmsStatus = (typeof PFM_PRMS_STATUSES)[number];

export type PfmPipelineGroup = 'in_star' | 'in_prms' | 'out_of_scope';

// ─── Summary ────────────────────────────────────────────────────────────────
export interface PfmKpis {
  projects: number;
  projects_total: number;
  monitored: number;
  need_attention: number;
  synced: number;
  in_prms_scope: number;
}

export interface PfmPipelineStage {
  key: string;
  group: PfmPipelineGroup;
  value: number;
}

export interface PfmPipeline {
  total: number;
  in_scope: number;
  not_synced: number;
  in_prms: number;
  out_of_scope: number;
  stages: PfmPipelineStage[];
}

export interface PfmSpCoverage {
  code: string;
  name: string;
  synced: number;
  total: number;
}

/** Results already in PRMS of one result type (indicator). */
export interface PfmSyncedType {
  id: number;
  name: string;
  synced: number;
}

/** Coverage tab, "the journey of a result": five stages, each a subset of the one before. */
export interface PfmJourney {
  projects: { total: number; with_results: number; without_results: number };
  /**
   * Draft includes Returned; Submitted includes Under review. `approved` is STAR only;
   * `completed_in_tip` are the TIP knowledge products (final in TIP). Optional: older servers omit it.
   */
  star: { draft: number; submitted: number; approved: number; completed_in_tip?: number };
  /** Approved (or Completed in TIP) results only. */
  answer: { not_answered: number; contributes: number; no_sp: number };
  /** Approved results that contribute. */
  mapping: { incomplete: number; complete: number };
  /** Approved, contributing, mapped. `rejected` is the part of `synced` PRMS rejected. */
  sync: { ready: number; synced: number; rejected: number };
}

/** Which projects the coverage stage 1 table shows. */
export type PfmProjectsFilter = 'all' | 'with' | 'without';

/** A contributing project of the scope, with or without results. */
export interface PfmPortfolioProject {
  code: string;
  name: string | null;
  lead_pi: string | null;
  /** Contract status (Ongoing, Completed…), as My Projects shows it. */
  status: string | null;
  delegates: PfmProjectDelegate[];
  results: number;
  /**
   * The project's bilateral mapping of the current year (Bilateral Mapping). Inactive = declared
   * "no results this year": the project stays in the no-results folder. Null = no mapping, so it
   * cannot be marked.
   */
  mapping?: PfmProjectMapping | null;
}

/** The current-year bilateral mapping of a project, with its last status change. */
export interface PfmProjectMapping {
  id: number;
  is_active: boolean;
  justification: string | null;
  changed_at: string | null;
  changed_by: string | null;
}

/** The project was declared "no results this year": its current-year mapping is inactive. */
export const isNoResultsDeclared = (p: { mapping?: PfmProjectMapping | null }): boolean => p.mapping?.is_active === false;

/** A PI delegate as My PI Delegates shows it. */
export interface PfmProjectDelegate {
  name: string;
  email: string | null;
  is_active: boolean;
}

export interface PfmMonthly {
  /** 'YYYY-MM' */
  month: string;
  synced: number;
}

/** One contributing project's progress. `done` = in PRMS (any review status) or out of scope. */
export interface PfmProjectProgress {
  code: string;
  name: string | null;
  lead_pi: string | null;
  total: number;
  done: number;
  remaining: number;
  /** Mapping pending or incomplete. */
  to_map: number;
  /** Mapping complete, not in PRMS yet. */
  ready: number;
  in_prms: number;
  out_of_scope: number;
  pending_review: number;
  approved: number;
  rejected: number;
}

export interface PfmRejectionReason {
  reason: string;
  count: number;
}

export interface PfmSummary {
  scope: PfmScope;
  is_pi_of_any: boolean;
  /** PI or delegate of at least one project, contributing or not. Optional: older servers omit it. */
  manages_any_project?: boolean;
  kpis: PfmKpis;
  pipeline: PfmPipeline;
  sp_coverage: PfmSpCoverage[];
  monthly: PfmMonthly[];
  synced_this_year: number;
  /** OICR.REPORTING_YEAR, the year the page counts. Optional: older servers omit it. */
  report_year?: number | null;
  /** Results already in PRMS by result type, most first. Optional: older servers omit it. */
  synced_by_type?: PfmSyncedType[];
  /** Coverage tab stages. Optional: older servers omit it. */
  journey?: PfmJourney;
  /** Contributing projects, most results first. Optional: older servers omit it. */
  portfolio_projects?: PfmPortfolioProject[];
  /** Furthest behind (most remaining) first. Optional: absent from a server older than the coverage redesign. */
  project_progress?: PfmProjectProgress[];
  prms_rejection_reasons?: PfmRejectionReason[];
  /** Quick-view counts of the whole scope (no filters). Optional: older servers omit it. */
  chip_counts?: PfmChipCounts;
}

// ─── Queue ──────────────────────────────────────────────────────────────────
export interface PfmCodeName {
  code: string;
  name: string;
}

export interface PfmSpGroupOption {
  category: string;
  items: PfmCodeName[];
}

export interface PfmTypeOption {
  id: number;
  name: string;
}

export interface PfmFilterOptions {
  projects: PfmCodeName[];
  science_programs: PfmSpGroupOption[];
  types: PfmTypeOption[];
}

export interface PfmChipCounts {
  all: number;
  attention: number;
  mapping: number;
  ready: number;
  prms_rejected: number;
  synced: number;
  /** Not approved by the PI in STAR yet (in scope, not in PRMS). Optional: older servers omit it. */
  awaiting_pi?: number;
  /** No SP contribution, not in PRMS. Optional: older servers omit it. */
  no_sp?: number;
  /** In PRMS, pending review / approved (Synced = both). Optional: older servers omit them. */
  prms_pending?: number;
  prms_approved?: number;
}

export interface PfmGroupCounts {
  approved: number;
  pending: number;
  rejected: number;
  out_of_scope: number;
  not_sent: number;
}

export interface PfmGroup {
  code: string;
  name: string | null;
  lead_pi: string | null;
  donor: string | null;
  result_count: number;
  attention: number;
  counts: PfmGroupCounts;
}

export interface PfmTotals {
  results: number;
  projects: number;
  monitored_total: number;
}

export interface PfmQueue {
  filter_options: PfmFilterOptions;
  chip_counts: PfmChipCounts;
  groups: PfmGroup[];
  totals: PfmTotals;
}

export interface PfmSpRef {
  code: string;
  name: string;
  color: string | null;
}

export interface PfmScienceProgram {
  code: string;
  name: string;
  primary: boolean;
  color: string | null;
}

export interface PfmResultRow {
  /** Platform + official code, e.g. 'STAR-1234'. */
  result_code: string;
  platform_code: string;
  /** Reported in another platform (TIP). Optional: older servers omit it. */
  is_external?: boolean;
  official_code: number;
  report_year: number;
  /** Active snapshot years, newest first. */
  snapshot_years: number[];
  title: string | null;
  type: string | null;
  /** Creator display name; null when the server could not resolve one. */
  creator: string | null;
  star_label: PfmStarLabel;
  star_status_id: number;
  /** result_status.name: the text the Results Center shows for this status; null when unresolved. */
  star_status_name: string | null;
  /** result_status.config (same shape the Results Center colours its status tag from); null when unset. */
  star_status_config: StatusConfig | null;
  /** result_status.description: tooltip text of the STAR status tag; null when unset. */
  star_status_description: string | null;
  pi_line: string;
  /** "Approved dd Mon yyyy" when approved with a date; null otherwise. */
  star_approved_label: string | null;
  /** Every active SP, primary first; `color` is the SP accent (null when unset). */
  science_programs: PfmScienceProgram[];
  mapping_state: PfmMappingState;
  mapping_note: string;
  sp_line: string;
  primary_sp: PfmSpRef | null;
  contributing: PfmSpRef[];
  prms_status: PfmPrmsStatus;
  prms_hint: string;
  /**
   * Server-formatted UTC display label ("dd Mon, HH:mm", or "—" when null) — NOT an
   * ISO date. Render as-is; never parse or re-format it.
   */
  updated_at: string;
  /** Same instant as ISO-8601 UTC, for sorting only; null when unknown. Optional: older servers omit it. */
  updated_at_iso?: string | null;
}

// ─── Client-side state shapes ───────────────────────────────────────────────
export interface PfmFilters {
  project: string | null;
  sp: string | null;
  type: number | null;
  /** 'YYYY-MM': results synced to PRMS that UTC month (opened from a Sync activity bar). */
  synced_month?: string | null;
}

/** Query accepted by /queue and /queue/projects/:projectCode/results. */
export interface PfmQueueQuery {
  scope: PfmScope;
  project?: string | null;
  sp?: string | null;
  type?: number | null;
  synced_month?: string | null;
  chip?: PfmChip | null;
}

// ─── Results sent to CGIAR (Stats tab) ──────────────────────────────────────
/** PRMS review status a Stats chart can filter the sent-results list by. */
export type PfmSentStatus = 'approved' | 'pending_review' | 'rejected';

export interface PfmSyncedResultRow {
  /** `${platform_code}-${official_code}` */
  result_code: string;
  platform_code: string;
  /** TIP result. */
  is_external: boolean;
  official_code: number;
  report_year: number;
  snapshot_years: number[];
  star_status_id: number;
  title: string | null;
  indicator_id: number;
  /** Indicator name. */
  type: string | null;
  project_code: string;
  project_name: string | null;
  primary_sp: { code: string; name: string; color: string | null } | null;
  prms_status: Exclude<PfmPrmsStatus, 'Not sent'>;
}

export interface PfmSyncedResultsPage {
  items: PfmSyncedResultRow[];
  total: number;
  page: number;
  limit: number;
}

export interface PfmSyncedResultsQuery {
  scope: PfmScope;
  sp?: string | null;
  type?: number | null;
  status?: PfmSentStatus | null;
  search?: string | null;
  page: number;
  limit: number;
}

/** The three "What requires your attention" folders of the Overview tab. */
export const PFM_ATTENTION_TABS = ['nores', 'notsent', 'rej'] as const;
export type PfmAttentionTab = (typeof PFM_ATTENTION_TABS)[number];

/** What a Stats chart row filters the sent-results list by; `count` is the number the row showed. */
export type PfmSentFilter =
  | { kind: 'sp'; value: string; label: string; count: number }
  | { kind: 'type'; value: number; label: string; count: number }
  | { kind: 'status'; value: PfmSentStatus; label: string; count: number };

export interface PfmSectionState {
  loading: boolean;
  error: boolean;
}

/** `?a=1&b=2` from the query, omitting null / undefined / '' values. '' when nothing remains. */
export function pfmQueryString(query: PfmQueueQuery | { scope: PfmScope }): string {
  const parts = Object.entries(query as Record<string, string | number | null | undefined>)
    .filter(([, v]) => v !== null && v !== undefined && v !== '')
    .map(([k, v]) => `${k}=${encodeURIComponent(v as string | number)}`);
  return parts.length ? `?${parts.join('&')}` : '';
}
