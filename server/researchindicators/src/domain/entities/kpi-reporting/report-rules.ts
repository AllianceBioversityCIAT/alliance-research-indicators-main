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
  | 'not_yes_no';

export type SubmitMissingKey = 'value' | 'description' | 'evidence';

/** What the write pipeline loaded for the KPI-year (design 5.1 step 2). */
export interface ReportSnapshot {
  /** Metadata of the KPI-year's unit of measure. */
  unitMetadata: Record<string, boolean | number | string | null>;
  isStar: boolean;
  /** Carried for traceability only; the rules never read them. */
  unitLabel?: string;
  unitCode?: string;
}

export interface ReportRuleError {
  field: 'value';
  rule: ReportRuleCode;
}

export interface ReportInput {
  value?: number | null;
  description?: string | null;
  evidenceCount?: number;
}

/** Storage scale of a report value (design 5.1 step 1: at most 4 decimals). */
const MAX_DECIMALS = 4;

const decimalsOf = (n: number): number => {
  const text = n.toFixed(10).replace(/0+$/, '');
  const dot = text.indexOf('.');
  return dot === -1 ? 0 : text.length - dot - 1;
};

export class ReportRules {
  /** Field rules for the typed value; an empty value is allowed (draft). */
  validate(
    snapshot: ReportSnapshot,
    input: Pick<ReportInput, 'value'>,
  ): ReportRuleError[] {
    const value = input.value;
    if (value === null || value === undefined) return [];
    const rule = this.checkValue(value, snapshot.unitMetadata);
    return rule === null ? [] : [{ field: 'value', rule }];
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
