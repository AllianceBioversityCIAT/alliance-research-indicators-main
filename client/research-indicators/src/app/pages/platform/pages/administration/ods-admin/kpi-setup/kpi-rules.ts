import {
  KpiCoercion,
  KpiCompletenessItem,
  KpiCompletenessKey,
  KpiCompletenessState,
  KpiMetadataScalar,
  KpiNumberInput,
  KpiRuleCode,
  KpiRuleError,
  KpiRulesInput,
  KpiRulesResolution,
  KpiRulesSnapshot,
  KpiRulesState,
  KpiValueRef
} from './kpi-rules.types';

// @akili-spec institutional-performance/institutional-indicators T-16 — design §2.2, D-KPI-3, D-KPI-8; R-KPI-006, 008, 009, 010.
// Client mirror of server `kpi-rules.service.ts`: pure functions, run in the tests on the copied server case table.
// Rules read control-list METADATA only, never a value's label or code (R-KPI-008). The server stays the authority.

const LIST_KEYS = {
  unitValueId: 'kpi.unit_of_measure',
  directionValueId: 'kpi.direction',
  frequencyValueId: 'kpi.measurement_frequency',
  levelValueId: 'kpi.level'
} as const;

type ValueField = keyof typeof LIST_KEYS;
type Meta = Record<string, KpiMetadataScalar>;

const VALUE_TYPES = ['percent', 'integer', 'decimal', 'score', 'boolean'];
/** Scale of the `decimal(18,4)` target columns. */
const STORAGE_SCALE = 4;

const isBlank = (v: KpiNumberInput | undefined): v is null | undefined => v === null || v === undefined || (typeof v === 'string' && v.trim() === '');

/** Digits after the point, ignoring trailing zeros ("12.5000" has 1). */
const decimalsOf = (text: string): number => (text.split('.')[1] ?? '').replace(/0+$/, '').length;

const toNumberText = (raw: number | string): string | null => {
  const text = typeof raw === 'number' ? String(raw) : raw.trim();
  return /^-?\d+(\.\d+)?$/.test(text) ? text : null;
};

/** Exact sum at the storage scale; `null` when no unit has a target. */
export function sumUnitTargets(targets: KpiNumberInput[]): number | null {
  const scaled = targets
    .filter((t): t is number | string => !isBlank(t))
    .map(t => toNumberText(t))
    .filter((t): t is string => t !== null)
    .map(t => Math.round(Number(t) * 10 ** STORAGE_SCALE));
  return scaled.length === 0 ? null : scaled.reduce((a, b) => a + b, 0) / 10 ** STORAGE_SCALE;
}

function checkNumber(raw: number | string, meta: Meta): KpiRuleCode | null {
  const text = toNumberText(raw);
  if (meta['value_type'] === 'boolean') {
    return text !== null && (Number(text) === 0 || Number(text) === 1) ? null : 'not_yes_no';
  }
  if (text === null) return 'not_a_number';
  const n = Number(text);
  const min = meta['min'];
  const max = meta['max'];
  if (typeof min === 'number' && n < min) return 'below_min';
  if (typeof max === 'number' && n > max) return 'above_max';
  const decimals = meta['decimals'];
  const allowed = meta['value_type'] === 'integer' ? 0 : typeof decimals === 'number' ? Math.min(decimals, STORAGE_SCALE) : STORAGE_SCALE;
  return decimalsOf(text) > allowed ? 'too_many_decimals' : null;
}

/** R-KPI-009: By unit needs `allows_unit_targets` and more than one contributing unit. */
export function isByUnitAvailable(unitMetadata: Meta | null, unitCount: number): boolean {
  return unitMetadata?.['allows_unit_targets'] === true && unitCount > 1;
}

/** Validation plus the reject-vs-coerce step (server design 5.1 steps 3-4). */
export function resolveKpiRules(snapshot: KpiRulesSnapshot, input: KpiRulesInput): KpiRulesResolution {
  const { stored, values } = snapshot;
  const errors: KpiRuleError[] = [];
  const coercions: KpiCoercion[] = [];

  const pick = <K extends keyof KpiRulesState>(key: K, fallback: KpiRulesState[K]): KpiRulesState[K] =>
    input[key] !== undefined ? (input[key] as KpiRulesState[K]) : stored ? stored[key] : fallback;
  // "Set": the request creates the row, or sends a value different from the stored one.
  const isSet = (key: keyof KpiRulesState): boolean => input[key] !== undefined && (stored === null || input[key] !== stored[key]);

  const eff: KpiRulesState = {
    unitValueId: pick('unitValueId', null),
    directionValueId: pick('directionValueId', null),
    frequencyValueId: pick('frequencyValueId', null),
    levelValueId: pick('levelValueId', null),
    targetValue: pick('targetValue', null),
    targetMode: pick('targetMode', 'ORGANIZATION'),
    presentToSmt: pick('presentToSmt', null),
    units: pick('units', []).map(u => ({ ...u }))
  };
  if (isBlank(eff.targetValue)) eff.targetValue = null;
  eff.units.forEach(u => {
    if (isBlank(u.unitTarget)) u.unitTarget = null;
  });

  // 1. Membership and activity of each control-list field.
  const members: Partial<Record<ValueField, KpiValueRef>> = {};
  (Object.keys(LIST_KEYS) as ValueField[]).forEach(field => {
    const id = eff[field];
    if (id === null) return;
    const found = values[id];
    if (!found) {
      errors.push({ field, rule: 'unknown_value', message: `${field} ${id} does not exist` });
    } else if (found.listKey !== LIST_KEYS[field]) {
      errors.push({ field, rule: 'not_in_list', message: `${field} must be a value of ${LIST_KEYS[field]}` });
    } else {
      members[field] = found;
      if (!found.isActive && isSet(field)) errors.push({ field, rule: 'inactive', message: `${field} is deactivated and cannot be chosen` });
    }
  });

  // 2. Required metadata: value_type on the unit, allows_smt on the level.
  const unitMeta: Meta | null = members.unitValueId?.metadata ?? null;
  const valueType = unitMeta?.['value_type'];
  const unitReady = unitMeta !== null && typeof valueType === 'string' && VALUE_TYPES.includes(valueType);
  if (members.unitValueId && !unitReady && isSet('unitValueId')) {
    errors.push({ field: 'unitValueId', rule: 'missing_metadata', message: 'unit of measure has no valid value_type' });
  }
  const levelFlag = members.levelValueId?.metadata['allows_smt'];
  if (members.levelValueId && typeof levelFlag !== 'boolean' && isSet('levelValueId')) {
    errors.push({ field: 'levelValueId', rule: 'missing_metadata', message: 'level has no allows_smt' });
  }
  const levelAllowsSmt = levelFlag === true;

  // 3. Target mode: reject a set, coerce a stored one.
  let coercedToOrg = false;
  if (eff.targetMode === 'BY_UNIT' && !isByUnitAvailable(unitMeta, eff.units.length)) {
    if (isSet('targetMode')) {
      errors.push({
        field: 'targetMode',
        rule: 'by_unit_not_allowed',
        message: 'target by unit needs a unit of measure that allows it and more than one contributing unit'
      });
    } else {
      coercedToOrg = true;
      coercions.push('targetMode');
    }
  }

  // 4. SMT: reject a set, coerce a stored Yes to No.
  if (eff.presentToSmt === true && !levelAllowsSmt) {
    if (isSet('presentToSmt')) {
      errors.push({ field: 'presentToSmt', rule: 'smt_not_allowed', message: 'only a level that allows SMT can be presented to the SMT' });
    } else {
      eff.presentToSmt = false;
      coercions.push('presentToSmt');
    }
  }

  // 5. Targets: the sum of the unit targets in By unit mode.
  const sumOfUnits = sumUnitTargets(eff.units.map(u => u.unitTarget));
  const validateNumber = (field: string, raw: KpiNumberInput) => {
    if (raw === null || !unitReady || !unitMeta) return;
    const rule = checkNumber(raw, unitMeta);
    if (rule) errors.push({ field, rule, message: `${field} violates ${rule} of its unit of measure` });
  };
  if (eff.targetMode === 'BY_UNIT' && !coercedToOrg) {
    const before = errors.length;
    eff.units.forEach(u => validateNumber(`units.${u.orgUnitId}.unitTarget`, u.unitTarget));
    eff.targetValue = sumOfUnits;
    if (errors.length === before) validateNumber('target', sumOfUnits);
  } else {
    if (coercedToOrg) {
      eff.targetMode = 'ORGANIZATION';
      eff.targetValue = sumOfUnits ?? eff.targetValue;
    }
    eff.units.forEach(u => {
      u.unitTarget = null;
    });
    validateNumber('target', eff.targetValue);
  }

  return { errors, state: eff, coercions };
}

export function validateKpiRules(snapshot: KpiRulesSnapshot, input: KpiRulesInput): KpiRuleError[] {
  return resolveKpiRules(snapshot, input).errors;
}

/** R-KPI-006: ordered missing items. */
export function kpiCompleteness(state: KpiCompletenessState): KpiCompletenessItem[] {
  const items: KpiCompletenessItem[] = [];
  const add = (key: KpiCompletenessKey, orgUnitId?: number) => items.push(orgUnitId === undefined ? { key } : { key, orgUnitId });

  if (state.objectiveId === null) add('objective');
  if (state.unitValueId === null) add('unit_of_measure');
  const baseline = (state.baseline ?? '').trim();
  if (baseline === '' || baseline.toLowerCase() === 'tbd') add('baseline');
  if (state.targetMode === 'BY_UNIT') {
    const lacking = state.units.filter(u => isBlank(u.unitTarget)).map(u => u.orgUnitId);
    if (lacking.length > 0) items.push({ key: 'unit_target', count: lacking.length, orgUnitIds: lacking });
  } else if (isBlank(state.targetValue)) {
    add('target');
  }
  if (state.directionValueId === null) add('direction');
  if (state.frequencyValueId === null) add('frequency');
  if (state.ownerCount < 1) add('owner');
  if (state.custodianCount < 1) add('custodian');
  if (state.levelValueId === null) add('level');
  if (state.presentToSmt === null) add('smt');
  if (state.units.length === 0) add('contributing_unit');
  state.unitsOutsideStructure.forEach(id => add('unit_not_in_structure', id));
  return items;
}
