// @akili-spec changes/pi-activity-digest/pi-digest-email
import type {
  PiDigestActorDto,
  PiDigestDelegateIdentityDto,
  PiDigestPayloadDto,
  PiDigestResultEventDto,
  PiDigestStatisticsDto,
} from '../dto/pi-digest-payload.dto';
import { PiDigestEventEnum } from '../enum/pi-digest-event.enum';
import {
  PiDigestEmailConfigException,
  PiDigestRenderException,
} from './pi-digest-email.errors';

export interface PiDigestEmailLine {
  text: string;
  linkLabel: string;
  url: string;
}

export interface PiDigestEmailOverviewItem {
  label: string;
  value: number;
}

export interface PiDigestEmailView {
  clientHost: string;
  periodLabel: string;
  subject: string;
  countsOnly: boolean;
  overview: PiDigestEmailOverviewItem[];
  actionRequired: PiDigestEmailLine[];
  activity: PiDigestEmailLine[];
  noResults: PiDigestEmailLine[];
  show: {
    actionRequired: boolean;
    activity: boolean;
    noResults: boolean;
  };
  openStarUrl: string;
  manageDelegatesUrl: string;
}

const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const;

const LABEL_ORDER = [
  'Submitted in TIP',
  'Approved',
  'Synchronized to PRMS',
] as const;

const KNOWN_EVENTS = new Set<string>(Object.values(PiDigestEventEnum));

const codeCollator = new Intl.Collator('en', { numeric: true });

interface UtcDay {
  day: number;
  month: string;
  year: number;
}

interface ResultGroup {
  resultCode: string;
  projectCode: string;
  events: PiDigestResultEventDto[];
}

interface DatedCode {
  at: number | null;
  code: string;
}

/**
 * Trim `ARI_CLIENT_HOST` and strip every trailing `/`.
 * Empty or unset throws `PiDigestEmailConfigException`.
 */
export function resolveClientHost(raw: string | undefined): string {
  const normalized = (raw ?? '').trim().replace(/\/+$/, '');
  if (normalized === '') {
    throw new PiDigestEmailConfigException();
  }
  return normalized;
}

/**
 * Pure view model. `clientHost` is already normalized by `resolveClientHost`.
 */
export function buildPiDigestEmailView(
  payload: PiDigestPayloadDto,
  clientHost: string,
): PiDigestEmailView {
  const periodLabel = formatPeriodLabel(
    payload.period.start,
    payload.period.end,
  );
  const actionRequired = buildActionRequired(payload, clientHost);
  const activity = buildActivity(payload, clientHost);
  const noResults = buildNoResults(payload);
  const countsOnly = payload.no_activity;
  return {
    clientHost,
    periodLabel,
    subject: `STAR Portfolio Digest | ${periodLabel}`,
    countsOnly,
    overview: buildOverview(payload.statistics),
    actionRequired,
    activity,
    noResults,
    show: {
      actionRequired: !countsOnly && actionRequired.length > 0,
      activity: !countsOnly && activity.length > 0,
      noResults: !countsOnly && noResults.length > 0,
    },
    openStarUrl: clientHost,
    manageDelegatesUrl: `${clientHost}/my-pi-delegates`,
  };
}

function formatPeriodLabel(startRaw: string, endRaw: string): string {
  const start = parsePeriodInstant(startRaw);
  const end = parsePeriodInstant(endRaw);
  const first = utcDay(start);
  // Half-open period: the last labelled day is the UTC date of end − 1 ms.
  const last = utcDay(new Date(end.getTime() - 1));
  if (
    first.year === last.year &&
    first.month === last.month &&
    first.day === last.day
  ) {
    return `${first.day} ${first.month} ${first.year}`;
  }
  if (first.year === last.year && first.month === last.month) {
    return `${first.day}-${last.day} ${first.month} ${first.year}`;
  }
  if (first.year === last.year) {
    return `${first.day} ${first.month} - ${last.day} ${last.month} ${first.year}`;
  }
  return `${first.day} ${first.month} ${first.year} - ${last.day} ${last.month} ${last.year}`;
}

function parsePeriodInstant(value: string): Date {
  if (typeof value !== 'string' || value.trim() === '') {
    throw new PiDigestRenderException('Unparsable period date');
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    throw new PiDigestRenderException('Unparsable period date');
  }
  return date;
}

function utcDay(date: Date): UtcDay {
  return {
    day: date.getUTCDate(),
    month: MONTHS[date.getUTCMonth()],
    year: date.getUTCFullYear(),
  };
}

function buildOverview(
  statistics: PiDigestStatisticsDto,
): PiDigestEmailOverviewItem[] {
  return [
    { label: 'Projects covered', value: statistics.projects_covered },
    {
      label: 'Projects with reporting activity',
      value: statistics.projects_with_activity,
    },
    {
      label: 'Projects with no results reported',
      value: statistics.projects_without_results.length,
    },
    {
      label: 'New results reported',
      value: statistics.new_results_in_period,
    },
    {
      label: 'Results synchronized to PRMS',
      value: statistics.results_synced_to_prms_in_period,
    },
    {
      label: 'Delegate changes',
      value: statistics.delegate_changes_in_period,
    },
  ];
}

function buildActionRequired(
  payload: PiDigestPayloadDto,
  clientHost: string,
): PiDigestEmailLine[] {
  const pending = [...payload.pending.results_pending_approval].sort(
    compareResultRefs,
  );
  const bilateral = [...payload.pending.bilateral_not_synced].sort(
    compareResultRefs,
  );
  const noDelegate = [...payload.pending.projects_without_delegate].sort(
    (a, b) => codeCollator.compare(a.project_code, b.project_code),
  );
  return [
    ...pending.map((item) =>
      linkedLine(
        joinSegments([
          `Project ${item.project_code}`,
          withIndicator(item.indicator, 'Awaiting Delegate Approval'),
        ]),
        'View Result',
        resultUrl(clientHost, item.result_code),
      ),
    ),
    ...bilateral.map((item) => {
      const phrase =
        item.source === 'TIP'
          ? 'Submitted in TIP Awaiting PRMS Synchronization'
          : 'Awaiting PRMS Synchronization';
      return linkedLine(
        joinSegments([
          `Project ${item.project_code}`,
          withIndicator(item.indicator, phrase),
        ]),
        'View Result',
        resultUrl(clientHost, item.result_code),
      );
    }),
    ...noDelegate.map((item) =>
      linkedLine(
        `Project ${item.project_code} | No Reporting Delegate Assigned`,
        'Manage Delegates',
        `${clientHost}/my-pi-delegates`,
      ),
    ),
  ];
}

function buildActivity(
  payload: PiDigestPayloadDto,
  clientHost: string,
): PiDigestEmailLine[] {
  const { block1, block4 } = buildResultBlocks(
    payload.updates.result_events,
    clientHost,
  );
  return [
    ...block1,
    ...buildDelegateLines(payload),
    ...buildNewProjectLines(payload),
    ...block4,
  ];
}

function buildResultBlocks(
  events: PiDigestResultEventDto[],
  clientHost: string,
): { block1: PiDigestEmailLine[]; block4: PiDigestEmailLine[] } {
  const block1: ResultGroup[] = [];
  const block4: ResultGroup[] = [];
  for (const group of groupByResult(events)) {
    const oicr = group.events.some(
      (event) => event.event === PiDigestEventEnum.OICR_APPROVED,
    );
    (oicr ? block4 : block1).push(group);
  }
  return {
    block1: sortGroups(block1).map((group) =>
      resultLine(group, clientHost, 'View Result'),
    ),
    block4: sortGroups(block4).map((group) =>
      resultLine(group, clientHost, 'View OICR'),
    ),
  };
}

function groupByResult(events: PiDigestResultEventDto[]): ResultGroup[] {
  const groups: ResultGroup[] = [];
  const byCode = new Map<string, ResultGroup>();
  for (const event of events) {
    assertKnownEvent(event.event);
    let group = byCode.get(event.result_code);
    if (!group) {
      group = {
        resultCode: event.result_code,
        projectCode: event.project_code,
        events: [],
      };
      byCode.set(event.result_code, group);
      groups.push(group);
    }
    group.events.push(event);
  }
  return groups;
}

function sortGroups(groups: ResultGroup[]): ResultGroup[] {
  return [...groups].sort((a, b) =>
    compareNewestThenCode(
      { at: latestInstant(a.events), code: a.resultCode },
      { at: latestInstant(b.events), code: b.resultCode },
    ),
  );
}

function resultLine(
  group: ResultGroup,
  clientHost: string,
  linkLabel: string,
): PiDigestEmailLine {
  const indicator = firstNonBlankIndicator(group.events);
  const labels = labelsOf(group.events);
  const middle = [indicator, labels].filter((part) => part !== '').join(' ');
  // The template appends ` | {{linkLabel}}` when url is set, so text stops before it.
  return linkedLine(
    joinSegments([`Project ${group.projectCode}`, middle]),
    linkLabel,
    resultUrl(clientHost, group.resultCode),
  );
}

function buildDelegateLines(payload: PiDigestPayloadDto): PiDigestEmailLine[] {
  const changes = [
    ...payload.updates.delegates_added.map((change) => ({
      change,
      verb: 'Added',
    })),
    ...payload.updates.delegates_removed.map((change) => ({
      change,
      verb: 'Removed',
    })),
  ];
  changes.sort((a, b) =>
    compareNewestThenCode(
      { at: eventInstant(a.change.at), code: a.change.project_code },
      { at: eventInstant(b.change.at), code: b.change.project_code },
    ),
  );
  return changes.map(({ change, verb }) =>
    plainLine(
      `Project ${change.project_code} | ${delegateName(change.delegate)} ${verb} as Reporting Delegate${actorClause(change.actor)}`,
    ),
  );
}

function buildNewProjectLines(
  payload: PiDigestPayloadDto,
): PiDigestEmailLine[] {
  const projects = [...payload.updates.new_projects].sort((a, b) =>
    codeCollator.compare(a.project_code, b.project_code),
  );
  return projects.map((project) => {
    const title = (project.project_title ?? '').trim();
    const suffix = title === '' ? '' : `: ${title}`;
    return plainLine(
      `Project ${project.project_code} | New Project Assigned${suffix}`,
    );
  });
}

function buildNoResults(payload: PiDigestPayloadDto): PiDigestEmailLine[] {
  const projects = [...payload.statistics.projects_without_results].sort(
    (a, b) => codeCollator.compare(a.project_code, b.project_code),
  );
  return projects.map((project) => {
    const title = (project.project_title ?? '').trim();
    const text =
      title === ''
        ? `Project ${project.project_code}`
        : `Project ${project.project_code} — ${title}`;
    return plainLine(text);
  });
}

function labelsOf(events: PiDigestResultEventDto[]): string {
  const raw = events.map((event) => eventLabel(event.event));
  const distinct = uniqueInFixedOrder(raw);
  return joinLabels(distinct);
}

function uniqueInFixedOrder(labels: string[]): string[] {
  return LABEL_ORDER.filter((label) => labels.includes(label));
}

function joinLabels(labels: string[]): string {
  if (labels.length <= 1) return labels[0] ?? '';
  if (labels.length === 2) return `${labels[0]} and ${labels[1]}`;
  return `${labels.slice(0, -1).join(', ')} and ${labels[labels.length - 1]}`;
}

function eventLabel(event: string): string {
  switch (event) {
    case PiDigestEventEnum.COMPLETED_IN_TIP:
      return 'Submitted in TIP';
    case PiDigestEventEnum.APPROVED:
    case PiDigestEventEnum.OICR_APPROVED:
      return 'Approved';
    case PiDigestEventEnum.SYNCED_TO_PRMS:
      return 'Synchronized to PRMS';
    default:
      throw new PiDigestRenderException(`Unknown digest event: ${event}`);
  }
}

function assertKnownEvent(event: string): void {
  if (!KNOWN_EVENTS.has(event)) {
    throw new PiDigestRenderException(`Unknown digest event: ${event}`);
  }
}

/**
 * First non-blank indicator in payload order. The first event may be blank.
 */
function firstNonBlankIndicator(events: PiDigestResultEventDto[]): string {
  for (const event of events) {
    const indicator = shortIndicator(event.indicator);
    if (indicator !== '') return indicator;
  }
  return '';
}

function shortIndicator(name: string): string {
  const trimmed = (name ?? '').trim();
  if (trimmed === '') return '';
  const match = trimmed.match(/\(([^)]*)\)\s*$/);
  if (!match) return trimmed;
  const abbreviation = match[1].trim();
  return abbreviation === '' ? trimmed : abbreviation;
}

function withIndicator(indicator: string, phrase: string): string {
  const short = shortIndicator(indicator);
  return short === '' ? phrase : `${short} ${phrase}`;
}

function delegateName(delegate: PiDigestDelegateIdentityDto): string {
  const name = (delegate.name ?? '').trim();
  if (name !== '') return name;
  const email = (delegate.email ?? '').trim();
  if (email !== '') return email;
  return 'A delegate';
}

function actorClause(actor: PiDigestActorDto): string {
  const name = (actor?.name ?? '').trim();
  return name === '' ? '' : ` by ${name}`;
}

function latestInstant(events: PiDigestResultEventDto[]): number | null {
  let latest: number | null = null;
  for (const event of events) {
    const instant = eventInstant(event.at);
    if (instant === null) continue;
    if (latest === null || instant > latest) latest = instant;
  }
  return latest;
}

function eventInstant(at: string): number | null {
  if (at == null || at.trim() === '') return null;
  const time = new Date(at).getTime();
  return Number.isNaN(time) ? null : time;
}

/**
 * Newest valid instant first. A blank or unparsable instant sorts after
 * every valid one, then by code — a comparator, not a ±∞ sentinel, so the
 * direction of the date comparison cannot pull an invalid instant forward.
 */
function compareNewestThenCode(a: DatedCode, b: DatedCode): number {
  const aAt = a.at;
  const bAt = b.at;
  if (aAt !== null && bAt === null) return -1;
  if (aAt === null && bAt !== null) return 1;
  if (aAt !== null && bAt !== null && aAt !== bAt) return bAt - aAt;
  return codeCollator.compare(a.code, b.code);
}

function compareResultRefs(
  a: { project_code: string; result_code: string },
  b: { project_code: string; result_code: string },
): number {
  const byProject = codeCollator.compare(a.project_code, b.project_code);
  if (byProject !== 0) return byProject;
  return codeCollator.compare(a.result_code, b.result_code);
}

function resultUrl(clientHost: string, resultCode: string): string {
  return `${clientHost}/result/${resultCode}/general-information`;
}

function joinSegments(parts: string[]): string {
  return parts.filter((part) => part !== '').join(' | ');
}

function linkedLine(
  text: string,
  linkLabel: string,
  url: string,
): PiDigestEmailLine {
  return { text, linkLabel, url };
}

function plainLine(text: string): PiDigestEmailLine {
  return { text, linkLabel: '', url: '' };
}
