// @akili-spec institutional-performance/institutional-indicators T-16 — D-KPI-3, D-KPI-8.
// Types of the client rules mirror: the same shapes as server `kpi-rules.service.ts`, so the copied case table
// (`kpi-rules.cases.ts`) compiles unchanged. Only its import line differs from the server file (see kpi-rules.cases.spec.ts).

export type KpiMetadataScalar = boolean | number | string | null;

/** One control-list value as the rules read it. `label` and `code` exist only so tests can prove they are never read. */
export interface KpiValueRef {
  listKey: string;
  isActive: boolean;
  metadata: Record<string, KpiMetadataScalar>;
  label?: string;
  code?: string;
}

export type KpiTargetModeValue = 'ORGANIZATION' | 'BY_UNIT';
export type KpiNumberInput = number | string | null;

export interface KpiUnitTarget {
  orgUnitId: number;
  unitTarget: KpiNumberInput;
}

/** The fields the rules reason about, as stored or as the request leaves them. */
export interface KpiRulesState {
  unitValueId: number | null;
  directionValueId: number | null;
  frequencyValueId: number | null;
  levelValueId: number | null;
  targetValue: KpiNumberInput;
  targetMode: KpiTargetModeValue;
  presentToSmt: boolean | null;
  units: KpiUnitTarget[];
}

/** A request: a field left `undefined` is not sent (keeps the stored value). */
export type KpiRulesInput = Partial<KpiRulesState>;

/** `stored: null` means the request creates the KPI year. `values` is keyed by value id. */
export interface KpiRulesSnapshot {
  stored: KpiRulesState | null;
  values: Record<number, KpiValueRef>;
}

export type KpiRuleCode =
  | 'unknown_value'
  | 'not_in_list'
  | 'inactive'
  | 'missing_metadata'
  | 'not_a_number'
  | 'not_yes_no'
  | 'below_min'
  | 'above_max'
  | 'too_many_decimals'
  | 'by_unit_not_allowed'
  | 'smt_not_allowed';

export interface KpiRuleError {
  field: string;
  rule: KpiRuleCode;
  message: string;
}

export type KpiCoercion = 'presentToSmt' | 'targetMode';

export interface KpiRulesResolution {
  errors: KpiRuleError[];
  state: KpiRulesState;
  coercions: KpiCoercion[];
}

export type KpiCompletenessKey =
  | 'objective'
  | 'unit_of_measure'
  | 'baseline'
  | 'target'
  | 'unit_target'
  | 'direction'
  | 'frequency'
  | 'owner'
  | 'custodian'
  | 'level'
  | 'smt'
  | 'contributing_unit'
  | 'unit_not_in_structure';

export interface KpiCompletenessItem {
  key: KpiCompletenessKey;
  orgUnitId?: number;
  /** `unit_target` only: units without a target (R-KPI-006, amended). */
  count?: number;
  orgUnitIds?: number[];
}

export interface KpiCompletenessState extends KpiRulesState {
  objectiveId: number | null;
  baseline: string | null;
  ownerCount: number;
  custodianCount: number;
  /** Contributing units that are not in the year's structure (R-KPI-012). */
  unitsOutsideStructure: number[];
}
