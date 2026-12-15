// @akili-spec institutional-performance/kpi-reporting
/**
 * Pure field rules of the report write pipeline (design 5.1 steps 4-5):
 * `validate` (R-RPT-006) and `missingForSubmit` (R-RPT-007). No DI, no database.
 * The value follows the unit-of-measure METADATA (`value_type`, `min`, `max`,
 * `decimals`), never its label or code (K-005, child 4 R-KPI-004 principle).
 */

export type ReportRuleCode =
  | 'not_a_number'
  | 'below_min'
  | 'above_max'
  | 'too_many_decimals'
  | 'not_yes_no'
  | 'out_of_range'
  | 'value_with_entries'
  | 'entries_not_joint'
  | 'unit_required'
  | 'own_unit'
  | 'unit_not_in_structure'
  | 'duplicate_unit'
  | 'entry_value_required'
  | 'description_required';

export type SubmitMissingKey = 'value' | 'description' | 'evidence';

/** What the write pipeline loaded for the KPI-year (design 5.1 step 2). */
export interface ReportSnapshot {
  /** Metadata of the KPI-year's unit of measure. */
  unitMetadata: Record<string, boolean | number | string | null>;
  isStar: boolean;
  /** The KPI-year's joint reporting flag: entries are refused when false (B-7). */
  jointReporting: boolean;
  /** The report's own unit: it cannot be named in an entry (R-RPT-020). */
  ownUnitId: number;
  /** Of the units the entries name, those with a version covering the reporting year (B-7). */
  structureUnitIds: readonly number[];
  /** Carried for traceability only; the rules never read them. */
  unitLabel?: string;
  unitCode?: string;
}

export interface ReportRuleError {
  field: 'value' | 'sharedContributions';
  rule: ReportRuleCode;
  /** Zero-based position of the failing entry (`sharedContributions` only). */
  index?: number;
  /** The rule failed on the SUM of the entries, not on a typed value (A-7). */
  ofSum?: true;
}

/** One shared contribution as the rules see it (R-RPT-020). */
export interface SharedContributionInput {
  value: number | null;
  description: string | null;
  orgUnitIds: number[];
}

export interface ReportInput {
  value?: number | null;
  sharedContributions?: SharedContributionInput[];
  description?: string | null;
  evidenceCount?: number;
}

/** An entry stored in another unit's report, as the reciprocal check reads it (design 5.6). */
export interface ReciprocalCandidate {
  /** The unit whose report holds the entry (any status). */
  reportUnitId: number;
  entryId: number;
  value: number;
  orgUnitIds: readonly number[];
}

/** Input of `reciprocalWarnings`: pure data, the service does the reads. */
export interface ReciprocalInput {
  /** The saved report's unit and ALL its sub-units in the reporting year. */
  ownUnitIds: readonly number[];
  /** The entries of the report being saved or submitted. */
  entries: ReadonlyArray<Pick<SharedContributionInput, 'orgUnitIds'>>;
  /** The entries stored in the reports of the units those entries name. */
  candidates: readonly ReciprocalCandidate[];
}

/** Storage scale of a report value (design 5.1 step 1: at most 4 decimals). */
const MAX_DECIMALS = 4;

/** `decimal(18,4)` holds 14 integer digits: |x| < 1e14. */
const STORAGE_LIMIT = 1e14;

/** Sum of the entry values, in decimal (4-decimal scale), never binary float drift. */
export const sumOfEntries = (
  entries: ReadonlyArray<Pick<SharedContributionInput, 'value'>>,
): number =>
  Number(
    entries.reduce((sum, entry) => sum + (entry.value ?? 0), 0).toFixed(4),
  );

const decimalsOf = (n: number): number => {
  const text = n.toFixed(10).replace(/0+$/, '');
  const dot = text.indexOf('.');
  return dot === -1 ? 0 : text.length - dot - 1;
};

export class ReportRules {
  /**
   * Field rules (design 5.1 step 4). Without entries: the typed value follows
   * the unit-of-measure metadata; an empty value is allowed (draft). With
   * entries [I2]: no typed value, joint reporting required (B-7), and each
   * entry needs units (not the own unit, all in the reporting year structure,
   * none twice), a value by the unit rules and a description; then the SUM
   * follows the unit rules too (A-7). Every failure is returned, in entry order.
   */
  validate(
    snapshot: ReportSnapshot,
    input: Pick<ReportInput, 'value' | 'sharedContributions'>,
  ): ReportRuleError[] {
    const entries = input.sharedContributions ?? [];
    if (entries.length === 0) {
      const value = input.value;
      if (value === null || value === undefined) return [];
      const rule = this.checkValue(value, snapshot.unitMetadata);
      return rule === null ? [] : [{ field: 'value', rule }];
    }
    if (!snapshot.jointReporting) {
      return [{ field: 'sharedContributions', rule: 'entries_not_joint' }];
    }
    const errors: ReportRuleError[] = [];
    if (input.value !== null && input.value !== undefined) {
      errors.push({ field: 'value', rule: 'value_with_entries' });
    }
    let valuesOk = true;
    entries.forEach((entry, index) => {
      const fail = (rule: ReportRuleCode) =>
        errors.push({ field: 'sharedContributions', rule, index });
      if (entry.orgUnitIds.length === 0) fail('unit_required');
      if (entry.orgUnitIds.includes(snapshot.ownUnitId)) fail('own_unit');
      if (
        entry.orgUnitIds.some(
          (id) =>
            id !== snapshot.ownUnitId &&
            !snapshot.structureUnitIds.includes(id),
        )
      ) {
        fail('unit_not_in_structure');
      }
      if (new Set(entry.orgUnitIds).size !== entry.orgUnitIds.length) {
        fail('duplicate_unit');
      }
      if (entry.value === null || entry.value === undefined) {
        valuesOk = false;
        fail('entry_value_required');
      } else {
        const rule = this.checkValue(entry.value, snapshot.unitMetadata);
        if (rule !== null) {
          valuesOk = false;
          fail(rule);
        }
      }
      if (!entry.description || entry.description.trim() === '') {
        fail('description_required');
      }
    });
    if (valuesOk) {
      const sum = sumOfEntries(entries);
      const rule =
        Math.abs(sum) >= STORAGE_LIMIT
          ? 'out_of_range'
          : this.checkValue(sum, snapshot.unitMetadata);
      if (rule !== null) errors.push({ field: 'value', rule, ofSum: true });
    }
    return errors;
  }

  /** Ordered missing items for R4 (R-RPT-007). Evidence is checked only when required (I3). */
  missingForSubmit(
    snapshot: ReportSnapshot,
    input: ReportInput,
    opts: { evidenceRequired: boolean },
  ): SubmitMissingKey[] {
    const missing: SubmitMissingKey[] = [];
    if (
      !snapshot.isStar &&
      (input.value === null || input.value === undefined)
    ) {
      missing.push('value');
    }
    if (!input.description || input.description.trim() === '') {
      missing.push('description');
    }
    if (
      opts.evidenceRequired &&
      !snapshot.isStar &&
      (input.evidenceCount ?? 0) < 1
    ) {
      missing.push('evidence');
    }
    return missing;
  }

  /**
   * Reciprocal warnings (design 5.6, R-RPT-022): for each unit X an entry
   * names, X's stored entries (any status) that name this unit or a sub-unit
   * of it. One `{ unitId, value }` per such X entry, ordered by the first
   * entry that names X, then by X's entry order as given. NEVER changes a
   * value: no pairing, no deduction (R-RPT-022 AC.2).
   */
  reciprocalWarnings(
    input: ReciprocalInput,
  ): Array<{ unitId: number; value: number }> {
    const own = new Set(input.ownUnitIds);
    const order: number[] = [];
    for (const entry of input.entries) {
      for (const id of entry.orgUnitIds) {
        if (!order.includes(id)) order.push(id);
      }
    }
    return order.flatMap((unitId) =>
      input.candidates
        .filter(
          (candidate) =>
            candidate.reportUnitId === unitId &&
            candidate.orgUnitIds.some((id) => own.has(id)),
        )
        .map((candidate) => ({ unitId, value: candidate.value })),
    );
  }

  private checkValue(
    value: number,
    meta: ReportSnapshot['unitMetadata'],
  ): ReportRuleCode | null {
    if (!Number.isFinite(value)) return 'not_a_number';
    if (meta.value_type === 'boolean') {
      return value === 0 || value === 1 ? null : 'not_yes_no';
    }
    if (typeof meta.min === 'number' && value < meta.min) return 'below_min';
    if (typeof meta.max === 'number' && value > meta.max) return 'above_max';
    const allowed =
      meta.value_type === 'integer'
        ? 0
        : typeof meta.decimals === 'number'
          ? Math.min(meta.decimals, MAX_DECIMALS)
          : MAX_DECIMALS;
    return decimalsOf(value) > allowed ? 'too_many_decimals' : null;
  }
}
