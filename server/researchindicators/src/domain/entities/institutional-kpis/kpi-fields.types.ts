// @akili-spec institutional-performance/institutional-indicators
import { KpiTargetMode } from './institutional-kpis.types';

export interface KpiUnitField {
  orgUnitId: number;
  unitTarget: number | null;
}

/** Normalised fields of one KPI year, as stored or as a write leaves them. */
export interface KpiFields {
  indicatorElementId: number;
  objectiveId: number | null;
  statement: string;
  calculationMethod: string | null;
  unitValueId: number | null;
  directionValueId: number | null;
  frequencyValueId: number | null;
  levelValueId: number | null;
  baseline: string | null;
  targetValue: number | null;
  targetMode: KpiTargetMode;
  presentToSmt: boolean | null;
  jointReporting: boolean;
  dataSource: string | null;
  evidence: string | null;
  comments: string | null;
  owners: string[];
  custodians: string[];
  units: KpiUnitField[];
}

/** What K4 and K5 return to the controller; the read service builds K2's detail from it. */
export interface KpiWriteResult {
  kpiYearId: number;
  kpiId: number;
  code: string;
  rowVersion: number;
  /** `false` when an update changed no field: nothing was written, the version is unchanged. */
  changed: boolean;
}

export type KpiChangeMap = Record<string, { old: unknown; new: unknown }>;
