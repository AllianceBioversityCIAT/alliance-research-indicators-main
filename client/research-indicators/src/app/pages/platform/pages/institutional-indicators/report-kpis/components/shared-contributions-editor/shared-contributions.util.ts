import { ReciprocalWarning, SharedContribution } from '@shared/interfaces/kpi-reporting.interface';
import { formatValue, parseReportValue, valueRuleError } from '../../kpi-report-page/report-page.util';

// @akili-spec institutional-performance/kpi-reporting T-19 — R-RPT-020, R-RPT-022, design §2.2.
// Pure helpers of the shared contributions: the typed drafts, their input rules and the payload. The server owns the stored sum
// (R-RPT-010); the sum shown here is a preview of what is typed, replaced by R2's value after the save.

type Metadata = Record<string, boolean | number | string | null>;

/** One entry as typed: the value stays text so the input rules can judge it (R-RPT-006). */
export interface SharedEntryDraft {
  value: string;
  description: string;
  orgUnitIds: number[];
}

export interface SharedEntryErrors {
  units?: string;
  value?: string;
  description?: string;
}

export const emptyDraft = (): SharedEntryDraft => ({ value: '', description: '', orgUnitIds: [] });

/** The stored entries as drafts, in the order R2 returned them (a reorder counts as a change, R-RPT-009). */
export const draftsOf = (entries: readonly SharedContribution[]): SharedEntryDraft[] =>
  entries.map(entry => ({ value: String(entry.value), description: entry.description, orgUnitIds: [...entry.orgUnitIds] }));

/** Errors per entry, same order as the drafts; an entry with none is `{}`. Every entry needs a unit, a value and a description. */
export function draftErrors(drafts: readonly SharedEntryDraft[], metadata: Metadata | null | undefined): SharedEntryErrors[] {
  return drafts.map(draft => {
    const errors: SharedEntryErrors = {};
    if (draft.orgUnitIds.length === 0) errors.units = 'Pick at least one unit';
    if (draft.value.trim() === '') errors.value = 'Enter the value shared';
    else {
      const rule = valueRuleError(draft.value, metadata);
      if (rule !== null) errors.value = rule;
    }
    if (draft.description.trim() === '') errors.description = 'Describe what was shared';
    return errors;
  });
}

export const hasErrors = (errors: readonly SharedEntryErrors[]): boolean => errors.some(error => Object.keys(error).length > 0);

/** The body of R3 / R4: only after `draftErrors` is clean, so every value parses. */
export const payloadOf = (drafts: readonly SharedEntryDraft[]): SharedContribution[] =>
  drafts.map(draft => ({
    value: parseReportValue(draft.value) as number,
    description: draft.description.trim(),
    orgUnitIds: [...draft.orgUnitIds]
  }));

/** What is typed, summed. Entries that do not parse yet count for nothing; four decimals at most, the unit rules' ceiling. */
export function previewSum(drafts: readonly SharedEntryDraft[]): number {
  const total = drafts.reduce((sum, draft) => sum + (parseReportValue(draft.value) ?? 0), 0);
  return Math.round(total * 10000) / 10000;
}

/** "Sum of your 2 shared contributions" (R-RPT-020). */
export const sumLine = (count: number): string => `Sum of your ${count} shared ${count === 1 ? 'contribution' : 'contributions'}`;

/** R-RPT-022 text, for one warning of R3 / R4: `unit` is the unit that is saving. */
export const warningText = (warning: ReciprocalWarning, unit: string, metadata: Metadata | null | undefined): string =>
  `${warning.unitName} already reported a shared contribution with ${unit} (${formatValue(warning.value, metadata)}). If it is the same result, do not add it again.`;
