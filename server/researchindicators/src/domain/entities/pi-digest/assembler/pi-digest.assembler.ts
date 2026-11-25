// @akili-spec changes/pi-activity-digest/pi-digest-aggregation
import type {
  PiDigestBilateralNotSyncedDto,
  PiDigestDelegateChangeDto,
  PiDigestDelegatesPerProjectDto,
  PiDigestPayloadDto,
  PiDigestProjectRefDto,
  PiDigestResultEventDto,
  PiDigestResultRefDto,
} from '../dto/pi-digest-payload.dto';
import { PiDigestEventEnum } from '../enum/pi-digest-event.enum';
import type { PiDigestPeriodBounds } from '../period/pi-digest-period';
import type {
  PiDigestBilateralRow,
  PiDigestCounterRow,
  PiDigestDelegateHistoryRow,
  PiDigestPendingRows,
  PiDigestPortfolioRow,
  PiDigestResultEventRow,
  PiDigestResultRefRow,
} from '../repositories/pi-digest.repository';

/** Q1–Q7 results, already scoped. The assembler does not query. */
export interface PiDigestAssemblerRows {
  /** Q1 portfolio. A carnet with no row here produces no payload. */
  portfolio: PiDigestPortfolioRow[];
  /** Q2 delegate assigns and revokes in the period. */
  delegateHistory: PiDigestDelegateHistoryRow[];
  /** Q3 approved and OICR-approved events. */
  statusEvents: PiDigestResultEventRow[];
  /** Q4 TIP completions. `at` is the TIP arrival date. */
  tipCompletions: PiDigestResultEventRow[];
  /** Q5 PRMS acceptances. */
  prmsAccepted: PiDigestResultEventRow[];
  /** Q6 per-project counters. A missing project means zero live results. */
  resultCounters: PiDigestCounterRow[];
  /** Q7 pending approval and bilateral rows. State at generation time. */
  pending: PiDigestPendingRows;
}

interface ProjectSignals {
  hasDelegateChange: boolean;
  hasEvent: boolean;
  hasPending: boolean;
}

interface CarnetRows {
  history: PiDigestDelegateHistoryRow[];
  events: PiDigestResultEventRow[];
  approvals: PiDigestResultRefRow[];
  bilateral: PiDigestBilateralRow[];
}

/**
 * Rows to one payload per PI carnet.
 * An empty portfolio returns no payload. A single-PI 404 is the caller's.
 */
export function assemblePiDigests(
  rows: PiDigestAssemblerRows,
  period: PiDigestPeriodBounds,
  reportingYear: number,
): PiDigestPayloadDto[] {
  const historyByCarnet = groupByCarnet(rows.delegateHistory);
  const eventsByCarnet = groupByCarnet([
    ...rows.statusEvents,
    ...rows.tipCompletions,
    ...rows.prmsAccepted,
  ]);
  const approvalsByCarnet = groupByCarnet(
    rows.pending.results_pending_approval,
  );
  const bilateralByCarnet = groupByCarnet(rows.pending.bilateral_not_synced);
  const counters = indexCounters(rows.resultCounters);

  return groupPortfolio(rows.portfolio).map((projects) => {
    const carnet = projects[0].carnet;
    return assembleOne(
      projects,
      {
        history: historyByCarnet.get(carnet) ?? [],
        events: eventsByCarnet.get(carnet) ?? [],
        approvals: approvalsByCarnet.get(carnet) ?? [],
        bilateral: bilateralByCarnet.get(carnet) ?? [],
      },
      counters,
      period,
      reportingYear,
    );
  });
}

/**
 * Activity is a delegate change, a result event, a pending result, zero
 * active delegates, or a contract created in `[start, end)`.
 */
function projectHasActivity(
  project: PiDigestPortfolioRow,
  signals: ProjectSignals,
  period: PiDigestPeriodBounds,
): boolean {
  if (project.active_delegate_count === 0) return true;
  if (isNewProject(project.project_created_at, period)) return true;
  return signals.hasDelegateChange || signals.hasEvent || signals.hasPending;
}

function assembleOne(
  projects: PiDigestPortfolioRow[],
  bucket: CarnetRows,
  counters: Map<string, PiDigestCounterRow>,
  period: PiDigestPeriodBounds,
  reportingYear: number,
): PiDigestPayloadDto {
  const identity = projects[0];
  const owned = new Set(projects.map((project) => project.project_code));
  const history = bucket.history.filter((row) => owned.has(row.project_code));
  const rawEvents = bucket.events.filter((row) => owned.has(row.project_code));
  const approvals = bucket.approvals.filter((row) =>
    owned.has(row.project_code),
  );
  const bilateral = bucket.bilateral.filter((row) =>
    owned.has(row.project_code),
  );

  const signalsFor = (project: PiDigestPortfolioRow): ProjectSignals => ({
    hasDelegateChange: history.some(
      (row) => row.project_code === project.project_code,
    ),
    hasEvent: rawEvents.some(
      (row) => row.project_code === project.project_code,
    ),
    hasPending:
      approvals.some((row) => row.project_code === project.project_code) ||
      bilateral.some((row) => row.project_code === project.project_code),
  });
  const isActiveProject = (project: PiDigestPortfolioRow): boolean =>
    projectHasActivity(project, signalsFor(project), period);
  const projectIsActive = (projectCode: string): boolean => {
    const project = projects.find((item) => item.project_code === projectCode);
    return project != null && isActiveProject(project);
  };

  const updates = {
    delegates_added: history
      .filter(
        (row) => row.action === 'assign' && projectIsActive(row.project_code),
      )
      .map(toDelegateChange),
    delegates_removed: history
      .filter(
        (row) => row.action === 'revoke' && projectIsActive(row.project_code),
      )
      .map(toDelegateChange),
    new_projects: projects
      .filter(
        (project) =>
          isActiveProject(project) &&
          isNewProject(project.project_created_at, period),
      )
      .map(toProjectRef),
    result_events: dedupEvents(rawEvents)
      .filter((row) => projectIsActive(row.project_code))
      .map(toResultEvent),
  };
  const pending = {
    results_pending_approval: approvals
      .filter((row) => projectIsActive(row.project_code))
      .map(toResultRef),
    bilateral_not_synced: bilateral
      .filter((row) => projectIsActive(row.project_code))
      .map(toBilateral),
    projects_without_delegate: projects
      .filter(
        (project) =>
          isActiveProject(project) && project.active_delegate_count === 0,
      )
      .map(toProjectRef),
  };

  let newResults = 0;
  let submitted = 0;
  let withActivity = 0;
  const withoutResults: PiDigestProjectRefDto[] = [];
  const delegatesPerProject: PiDigestDelegatesPerProjectDto[] = [];
  for (const project of projects) {
    const counter = countersFor(counters, project);
    newResults += counter.newInPeriod;
    submitted += counter.submitted;
    if (counter.newInPeriod === 0) withoutResults.push(toProjectRef(project));
    if (isActiveProject(project)) withActivity += 1;
    delegatesPerProject.push({
      project_code: project.project_code,
      project_title: text(project.project_title),
      delegates: project.active_delegate_count,
    });
  }
  const synced = updates.result_events.filter(
    (event) => event.event === PiDigestEventEnum.SYNCED_TO_PRMS,
  ).length;
  const noActivity =
    updates.delegates_added.length === 0 &&
    updates.delegates_removed.length === 0 &&
    updates.new_projects.length === 0 &&
    updates.result_events.length === 0 &&
    pending.results_pending_approval.length === 0 &&
    pending.bilateral_not_synced.length === 0 &&
    pending.projects_without_delegate.length === 0;

  return {
    pi: {
      carnet: identity.carnet,
      sec_user_id: identity.sec_user_id,
      name: identity.name,
      email: identity.email,
    },
    period: {
      start: period.start.toISOString(),
      end: period.end.toISOString(),
    },
    no_activity: noActivity,
    updates,
    statistics: {
      projects_covered: projects.length,
      projects_with_activity: withActivity,
      projects_without_results: withoutResults,
      new_results_in_period: newResults,
      results_synced_to_prms_in_period: synced,
      delegate_changes_in_period: history.length,
      delegates_per_project: delegatesPerProject,
      results_submitted_reporting_year: submitted,
      reporting_year: reportingYear,
    },
    pending,
  };
}

/**
 * Q6 returns no row when a project has no live result. Both counters are 0
 * for that project, so it stays in `projects_without_results`.
 */
function countersFor(
  counters: Map<string, PiDigestCounterRow>,
  project: PiDigestPortfolioRow,
): { newInPeriod: number; submitted: number } {
  const row = counters.get(projectKey(project.carnet, project.project_code));
  return {
    newInPeriod: row?.new_in_period ?? 0,
    submitted: row?.submitted_reporting_year ?? 0,
  };
}

/** One entry per live result and event type. The latest timestamp wins. */
function dedupEvents(
  events: PiDigestResultEventRow[],
): PiDigestResultEventRow[] {
  const best = new Map<string, PiDigestResultEventRow>();
  const order: string[] = [];
  for (const event of events) {
    const id = `${event.result_id}\0${event.event}`;
    const current = best.get(id);
    if (!current) {
      best.set(id, event);
      order.push(id);
      continue;
    }
    if (stamp(event.at) > stamp(current.at)) best.set(id, event);
  }
  return order.map((id) => best.get(id));
}

function isNewProject(
  createdAt: string | null,
  period: PiDigestPeriodBounds,
): boolean {
  if (createdAt == null) return false;
  const time = new Date(createdAt).getTime();
  if (Number.isNaN(time)) return false;
  return time >= period.start.getTime() && time < period.end.getTime();
}

function groupPortfolio(
  portfolio: PiDigestPortfolioRow[],
): PiDigestPortfolioRow[][] {
  const groups = new Map<string, PiDigestPortfolioRow[]>();
  for (const row of portfolio) {
    let projects = groups.get(row.carnet);
    if (!projects) {
      projects = [];
      groups.set(row.carnet, projects);
    }
    const alreadyListed = projects.some(
      (item) => item.project_code === row.project_code,
    );
    if (!alreadyListed) projects.push(row);
  }
  return [...groups.values()];
}

function groupByCarnet<T extends { carnet: string }>(
  items: T[],
): Map<string, T[]> {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const list = groups.get(item.carnet);
    if (list) list.push(item);
    else groups.set(item.carnet, [item]);
  }
  return groups;
}

function indexCounters(
  rows: PiDigestCounterRow[],
): Map<string, PiDigestCounterRow> {
  const counters = new Map<string, PiDigestCounterRow>();
  for (const row of rows) {
    const id = projectKey(row.carnet, row.project_code);
    if (!counters.has(id)) counters.set(id, row);
  }
  return counters;
}

function toProjectRef(project: PiDigestPortfolioRow): PiDigestProjectRefDto {
  return {
    project_code: project.project_code,
    project_title: text(project.project_title),
  };
}

function toDelegateChange(
  row: PiDigestDelegateHistoryRow,
): PiDigestDelegateChangeDto {
  return {
    project_code: row.project_code,
    project_title: text(row.project_title),
    delegate: { name: row.delegate_name, email: row.delegate_email },
    actor: { name: row.actor_name },
    at: text(row.at),
  };
}

function toResultEvent(row: PiDigestResultEventRow): PiDigestResultEventDto {
  return {
    project_code: row.project_code,
    result_code: row.result_code,
    result_title: text(row.result_title),
    indicator: text(row.indicator),
    event: row.event,
    at: text(row.at),
  };
}

function toResultRef(row: PiDigestResultRefRow): PiDigestResultRefDto {
  return {
    project_code: row.project_code,
    result_code: row.result_code,
    result_title: text(row.result_title),
    indicator: text(row.indicator),
  };
}

function toBilateral(row: PiDigestBilateralRow): PiDigestBilateralNotSyncedDto {
  return { ...toResultRef(row), source: row.source };
}

function text(value: string | null): string {
  return value ?? '';
}

function stamp(at: string | null): number {
  if (at == null || at === '') return Number.NEGATIVE_INFINITY;
  const time = new Date(at).getTime();
  return Number.isNaN(time) ? Number.NEGATIVE_INFINITY : time;
}

function projectKey(carnet: string, projectCode: string): string {
  return `${carnet}\0${projectCode}`;
}
