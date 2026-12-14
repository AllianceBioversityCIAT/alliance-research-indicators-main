import { ControlListValue } from '@shared/interfaces/control-lists.interface';
import { KpiConflictPayload, KpiValueView } from '@shared/interfaces/institutional-kpis.interface';
import { FrameworkElement, FrameworkObjective, FrameworkView } from '@shared/interfaces/strategy-framework.interface';
import { frameworkErrorOf } from '../framework/utils/framework-error.util';
import { KpiCompletenessItem, KpiMetadataScalar, KpiRuleCode, KpiValueRef } from './kpi-rules.types';

// @akili-spec institutional-performance/institutional-indicators T-16 — design §6.4; R-KPI-007, 008, 015, 019.
// Pure helpers of the KPI editor: option building, messages, request errors. Rules live in kpi-rules.ts.

export interface KpiOption {
  id: number;
  label: string;
  isActive: boolean;
  metadata: Record<string, KpiMetadataScalar>;
}

export interface KpiIndicatorOption {
  id: number;
  label: string;
  code: string;
}

export interface KpiObjectiveOption {
  id: number;
  label: string;
  linked: boolean;
}

export const VALUE_TYPES = ['percent', 'integer', 'decimal', 'score', 'boolean'];

/** `kpi.unit_of_measure` needs `value_type`; `kpi.level` needs `allows_smt` (R-KPI-008, rev 3). */
function hasRequiredMetadata(listKey: string, metadata: Record<string, KpiMetadataScalar>): boolean {
  if (listKey === 'kpi.unit_of_measure') return typeof metadata['value_type'] === 'string' && VALUE_TYPES.includes(metadata['value_type']);
  if (listKey === 'kpi.level') return typeof metadata['allows_smt'] === 'boolean';
  return true;
}

/**
 * The options of one control list: the active values (the read already filters), minus a value lacking required
 * metadata, plus the value the KPI already stores (shown "(inactive)" when it was deactivated; R-KPI-008 AC.2).
 */
export function buildKpiOptions(listKey: string, values: ControlListValue[], stored: KpiValueView | null): KpiOption[] {
  const options = values
    .filter(value => value.isActive && hasRequiredMetadata(listKey, value.metadata ?? {}))
    .sort((a, b) => a.displayOrder - b.displayOrder)
    .map(value => ({ id: value.id, label: value.value, isActive: true, metadata: value.metadata ?? {} }));
  if (stored && !options.some(option => option.id === stored.id)) {
    options.push({
      id: stored.id,
      label: stored.isActive ? stored.label : `${stored.label} (inactive)`,
      isActive: stored.isActive,
      metadata: stored.metadata
    });
  }
  return options;
}

/** The rules' view of a value (id -> ref). Labels are not carried: the rules never read them (R-KPI-008). */
export function toValueRefs(listKey: string, options: KpiOption[]): Record<number, KpiValueRef> {
  return Object.fromEntries(options.map(option => [option.id, { listKey, isActive: option.isActive, metadata: option.metadata }]));
}

/** Indicator-level elements of the portfolio, labelled `code name — parent code parent name`. */
export function buildIndicatorOptions(
  framework: FrameworkView | null,
  storedIndicator: { id: number; code: string; name: string } | null
): KpiIndicatorOption[] {
  const options: KpiIndicatorOption[] = [];
  if (framework) {
    const indicatorLevels = new Set(framework.levels.filter(level => level.isIndicatorLevel).map(level => level.id));
    const byId = new Map<number, FrameworkElement>(framework.elements.map(element => [element.id, element]));
    framework.elements
      .filter(element => indicatorLevels.has(element.levelId))
      .forEach(element => {
        const parent = element.parentId === null ? null : (byId.get(element.parentId) ?? null);
        const label = `${element.code} ${element.name}`;
        options.push({ id: element.id, code: element.code, label: parent ? `${label} — ${parent.code} ${parent.name}` : label });
      });
  }
  if (storedIndicator && !options.some(option => option.id === storedIndicator.id)) {
    options.push({ id: storedIndicator.id, code: storedIndicator.code, label: `${storedIndicator.code} ${storedIndicator.name}` });
  }
  return options.sort((a, b) => a.code.localeCompare(b.code, undefined, { numeric: true }));
}

/** True when the objective is linked to the indicator (its `elements` contain the indicator id). */
export function isObjectiveLinked(objective: FrameworkObjective, indicatorId: number | null): boolean {
  return indicatorId !== null && objective.elements.some(element => element.id === indicatorId);
}

/**
 * Only the objectives linked to the indicator (R-KPI-007, amended 2026-12-07). No indicator: nothing. The objective the form currently holds
 * stays listed when it is not linked, suffixed with the indicator code, so a stored value is never silently dropped.
 */
export function buildObjectiveOptions(
  objectives: FrameworkObjective[],
  indicatorId: number | null,
  indicatorCode: string | null = null,
  currentId: number | null = null
): KpiObjectiveOption[] {
  if (indicatorId === null) return [];
  const label = (objective: FrameworkObjective) => `${objective.code} ${objective.statement}`;
  const options: KpiObjectiveOption[] = objectives
    .filter(objective => isObjectiveLinked(objective, indicatorId))
    .sort((a, b) => a.code.localeCompare(b.code, undefined, { numeric: true }))
    .map(objective => ({ id: objective.id, label: label(objective), linked: true }));
  const current = currentId === null || options.some(option => option.id === currentId) ? undefined : objectives.find(item => item.id === currentId);
  if (current) options.push({ id: current.id, label: `${label(current)} (not linked to ${indicatorCode ?? 'the indicator'})`, linked: false });
  return options;
}

/** Exactly one linked objective is preselected when none is chosen (R-KPI-007). */
export function preselectObjective(options: KpiObjectiveOption[]): number | null {
  const linked = options.filter(item => item.linked);
  return linked.length === 1 ? linked[0].id : null;
}

export function parseTarget(text: string | null | undefined): number | null {
  if (text === null || text === undefined) return null;
  const trimmed = String(text).trim();
  if (trimmed === '' || !/^-?\d+(\.\d+)?$/.test(trimmed)) return null;
  return Number(trimmed);
}

export function numberText(value: number | null): string {
  return value === null || value === undefined ? '' : String(value);
}

/** A stored 1/0 read through the unit's `value_type` (D-KPI-5, amended). */
export function targetDisplay(value: number | null, metadata: Record<string, KpiMetadataScalar> | null): string {
  if (value === null) return '';
  if (metadata?.['value_type'] === 'boolean') return value === 1 ? 'Yes' : 'No';
  return String(value);
}

/** One user-facing message for a rule code on a target, from the unit's metadata. */
export function ruleMessage(rule: KpiRuleCode, metadata: Record<string, KpiMetadataScalar> | null): string {
  const min = metadata?.['min'];
  const max = metadata?.['max'];
  switch (rule) {
    case 'above_max':
      return `Must be at most ${String(max)}`;
    case 'below_min':
      return `Must be at least ${String(min)}`;
    case 'too_many_decimals': {
      const decimals =
        metadata?.['value_type'] === 'integer' ? 0 : Math.min(typeof metadata?.['decimals'] === 'number' ? metadata['decimals'] : 4, 4);
      return decimals === 0 ? 'Must be a whole number' : `At most ${decimals} decimal${decimals === 1 ? '' : 's'}`;
    }
    case 'not_yes_no':
      return 'Choose Yes or No';
    case 'not_a_number':
      return 'Enter a number';
    default:
      return 'This value is not valid';
  }
}

/** The label of one missing item, as the server's list rows word it (R-KPI-006). */
export function completenessLabel(item: KpiCompletenessItem, year: number, unitName: (orgUnitId: number | undefined) => string): string {
  switch (item.key) {
    case 'objective':
      return 'objective';
    case 'unit_of_measure':
      return 'unit of measure';
    case 'baseline':
      return 'baseline';
    case 'target':
      return `${year} target`;
    case 'unit_target':
      return `Target missing for ${item.count} unit(s)`;
    case 'direction':
      return 'direction';
    case 'frequency':
      return 'frequency';
    case 'owner':
      return 'KPI owner';
    case 'custodian':
      return 'KPI custodian';
    case 'level':
      return 'KPI level';
    case 'smt':
      return 'To present to SMT';
    case 'contributing_unit':
      return 'contributing unit';
    case 'unit_not_in_structure':
      return `${unitName(item.orgUnitId)} (not in the ${year} structure)`;
  }
}

/** The 409 payload of a write, whichever of the response shapes `errorDetail` has (design §4). */
export function conflictOf(errorDetail: unknown): KpiConflictPayload | null {
  if (errorDetail === null || typeof errorDetail !== 'object') return null;
  const record = errorDetail as Record<string, unknown>;
  const inner = record['errors'];
  const body = inner !== null && typeof inner === 'object' && !Array.isArray(inner) ? (inner as Record<string, unknown>) : record;
  return typeof body['description'] === 'string' ? (body as unknown as KpiConflictPayload) : null;
}

/**
 * R-RPT-001: the message of a Publish / Back to draft 409. The server's description already names the missing items or the report
 * count; the `missing` list is appended only when the description does not carry it, so the items are always shown.
 */
export function statusConflictText(conflict: KpiConflictPayload): string {
  const missing = Array.isArray(conflict.missing) ? conflict.missing : [];
  if (missing.length === 0 || missing.every(item => conflict.description.includes(item))) return conflict.description;
  return `${conflict.description} Missing: ${missing.join(', ')}.`;
}

/** `hh:mm` in the browser's zone from the response's ISO `changedAt` (design §6.4). Null when absent or unparseable. */
export function clockOf(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export function versionConflictText(conflict: KpiConflictPayload): string {
  const time = clockOf(conflict.changedAt);
  if (!conflict.changedBy || !time) return conflict.description;
  return `This KPI was changed by ${conflict.changedBy} at ${time}. Reload to see their changes.`;
}

/** A 400 lists every field error (`errors.errors[]`); anything else falls back to one message. */
export function saveErrorOf(errorDetail: unknown): string {
  const conflict = conflictOf(errorDetail) as (KpiConflictPayload & { errors?: { message?: string }[] }) | null;
  const list = conflict?.errors;
  if (Array.isArray(list) && list.length > 0) {
    const messages = list.map(item => item?.message).filter((message): message is string => typeof message === 'string' && message !== '');
    if (messages.length > 0) return messages.join(' ');
  }
  return frameworkErrorOf(errorDetail);
}

/** For text placed in an alert's `detail`, which the global alert renders as HTML. */
export function escapeHtml(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}
