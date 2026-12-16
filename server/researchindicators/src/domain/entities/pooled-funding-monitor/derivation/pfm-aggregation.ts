import { PfmChipEnum } from '../enum/pfm-chip.enum';
import { PfmPrmsStatusEnum } from '../enum/pfm-prms-status.enum';
import { PfmScopeEnum } from '../enum/pfm-scope.enum';
import { PfmSyncedStatusEnum } from '../enum/pfm-synced-status.enum';
import type {
  PfmContributingProjectRow,
  PfmProjectDelegate,
  PfmProjectMapping,
  PfmMonitoredRow,
  PfmMonthlySync,
} from '../repositories/pooled-funding-monitor.repository';
import {
  derivePfmRow,
  matchesChip,
  PfmDerivedRow,
  rowRank,
} from './pfm-derivation';

// @akili-spec docs/specs/bilateral/prms-sync/pooled-funding-monitor — T-03

/**
 * Pure aggregation over derived rows (design DD-PFM-1): one derivation feeds
 * every number on the page (NFR-PFM-006). No DI, no DB.
 */

export interface PfmDerivedMonitoredRow {
  row: PfmMonitoredRow;
  d: PfmDerivedRow;
}

export const deriveMonitoredRows = (
  rows: PfmMonitoredRow[],
): PfmDerivedMonitoredRow[] =>
  rows.map((row) => ({ row, d: derivePfmRow(row) }));

// ---------------------------------------------------------------- pipeline

export enum PfmStageKeyEnum {
  MAPPING_NOT_STARTED = 'mapping_not_started',
  READY_TO_SYNC = 'ready_to_sync',
  PENDING_REVIEW = 'pending_review',
  APPROVED = 'approved',
  REJECTED = 'rejected',
  NO_SP_CONTRIBUTION = 'no_sp_contribution',
}

export type PfmStageGroup = 'in_star' | 'in_prms' | 'out_of_scope';

/** Display order of the six stages. */
export const PFM_STAGES: { key: PfmStageKeyEnum; group: PfmStageGroup }[] = [
  { key: PfmStageKeyEnum.MAPPING_NOT_STARTED, group: 'in_star' },
  { key: PfmStageKeyEnum.READY_TO_SYNC, group: 'in_star' },
  { key: PfmStageKeyEnum.PENDING_REVIEW, group: 'in_prms' },
  { key: PfmStageKeyEnum.APPROVED, group: 'in_prms' },
  { key: PfmStageKeyEnum.REJECTED, group: 'in_prms' },
  { key: PfmStageKeyEnum.NO_SP_CONTRIBUTION, group: 'out_of_scope' },
];

/**
 * R-PFM-006 precedence: (1) PRMS != Not sent -> its In-PRMS stage; (2) out of
 * scope; (3) In-STAR rules: Complete mapping is Ready to sync, anything else
 * is Mapping pending (started or not).
 */
export const assignPfmStage = (d: PfmDerivedRow): PfmStageKeyEnum => {
  switch (d.prmsStatus) {
    case PfmPrmsStatusEnum.PENDING_REVIEW:
      return PfmStageKeyEnum.PENDING_REVIEW;
    case PfmPrmsStatusEnum.APPROVED:
      return PfmStageKeyEnum.APPROVED;
    case PfmPrmsStatusEnum.REJECTED:
      return PfmStageKeyEnum.REJECTED;
    default:
      break;
  }
  if (d.isOutOfScope) return PfmStageKeyEnum.NO_SP_CONTRIBUTION;
  if (d.isReady) return PfmStageKeyEnum.READY_TO_SYNC;
  return PfmStageKeyEnum.MAPPING_NOT_STARTED;
};

export interface PfmPipeline {
  total: number;
  in_scope: number;
  not_synced: number;
  in_prms: number;
  out_of_scope: number;
  stages: { key: PfmStageKeyEnum; group: PfmStageGroup; value: number }[];
}

export const buildPfmPipeline = (
  rows: PfmDerivedMonitoredRow[],
): PfmPipeline => {
  const counts = new Map<PfmStageKeyEnum, number>();
  for (const { d } of rows) {
    const key = assignPfmStage(d);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const stages = PFM_STAGES.map((s) => ({
    ...s,
    value: counts.get(s.key) ?? 0,
  }));
  const sum = (group: PfmStageGroup): number =>
    stages.filter((s) => s.group === group).reduce((a, s) => a + s.value, 0);
  return {
    total: rows.length,
    in_scope: rows.filter(({ d }) => !d.isOutOfScope).length,
    not_synced: sum('in_star'),
    in_prms: sum('in_prms'),
    out_of_scope: sum('out_of_scope'),
    stages,
  };
};

// ---------------------------------------------------------------- summary

export interface PfmSpCoverage {
  code: string;
  name: string;
  synced: number;
  total: number;
}

/** R-PFM-007: primary SPs only; out-of-scope and no-primary rows excluded; by code. */
export const buildSpCoverage = (
  rows: PfmDerivedMonitoredRow[],
): PfmSpCoverage[] => {
  const byCode = new Map<string, PfmSpCoverage>();
  for (const { row, d } of rows) {
    if (d.isOutOfScope || !row.primary_sp) continue;
    const { code, name } = row.primary_sp;
    const entry = byCode.get(code) ?? { code, name, synced: 0, total: 0 };
    entry.total += 1;
    if (d.prmsStatus !== PfmPrmsStatusEnum.NOT_SENT) entry.synced += 1;
    byCode.set(code, entry);
  }
  return [...byCode.values()].sort((a, b) =>
    a.code < b.code ? -1 : a.code > b.code ? 1 : 0,
  );
};

export interface PfmSyncedType {
  id: number;
  name: string;
  synced: number;
}

/**
 * Stats tab: results already in PRMS (any review status), by result type, most first. Same set as
 * the In-PRMS slices of the PRMS status chart, so both add up to the same total.
 */
export const buildSyncedByType = (
  rows: PfmDerivedMonitoredRow[],
): PfmSyncedType[] => {
  const byId = new Map<number, PfmSyncedType>();
  for (const { row, d } of rows) {
    if (d.prmsStatus === PfmPrmsStatusEnum.NOT_SENT) continue;
    const entry = byId.get(row.indicator_id) ?? {
      id: row.indicator_id,
      name: row.indicator_name ?? `Type ${row.indicator_id}`,
      synced: 0,
    };
    entry.synced += 1;
    byId.set(row.indicator_id, entry);
  }
  return [...byId.values()].sort(
    (a, b) => b.synced - a.synced || a.name.localeCompare(b.name),
  );
};

export interface PfmSyncedFilters {
  /** Primary SP code: same rule as `buildSpCoverage` (primary only, out of scope excluded). */
  sp?: string;
  /** Indicator id: same rule as `buildSyncedByType`. */
  type?: number;
  /** PRMS review status: same count as the matching `pipeline.stages` value. */
  status?: PfmSyncedStatusEnum;
  /** Case-insensitive substring over code (with and without platform), title, project code and name. */
  search?: string;
}

const SYNCED_STATUS_TO_PRMS: Record<PfmSyncedStatusEnum, PfmPrmsStatusEnum> = {
  [PfmSyncedStatusEnum.APPROVED]: PfmPrmsStatusEnum.APPROVED,
  [PfmSyncedStatusEnum.PENDING_REVIEW]: PfmPrmsStatusEnum.PENDING_REVIEW,
  [PfmSyncedStatusEnum.REJECTED]: PfmPrmsStatusEnum.REJECTED,
};

const matchesSyncedSearch = (
  { row }: PfmDerivedMonitoredRow,
  needle: string,
): boolean =>
  [
    `${row.platform_code}-${row.result_official_code}`,
    `${row.platform_code} ${row.result_official_code}`,
    String(row.result_official_code),
    row.title,
    row.project_code,
    row.project_name,
  ].some((text) => text?.toLowerCase().includes(needle));

/**
 * Stats tab list "Results sent to CGIAR": rows already in PRMS (any review status), the same
 * set as the In-PRMS stages. Each filter reuses the rule of the card that offers it, so the
 * number a user clicks equals the list total it opens. Sorted newest update first (null last),
 * then official code desc.
 */
export const buildSyncedResults = (
  rows: PfmDerivedMonitoredRow[],
  f: PfmSyncedFilters,
): PfmDerivedMonitoredRow[] => {
  const needle = f.search?.trim().toLowerCase();
  return rows
    .filter(
      ({ row, d }) =>
        d.prmsStatus !== PfmPrmsStatusEnum.NOT_SENT &&
        (!f.sp ||
          (!d.isOutOfScope &&
            !!row.primary_sp &&
            row.primary_sp.code === f.sp)) &&
        (f.type == null || row.indicator_id === f.type) &&
        (!f.status || d.prmsStatus === SYNCED_STATUS_TO_PRMS[f.status]),
    )
    .filter((r) => !needle || matchesSyncedSearch(r, needle))
    .sort((a, b) => {
      const ta = a.row.updated_at?.getTime();
      const tb = b.row.updated_at?.getTime();
      if (ta !== tb) {
        if (ta == null) return 1;
        if (tb == null) return -1;
        return tb - ta;
      }
      return b.row.result_official_code - a.row.result_official_code;
    });
};

/** A contributing project of the scope and how many monitored results it has (coverage stage 1). */
export interface PfmPortfolioProject {
  code: string;
  name: string | null;
  lead_pi: string | null;
  status: string | null;
  delegates: PfmProjectDelegate[];
  results: number;
  /** Current-year bilateral mapping; null when the project has none. */
  mapping: PfmProjectMapping | null;
}

/**
 * The project's current-year mapping was inactivated: it reports no results this year. It is
 * listed (folder "no results") but no longer part of the portfolio the journey counts.
 */
export const isNoResultsDeclared = (p: {
  mapping?: PfmProjectMapping | null;
}): boolean => p.mapping?.is_active === false;

/** Most results first, then by code; projects without results last. */
export const buildPortfolioProjects = (
  projects: PfmContributingProjectRow[],
  rows: PfmDerivedMonitoredRow[],
): PfmPortfolioProject[] => {
  const perProject = new Map<string, number>();
  for (const { row } of rows) {
    perProject.set(
      row.project_code,
      (perProject.get(row.project_code) ?? 0) + 1,
    );
  }
  return projects
    .map((p) => ({
      ...p,
      mapping: p.mapping ?? null,
      results: perProject.get(p.code) ?? 0,
    }))
    .sort(
      (a, b) =>
        b.results - a.results ||
        (a.code < b.code ? -1 : a.code > b.code ? 1 : 0),
    );
};

/**
 * Coverage tab, "the journey of a result": five stages, each a subset of the one before.
 * 1 projects with / without results; 2 every result by STAR status; 3 approved results by
 * their CGIAR Portfolio answer; 4 contributing results by mapping; 5 mapped results by PRMS.
 */
export interface PfmJourney {
  projects: { total: number; with_results: number; without_results: number };
  /**
   * Draft includes Returned; Submitted includes Under review. `approved` is STAR only;
   * `completed_in_tip` is the TIP Knowledge Products, final in TIP (DD-PFM-40). Both move on.
   */
  star: {
    draft: number;
    submitted: number;
    approved: number;
    completed_in_tip: number;
  };
  /** Approved (or Completed in TIP) results only. */
  answer: { not_answered: number; contributes: number; no_sp: number };
  /** Approved results that contribute. */
  mapping: { incomplete: number; complete: number };
  /** Approved, contributing, mapped. `rejected` is the part of `synced` PRMS rejected. */
  sync: { ready: number; synced: number; rejected: number };
}

export const buildJourney = (
  rows: PfmDerivedMonitoredRow[],
  allProjects: PfmPortfolioProject[],
): PfmJourney => {
  // A project declared "no results this year" no longer contributes (its mapping is inactive).
  const projects = allProjects.filter((p) => !isNoResultsDeclared(p));
  const j: PfmJourney = {
    projects: {
      total: projects.length,
      with_results: projects.filter((p) => p.results > 0).length,
      without_results: projects.filter((p) => p.results === 0).length,
    },
    star: { draft: 0, submitted: 0, approved: 0, completed_in_tip: 0 },
    answer: { not_answered: 0, contributes: 0, no_sp: 0 },
    mapping: { incomplete: 0, complete: 0 },
    sync: { ready: 0, synced: 0, rejected: 0 },
  };
  // One path per result (deriveJourneyPath): the cards count it, the journey views list it.
  for (const { d } of rows) {
    const p = d.journey;
    j.star[p.star] += 1;
    if (p.answer) j.answer[p.answer] += 1;
    if (p.mapping) j.mapping[p.mapping] += 1;
    if (p.sync) j.sync[p.sync] += 1;
    if (p.sync === 'synced' && d.prmsStatus === PfmPrmsStatusEnum.REJECTED) {
      j.sync.rejected += 1;
    }
  }
  return j;
};

/** R-PFM-008: last six UTC calendar months incl. current, oldest first, zero-filled. */
export const buildMonthlySeries = (
  sparse: PfmMonthlySync[],
  now: Date,
): PfmMonthlySync[] => {
  const bySparse = new Map(sparse.map((m) => [m.month, m.synced]));
  const out: PfmMonthlySync[] = [];
  for (let back = 5; back >= 0; back--) {
    const dt = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - back, 1),
    );
    const month = `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}`;
    out.push({ month, synced: bySparse.get(month) ?? 0 });
  }
  return out;
};

/**
 * One contributing project's progress (coverage tab, "who is behind / whom to
 * contact"). `done` = in PRMS (any review status) or out of scope: a decision
 * has been taken on those results. `remaining` = total - done.
 */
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

/** Remaining desc (furthest behind first), then project code asc. */
export const buildProjectProgress = (
  rows: PfmDerivedMonitoredRow[],
): PfmProjectProgress[] => {
  const byCode = new Map<string, PfmProjectProgress>();
  for (const { row, d } of rows) {
    const p = byCode.get(row.project_code) ?? {
      code: row.project_code,
      name: row.project_name,
      lead_pi: row.lead_pi,
      total: 0,
      done: 0,
      remaining: 0,
      to_map: 0,
      ready: 0,
      in_prms: 0,
      out_of_scope: 0,
      pending_review: 0,
      approved: 0,
      rejected: 0,
    };
    p.total += 1;
    switch (assignPfmStage(d)) {
      case PfmStageKeyEnum.PENDING_REVIEW:
        p.in_prms += 1;
        p.pending_review += 1;
        break;
      case PfmStageKeyEnum.APPROVED:
        p.in_prms += 1;
        p.approved += 1;
        break;
      case PfmStageKeyEnum.REJECTED:
        p.in_prms += 1;
        p.rejected += 1;
        break;
      case PfmStageKeyEnum.NO_SP_CONTRIBUTION:
        p.out_of_scope += 1;
        break;
      case PfmStageKeyEnum.READY_TO_SYNC:
        p.ready += 1;
        break;
      default:
        p.to_map += 1;
    }
    p.done = p.in_prms + p.out_of_scope;
    p.remaining = p.total - p.done;
    byCode.set(row.project_code, p);
  }
  return [...byCode.values()].sort(
    (a, b) =>
      b.remaining - a.remaining ||
      (a.code < b.code ? -1 : a.code > b.code ? 1 : 0),
  );
};

export interface PfmRejectionReason {
  reason: string;
  count: number;
}

/** Text PRMS gave when it returned a result; one entry per distinct reason. */
export const PFM_NO_REASON = 'No reason given';

/** PRMS-rejected results grouped by justification: count desc, then reason asc. */
export const buildRejectionReasons = (
  rows: PfmDerivedMonitoredRow[],
): PfmRejectionReason[] => {
  const counts = new Map<string, number>();
  for (const { row, d } of rows) {
    if (d.prmsStatus !== PfmPrmsStatusEnum.REJECTED) continue;
    const reason = row.prms_justification?.trim() || PFM_NO_REASON;
    counts.set(reason, (counts.get(reason) ?? 0) + 1);
  }
  return [...counts.entries()]
    .map(([reason, count]) => ({ reason, count }))
    .sort(
      (a, b) =>
        b.count - a.count ||
        (a.reason < b.reason ? -1 : a.reason > b.reason ? 1 : 0),
    );
};

export interface PfmSummaryInput {
  scope: PfmScopeEnum;
  /** Derived rows of the scope set (no filters). */
  rows: PfmDerivedMonitoredRow[];
  /** countContributingProjects() */
  projectsTotal: number;
  /** findMonthlySyncs() output (sparse). */
  monthlySyncs: PfmMonthlySync[];
  /** findContributingProjects(): the scope's contributing projects, with or without results. */
  contributingProjects?: PfmContributingProjectRow[];
  /** DISTINCT results accepted this calendar year (cannot be summed from months). */
  syncedThisYear: number;
  /** The monitored report year (OICR.REPORTING_YEAR), for the page's copy. */
  reportYear?: number;
  isPiOfAny: boolean;
  /**
   * PI or active delegate of at least one project, contributing or not (the
   * access rule). Lets the page tell "your projects do not contribute" apart
   * from "you lead nothing". Defaults to `isPiOfAny`.
   */
  managesAnyProject?: boolean;
  now: Date;
}

export interface PfmSummary {
  scope: PfmScopeEnum;
  /** OICR.REPORTING_YEAR, the year every number of the page belongs to (DD-PFM-41). */
  report_year: number | null;
  is_pi_of_any: boolean;
  manages_any_project: boolean;
  kpis: {
    projects: number;
    projects_total: number;
    monitored: number;
    need_attention: number;
    synced: number;
    in_prms_scope: number;
  };
  pipeline: PfmPipeline;
  sp_coverage: PfmSpCoverage[];
  monthly: PfmMonthlySync[];
  synced_this_year: number;
  synced_by_type: PfmSyncedType[];
  journey: PfmJourney;
  portfolio_projects: PfmPortfolioProject[];
  project_progress: PfmProjectProgress[];
  prms_rejection_reasons: PfmRejectionReason[];
  /** Quick-view counts of the whole scope (no filters), so the coverage tab and the queue agree. */
  chip_counts: PfmChipCounts;
}

export const buildPfmSummary = (i: PfmSummaryInput): PfmSummary => {
  const portfolioProjects = buildPortfolioProjects(
    i.contributingProjects ?? [],
    i.rows,
  );
  return {
    scope: i.scope,
    report_year: i.reportYear ?? null,
    is_pi_of_any: i.isPiOfAny,
    manages_any_project: i.managesAnyProject ?? i.isPiOfAny,
    kpis: {
      projects: new Set(i.rows.map(({ row }) => row.project_code)).size,
      projects_total: i.projectsTotal,
      monitored: i.rows.length,
      need_attention: i.rows.filter(({ d }) => d.needsAttention).length,
      // Same rule as the Synced quick view: in PRMS and not rejected.
      synced: i.rows.filter(({ d }) => matchesChip(d, PfmChipEnum.SYNCED))
        .length,
      in_prms_scope: i.rows.filter(({ d }) => !d.isOutOfScope).length,
    },
    pipeline: buildPfmPipeline(i.rows),
    sp_coverage: buildSpCoverage(i.rows),
    monthly: buildMonthlySeries(i.monthlySyncs, i.now),
    synced_this_year: i.syncedThisYear,
    synced_by_type: buildSyncedByType(i.rows),
    journey: buildJourney(i.rows, portfolioProjects),
    portfolio_projects: portfolioProjects,
    project_progress: buildProjectProgress(i.rows),
    prms_rejection_reasons: buildRejectionReasons(i.rows),
    chip_counts: countPfmChips(i.rows),
  };
};

// ------------------------------------------------------------------ queue

export interface PfmQueueFilters {
  project?: string;
  sp?: string;
  type?: number;
  /** 'YYYY-MM': results with an ACCEPTED sync that UTC month (a Sync activity bar, DD-PFM-45). */
  synced_month?: string;
  chip?: PfmChipEnum;
}

/** Response key of each chip (design §4 chip_counts). */
export const PFM_CHIP_COUNT_KEYS = {
  [PfmChipEnum.ALL]: 'all',
  [PfmChipEnum.NEED_ATTENTION]: 'attention',
  [PfmChipEnum.MAPPING_INCOMPLETE]: 'mapping',
  [PfmChipEnum.READY_TO_SYNC]: 'ready',
  [PfmChipEnum.REJECTED]: 'prms_rejected',
  [PfmChipEnum.SYNCED]: 'synced',
  [PfmChipEnum.AWAITING_PI]: 'awaiting_pi',
  [PfmChipEnum.NO_SP_CONTRIBUTION]: 'no_sp',
  [PfmChipEnum.PRMS_PENDING]: 'prms_pending',
  [PfmChipEnum.PRMS_APPROVED]: 'prms_approved',
} as const;

/** Chips with a count in `chip_counts` (every chip but the journey views). */
export type PfmCountedChip = keyof typeof PFM_CHIP_COUNT_KEYS;

export type PfmChipCounts = Record<
  (typeof PFM_CHIP_COUNT_KEYS)[PfmCountedChip],
  number
>;

/** R-PFM-009: project / SP (primary OR contributing) / type, AND-combined. Chip not applied. */
export const applyPfmFilters = (
  rows: PfmDerivedMonitoredRow[],
  f: PfmQueueFilters,
): PfmDerivedMonitoredRow[] =>
  rows.filter(
    ({ row }) =>
      (!f.project || row.project_code === f.project) &&
      (!f.sp ||
        row.primary_sp?.code === f.sp ||
        row.contributing_sps.some((s) => s.code === f.sp)) &&
      (f.type == null || row.indicator_id === f.type) &&
      (!f.synced_month || row.synced_months.includes(f.synced_month)),
  );

export const applyPfmChip = (
  rows: PfmDerivedMonitoredRow[],
  chip: PfmChipEnum | undefined,
): PfmDerivedMonitoredRow[] =>
  chip ? rows.filter(({ d }) => matchesChip(d, chip)) : rows;

export const countPfmChips = (
  rows: PfmDerivedMonitoredRow[],
): PfmChipCounts => {
  const out = {} as PfmChipCounts;
  // Journey views are not counted here: the journey has its own numbers (DD-PFM-42).
  for (const chip of Object.keys(PFM_CHIP_COUNT_KEYS) as PfmCountedChip[]) {
    out[PFM_CHIP_COUNT_KEYS[chip]] = rows.filter(({ d }) =>
      matchesChip(d, chip),
    ).length;
  }
  return out;
};

export interface PfmGroup {
  code: string;
  name: string | null;
  lead_pi: string | null;
  donor: string | null;
  result_count: number;
  attention: number;
  counts: {
    approved: number;
    pending: number;
    rejected: number;
    out_of_scope: number;
    not_sent: number;
  };
}

/** R-PFM-011 flag copy. */
export const pfmAttentionFlag = (attention: number): string =>
  attention === 0
    ? 'All clear'
    : `${attention} ${attention === 1 ? 'needs' : 'need'} attention`;

/** Attention desc, then project code asc. */
export const buildPfmGroups = (rows: PfmDerivedMonitoredRow[]): PfmGroup[] => {
  const byProject = new Map<string, PfmGroup>();
  for (const { row, d } of rows) {
    const g = byProject.get(row.project_code) ?? {
      code: row.project_code,
      name: row.project_name,
      lead_pi: row.lead_pi,
      donor: row.donor,
      result_count: 0,
      attention: 0,
      counts: {
        approved: 0,
        pending: 0,
        rejected: 0,
        out_of_scope: 0,
        not_sent: 0,
      },
    };
    g.result_count += 1;
    if (d.needsAttention) g.attention += 1;
    switch (d.prmsStatus) {
      case PfmPrmsStatusEnum.APPROVED:
        g.counts.approved += 1;
        break;
      case PfmPrmsStatusEnum.PENDING_REVIEW:
        g.counts.pending += 1;
        break;
      case PfmPrmsStatusEnum.REJECTED:
        g.counts.rejected += 1;
        break;
      default:
        if (d.isOutOfScope) g.counts.out_of_scope += 1;
        else g.counts.not_sent += 1;
    }
    byProject.set(row.project_code, g);
  }
  return [...byProject.values()].sort(
    (a, b) =>
      b.attention - a.attention ||
      (a.code < b.code ? -1 : a.code > b.code ? 1 : 0),
  );
};

export interface PfmQueueAggregate {
  chip_counts: PfmChipCounts;
  groups: PfmGroup[];
  totals: { results: number; projects: number; monitored_total: number };
}

/**
 * R-PFM-010 order of operations: filters -> chip counts (filtered set) -> chip
 * -> groups + totals. `filter_options` are NOT built here: they come from the
 * scope set via the repository (design §4).
 * `monitored_total` = ALL monitored results of the scope set, unfiltered (the
 * "{total} flagged portfolio-wide" of R-PFM-015, same population as KPI card 2).
 */
export const buildPfmQueue = (
  scopeRows: PfmDerivedMonitoredRow[],
  f: PfmQueueFilters,
): PfmQueueAggregate => {
  const filtered = applyPfmFilters(scopeRows, f);
  const chip_counts = countPfmChips(filtered);
  const shown = applyPfmChip(filtered, f.chip);
  const groups = buildPfmGroups(shown);
  return {
    chip_counts,
    groups,
    totals: {
      results: shown.length,
      projects: groups.length,
      monitored_total: scopeRows.length,
    },
  };
};

/** Rows of one group, ranked (R-PFM-012), stable on ties. Used by the lazy-rows endpoint. */
export const rankPfmRows = (
  rows: PfmDerivedMonitoredRow[],
): PfmDerivedMonitoredRow[] =>
  rows
    .map((r, i) => ({ r, i }))
    .sort((a, b) => rowRank(a.r.d) - rowRank(b.r.d) || a.i - b.i)
    .map(({ r }) => r);
