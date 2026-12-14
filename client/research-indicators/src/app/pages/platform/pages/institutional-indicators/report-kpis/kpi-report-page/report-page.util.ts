import { KpiReportPage, PageReport } from '@shared/interfaces/kpi-reporting.interface';

// @akili-spec institutional-performance/kpi-reporting T-15 — R-RPT-006 AC.1 (input rules), R-RPT-007, R-RPT-013, design §8.1.
// Pure helpers of the KPI page. No number computed here that the server owns (R-RPT-010): only display text and input rules.

type Metadata = Record<string, boolean | number | string | null>;

/** The five states of "my department's report" that render a form or a read-only summary (R-RPT-014). */
export type ReportFormState = 'EDIT' | 'SUBMITTED_MEMBER' | 'ADMIN_EDIT' | 'CLOSED' | 'READ_ONLY';

export interface ReportViewContext {
  open: boolean;
  isEditor: boolean;
  reportingYear: number;
}

/**
 * State per persona (design §8.1), from the server's flags only: R2 `canEdit` and status, R0 `open` and `isEditor`.
 * Never from role ids. Closed (year or switch) wins over read-only so the banner and the state agree.
 */
export function reportFormState(report: PageReport, year: number, context: ReportViewContext): ReportFormState {
  if (year !== context.reportingYear || (!context.open && !context.isEditor)) return 'CLOSED';
  if (!report.canEdit) return 'READ_ONLY';
  if (context.isEditor) return 'ADMIN_EDIT';
  return report.status === 'SUBMITTED' ? 'SUBMITTED_MEMBER' : 'EDIT';
}

export const isBooleanUnit = (metadata: Metadata | null | undefined): boolean => metadata?.['value_type'] === 'boolean';
export const isPercentUnit = (metadata: Metadata | null | undefined): boolean => metadata?.['value_type'] === 'percent';

const NUMBER_TEXT = /^-?\d+(\.\d+)?$/;

const decimalsOf = (text: string): number => (text.split('.')[1] ?? '').replace(/0+$/, '').length;

/** The typed text as a number; null when blank or not a number. Yes/No arrives as "1" / "0". */
export function parseReportValue(text: string | null | undefined): number | null {
  const trimmed = (text ?? '').trim();
  return trimmed === '' || !NUMBER_TEXT.test(trimmed) ? null : Number(trimmed);
}

/**
 * The input rules of R-RPT-006 from the unit's control-list metadata (`value_type`, `min`, `max`, `decimals`), as the server applies
 * them. Blank is valid (a draft may be empty). Returns the message to show at the field, or null.
 */
export function valueRuleError(text: string | null | undefined, metadata: Metadata | null | undefined): string | null {
  const trimmed = (text ?? '').trim();
  if (trimmed === '') return null;
  if (isBooleanUnit(metadata)) return trimmed === '0' || trimmed === '1' ? null : 'Choose Yes or No';
  if (!NUMBER_TEXT.test(trimmed)) return 'Enter a number';
  const n = Number(trimmed);
  const min = metadata?.['min'];
  const max = metadata?.['max'];
  if (typeof min === 'number' && n < min) return `Must be at least ${min}`;
  if (typeof max === 'number' && n > max) return `Must be at most ${max}`;
  const configured = metadata?.['decimals'];
  const allowed = metadata?.['value_type'] === 'integer' ? 0 : typeof configured === 'number' ? Math.min(configured, 4) : 4;
  if (decimalsOf(trimmed) > allowed) return allowed === 0 ? 'Must be a whole number' : `At most ${allowed} decimal${allowed === 1 ? '' : 's'}`;
  return null;
}

/** A stored number in the KPI's unit: Yes/No for the boolean unit, % for percentage, "—" for nothing. */
export function formatValue(value: number | null | undefined, metadata: Metadata | null | undefined): string {
  if (value === null || value === undefined) return '—';
  if (isBooleanUnit(metadata)) return value === 1 ? 'Yes' : 'No';
  return isPercentUnit(metadata) ? `${value}%` : String(value);
}

/** "Oct 20, 2026" in the browser's zone; "" for a missing or unparseable ISO date. */
export function formatDate(iso: string | null | undefined): string {
  if (!iso) return '';
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

export const unitName = (unit: { acronym: string | null; name: string }): string => unit.acronym ?? unit.name;

/** "Last saved Oct 20, 2026 by Name · PISA" (R-RPT-005); the capacity reads Admin for an ODS edit. */
export function lastSavedLine(report: PageReport): string | null {
  if (!report.lastSavedAt) return null;
  const capacity = report.lastSavedCapacity === 'ADMIN' ? 'Admin' : unitName(report);
  const by = report.lastSavedBy ? ` by ${report.lastSavedBy}` : '';
  return `Last saved ${formatDate(report.lastSavedAt)}${by} · ${capacity}`;
}

/** "Sum of the targets of N units: Africa 4 · Americas 3" (R-RPT-013), from the server's unit targets. */
export function byUnitNote(byUnit: NonNullable<KpiReportPage['cards']['target']['byUnit']>): string {
  const parts = byUnit.map(u => `${unitName(u)} ${u.unitTarget ?? '—'}`);
  return `Sum of the targets of ${byUnit.length} units: ${parts.join(' · ')}`;
}

/** The server's error body, whichever of the envelope shapes it has (domain object, or `{ errors: <domain object> }`). */
export interface ReportError {
  description: string;
  field?: string;
  changedBy?: string;
  changedAt?: string | null;
  missing?: string[];
}

export function reportErrorOf(errorDetail: unknown): ReportError | null {
  if (errorDetail === null || typeof errorDetail !== 'object') return null;
  const record = errorDetail as Record<string, unknown>;
  const inner = record['errors'];
  const body = inner !== null && typeof inner === 'object' && !Array.isArray(inner) ? (inner as Record<string, unknown>) : record;
  return typeof body['description'] === 'string' ? (body as unknown as ReportError) : null;
}

const MISSING_TEXT: Record<string, string> = {
  value: 'a numeric value',
  description: 'an overall description',
  evidence: 'at least one file or link'
};

/** One message for a failed write (R-RPT-007: a single message lists every missing item). */
export function reportErrorText(errorDetail: unknown): string {
  const error = reportErrorOf(errorDetail);
  if (error?.missing?.length && !error.missing.every(key => error.description.includes(MISSING_TEXT[key] ?? key))) {
    return `To submit, add ${error.missing.map(key => MISSING_TEXT[key] ?? key).join(', ')}.`;
  }
  if (error) return error.description;
  if (typeof errorDetail === 'string' && errorDetail.trim() !== '') return errorDetail;
  if (Array.isArray(errorDetail))
    return errorDetail.filter(item => typeof item === 'string').join(' ') || 'The report could not be saved. Please try again.';
  return 'The report could not be saved. Please try again.';
}

/** For text placed in a global alert's `detail`, which renders HTML. */
export function escapeHtml(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}
