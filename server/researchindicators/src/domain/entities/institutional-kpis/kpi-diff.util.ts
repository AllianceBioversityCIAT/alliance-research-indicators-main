// @akili-spec institutional-performance/institutional-indicators
import { KpiChangeMap, KpiFields } from './kpi-fields.types';
import { KpiTargetMode } from './institutional-kpis.types';

/** The baseline a create is diffed against: every optional field empty. */
export const EMPTY_KPI_FIELDS: Omit<
  KpiFields,
  'indicatorElementId' | 'statement'
> = {
  objectiveId: null,
  calculationMethod: null,
  unitValueId: null,
  directionValueId: null,
  frequencyValueId: null,
  levelValueId: null,
  baseline: null,
  targetValue: null,
  targetMode: KpiTargetMode.ORGANIZATION,
  presentToSmt: null,
  jointReporting: false,
  dataSource: null,
  evidence: null,
  comments: null,
  owners: [],
  custodians: [],
  units: [],
};

const SCALAR_KEYS = [
  'indicatorElementId',
  'objectiveId',
  'statement',
  'calculationMethod',
  'unitValueId',
  'directionValueId',
  'frequencyValueId',
  'levelValueId',
  'baseline',
  'targetValue',
  'targetMode',
  'presentToSmt',
  'jointReporting',
  'dataSource',
  'evidence',
  'comments',
] as const;

export type KpiScalarKey = (typeof SCALAR_KEYS)[number];

const sameList = (a: unknown[], b: unknown[]): boolean =>
  JSON.stringify(a) === JSON.stringify(b);

/** Unit ids in position order: reordering a unit is a change of this field. */
const unitIds = (fields: KpiFields) => fields.units.map((u) => u.orgUnitId);

/** Only units that have a target, so a unit without one does not read as a target of `null`. */
const unitTargets = (fields: KpiFields) =>
  fields.units
    .filter((u) => u.unitTarget !== null)
    .map((u) => ({ orgUnitId: u.orgUnitId, unitTarget: u.unitTarget }));

export interface KpiFieldDiff {
  changes: KpiChangeMap;
  /** Scalar fields that differ (these become columns of the UPDATE). */
  scalars: KpiScalarKey[];
  owners: boolean;
  custodians: boolean;
  /** Unit membership, order or any unit target differs: the unit rows are replaced. */
  units: boolean;
}

/**
 * Field-level diff (design 5.1 step 5, D-KPI-7). One entry per changed field;
 * a collection is one field each (`owners`, `custodians`, `units`,
 * `unitTargets`) with before/after lists.
 */
export const diffFields = (old: KpiFields, next: KpiFields): KpiFieldDiff => {
  const changes: KpiChangeMap = {};
  const scalars: KpiScalarKey[] = [];
  for (const key of SCALAR_KEYS) {
    if (old[key] !== next[key]) {
      scalars.push(key);
      changes[key] = { old: old[key], new: next[key] };
    }
  }
  const owners = !sameList(old.owners, next.owners);
  if (owners) changes.owners = { old: old.owners, new: next.owners };
  const custodians = !sameList(old.custodians, next.custodians);
  if (custodians) {
    changes.custodians = { old: old.custodians, new: next.custodians };
  }
  const unitsChanged = !sameList(unitIds(old), unitIds(next));
  if (unitsChanged) changes.units = { old: unitIds(old), new: unitIds(next) };
  const targetsChanged = !sameList(unitTargets(old), unitTargets(next));
  if (targetsChanged) {
    changes.unitTargets = { old: unitTargets(old), new: unitTargets(next) };
  }
  return {
    changes,
    scalars,
    owners,
    custodians,
    units: unitsChanged || targetsChanged,
  };
};

/**
 * The full snapshot a `delete` entry holds (R-KPI-013, design 3.1): every
 * field of the KPI year as `{old: <value>, new: null}`, including the ones
 * that are empty, then the collections (people, unit ids, unit targets).
 * Unlike `diffFields` it never skips a field that equals the empty value.
 */
export const snapshotChanges = (fields: KpiFields): KpiChangeMap => {
  const changes: KpiChangeMap = {};
  for (const key of SCALAR_KEYS) {
    changes[key] = { old: fields[key], new: null };
  }
  changes.owners = { old: fields.owners, new: null };
  changes.custodians = { old: fields.custodians, new: null };
  changes.units = { old: unitIds(fields), new: null };
  changes.unitTargets = { old: unitTargets(fields), new: null };
  return changes;
};
