import { KpiChangeAction, KpiChangeEntry } from '@shared/interfaces/institutional-kpis.interface';

// @akili-spec institutional-performance/institutional-indicators T-17 — design §4 (K8); R-KPI-014.
// Display helpers of the History dialog. The server's `changes` pass through untouched, so this reads what is there and
// shows anything it does not know instead of dropping it.

const ACTION_LABELS: Record<KpiChangeAction, string> = {
  seed: 'Seeded',
  create: 'Created',
  update: 'Updated',
  move: 'Moved to another indicator',
  delete: 'Deleted',
  carry_forward: 'Carried forward',
  deadline: 'Reporting deadline changed',
  publish: 'Published',
  unpublish: 'Back to draft'
};

const FIELD_LABELS: Record<string, string> = {
  code: 'KPI Id',
  indicatorElementId: 'Indicator',
  objectiveId: 'Objective',
  statement: 'Statement',
  calculationMethod: 'Calculation method',
  unitValueId: 'Unit of measure',
  directionValueId: 'Direction',
  frequencyValueId: 'Frequency',
  levelValueId: 'KPI level',
  baseline: 'Baseline',
  targetValue: 'Target',
  previousTarget: 'Previous target',
  targetMode: 'Target mode',
  presentToSmt: 'To present to SMT',
  jointReporting: 'Joint reporting',
  dataSource: 'Data source',
  evidence: 'Evidence',
  comments: 'Comments',
  owners: 'KPI owners',
  custodians: 'KPI custodians',
  units: 'Contributing units',
  unitTargets: 'Unit targets',
  readiness: 'Readiness',
  legacyOwnerText: 'Owner in the tracking tool',
  rowVersion: 'Row version',
  carriedFromYear: 'Carried from year',
  reportingDeadline: 'Reporting deadline',
  coercions: 'Adjusted automatically'
};

const EMPTY = 'empty';

/** Fields the dialog never shows: `rowVersion` is internal bookkeeping. */
const HIDDEN_FIELDS = new Set(['rowVersion']);

/** The editor's field order; a key not listed here is shown after these, in the order it arrived. */
const FIELD_ORDER = [
  'reportingDeadline',
  'carriedFromYear',
  'code',
  'indicatorElementId',
  'objectiveId',
  'statement',
  'calculationMethod',
  'unitValueId',
  'baseline',
  'targetValue',
  'previousTarget',
  'frequencyValueId',
  'directionValueId',
  'dataSource',
  'evidence',
  'targetMode',
  'unitTargets',
  'owners',
  'custodians',
  'levelValueId',
  'presentToSmt',
  'jointReporting',
  'units',
  'comments',
  'readiness',
  'legacyOwnerText',
  'coercions'
];

export function actionLabel(action: string): string {
  return ACTION_LABELS[action as KpiChangeAction] ?? action;
}

/** `presentToSmt` -> `Present to smt` when the field has no label of its own. */
export function fieldLabel(key: string): string {
  if (FIELD_LABELS[key]) return FIELD_LABELS[key];
  const spaced = key
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/_/g, ' ')
    .toLowerCase();
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

function itemText(item: unknown): string {
  if (item === null || item === undefined) return EMPTY;
  if (typeof item === 'object') {
    const record = item as Record<string, unknown>;
    if ('orgUnitId' in record) {
      const target = record['unitTarget'];
      return target === null || target === undefined
        ? `unit ${String(record['orgUnitId'])}`
        : `unit ${String(record['orgUnitId'])}: ${String(target)}`;
    }
    return JSON.stringify(item);
  }
  return String(item);
}

/** A stored value as text. Empty is spelled out; lists are comma separated; a boolean reads Yes or No. */
export function valueText(value: unknown, key = ''): string {
  if (value === null || value === undefined || value === '') return EMPTY;
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (Array.isArray(value)) {
    if (value.length === 0) return EMPTY;
    // `coercions` lists the fields the server adjusted.
    return value.map(item => (key === 'coercions' && typeof item === 'string' ? fieldLabel(item) : itemText(item))).join(', ');
  }
  return itemText(value);
}

export interface KpiHistoryLine {
  label: string;
  text: string;
}

export interface KpiHistoryView {
  id: number;
  kpiId: number | null;
  /** Null on a deadline entry: it belongs to no KPI. */
  code: string | null;
  title: string;
  by: string;
  at: string;
  lines: KpiHistoryLine[];
}

type Side = 'old' | 'new';

/** The server's readable text for one side when it has one, else the stored value spelled out. */
function sideText(entry: KpiChangeEntry, key: string, side: Side, stored: unknown): string {
  return entry.display?.[key]?.[side] ?? valueText(stored, key);
}

function lineOf(entry: KpiChangeEntry, key: string, change: { old: unknown; new: unknown } | undefined): KpiHistoryLine {
  const label = fieldLabel(key);
  const { old, new: next } = change ?? { old: null, new: null };
  if (key === 'coercions') return { label, text: valueText(next, key) };
  // A delete holds the snapshot as it was; a create or carry forward holds what was set.
  if (entry.action === 'delete') return { label, text: sideText(entry, key, 'old', old) };
  if (entry.action === 'create' || entry.action === 'carry_forward' || entry.action === 'seed')
    return { label, text: sideText(entry, key, 'new', next) };
  return { label, text: `${sideText(entry, key, 'old', old)} → ${sideText(entry, key, 'new', next)}` };
}

function orderOf(key: string): number {
  const index = FIELD_ORDER.indexOf(key);
  return index === -1 ? FIELD_ORDER.length : index;
}

/** Visible keys in the editor's order. `code` is the badge already, so it shows only when it differs. */
function visibleKeys(entry: KpiChangeEntry, changes: Record<string, { old: unknown; new: unknown }>): string[] {
  return Object.keys(changes)
    .filter(key => !HIDDEN_FIELDS.has(key))
    .filter(key => key !== 'code' || (changes[key]?.new ?? changes[key]?.old) !== entry.code)
    .map((key, position) => ({ key, position }))
    .sort((a, b) => orderOf(a.key) - orderOf(b.key) || a.position - b.position)
    .map(item => item.key);
}

export function toHistoryView(entry: KpiChangeEntry): KpiHistoryView {
  const changes = entry.changes && typeof entry.changes === 'object' ? entry.changes : {};
  return {
    id: entry.id,
    kpiId: entry.kpiId,
    code: entry.kpiId === null ? null : entry.code,
    title: actionLabel(entry.action),
    by: entry.by && entry.by.trim() !== '' ? entry.by : 'Unknown user',
    at: entry.at,
    lines: visibleKeys(entry, changes).map(key => lineOf(entry, key, changes[key]))
  };
}

/** Newest first. The id breaks a tie between entries written in the same second. */
export function sortNewestFirst(entries: readonly KpiChangeEntry[]): KpiChangeEntry[] {
  return [...entries].sort((a, b) => {
    const byTime = Date.parse(b.at) - Date.parse(a.at);
    return Number.isNaN(byTime) || byTime === 0 ? b.id - a.id : byTime;
  });
}

/** The "All KPIs" option's value: a select cannot show an option whose value is null. */
export const ALL_KPIS = 0;

export interface KpiHistoryFilterOption {
  /** The KPI identity id; `ALL_KPIS` is "All KPIs". */
  kpiId: number;
  label: string;
}

/** One option per KPI found in the entries (deleted KPIs included), ordered by Id text, after "All KPIs". */
export function historyFilterOptions(entries: readonly KpiChangeEntry[]): KpiHistoryFilterOption[] {
  const found = new Map<number, string>();
  for (const entry of entries) {
    if (entry.kpiId !== null && !found.has(entry.kpiId)) found.set(entry.kpiId, entry.code ?? `KPI ${entry.kpiId}`);
  }
  const options = [...found.entries()]
    .map(([kpiId, label]) => ({ kpiId, label }))
    .sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true }));
  return [{ kpiId: ALL_KPIS, label: 'All KPIs' }, ...options];
}

export function filterHistory(entries: readonly KpiChangeEntry[], kpiId: number): KpiChangeEntry[] {
  return kpiId === ALL_KPIS ? [...entries] : entries.filter(entry => entry.kpiId === kpiId);
}

/** Local date and time. Falls back to the raw text when it does not parse. */
export function historyTime(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? iso : date.toLocaleString();
}
