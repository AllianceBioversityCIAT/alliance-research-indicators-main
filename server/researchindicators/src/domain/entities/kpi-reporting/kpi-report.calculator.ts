// @akili-spec institutional-performance/kpi-reporting
import { KpiTargetMode } from '../institutional-kpis/institutional-kpis.types';
import { KpiReportStatus } from './kpi-reporting.types';

export type KpiAggregation = 'SUM' | 'AVERAGE' | 'ALL_YES';

export interface CalcKpi {
  target: number | null;
  targetMode: KpiTargetMode;
  units: { orgUnitId: number; unitTarget: number | null }[];
  unitOfMeasure: { label: string; code: string; aggregation: KpiAggregation };
  direction: { label: string; code: string; lowerIsBetter: boolean };
  starValue: number | null;
  isStar: boolean;
}

export interface CalcReport {
  orgUnitId: number;
  status: KpiReportStatus;
  value: number | null;
  /**
   * Shared contribution entries of the report (R-RPT-020). Carried for
   * traceability only: `value` already IS their sum, and the calculator never
   * pairs, subtracts or re-adds entries (R-RPT-022, design 5.6).
   */
  entries?: ReadonlyArray<{ value: number; orgUnitIds: number[] }>;
}

export interface UnitProgress {
  orgUnitId: number;
  value: number | null;
  percent: number | null;
}

export interface KpiComputation {
  value: number | null;
  methodLine: string;
  percentOfTarget: number | null;
  targetSet: boolean;
  reachingTarget: boolean;
  unitProgress: UnitProgress[] | null;
  submitted: number;
  total: number;
  partial: boolean;
  completenessChip: string;
  draft: number;
  notStarted: number;
}

/**
 * Pure calculator (design 5.5, D-RPT-5): no DI, no database. The aggregation
 * and the direction rule come from control-list metadata carried on the input
 * (`aggregation`, `lowerIsBetter`), never from labels or codes (K-005).
 * `Math.round` happens here only; the client shows what comes back.
 */
export class KpiReportCalculator {
  compute(kpi: CalcKpi, reports: CalcReport[]): KpiComputation {
    // Step 1: drafts are dropped here and only here (DC-1).
    const submitted = reports.filter(
      (r) => r.status === KpiReportStatus.SUBMITTED,
    );
    const draft = reports.filter(
      (r) => r.status === KpiReportStatus.DRAFT,
    ).length;
    const total = kpi.units.length;

    const { value, methodLine } = this.value(kpi, submitted);
    const percentOfTarget = this.percent(
      value,
      kpi.target,
      kpi.direction.lowerIsBetter,
    );

    const partial = submitted.length < total;
    const reported = new Set(reports.map((r) => r.orgUnitId));

    return {
      value,
      methodLine,
      percentOfTarget,
      targetSet: kpi.target !== null,
      reachingTarget: percentOfTarget !== null && percentOfTarget >= 100,
      unitProgress:
        kpi.targetMode === KpiTargetMode.BY_UNIT
          ? this.unitProgress(kpi, submitted)
          : null,
      submitted: submitted.length,
      total,
      partial,
      completenessChip: partial
        ? `Partial · ${submitted.length} of ${total} submitted`
        : `Complete · ${total} of ${total}`,
      draft,
      notStarted: kpi.units.filter((u) => !reported.has(u.orgUnitId)).length,
    };
  }

  private value(
    kpi: CalcKpi,
    submitted: CalcReport[],
  ): { value: number | null; methodLine: string } {
    if (kpi.isStar) {
      return { value: kpi.starValue, methodLine: 'Achieved in STAR' };
    }
    const values = submitted
      .map((r) => r.value)
      .filter((v): v is number => v !== null);
    if (values.length === 0) {
      return { value: null, methodLine: 'Nothing submitted yet' };
    }
    if (kpi.units.length === 1) {
      return { value: values[0], methodLine: 'Value submitted' };
    }
    const sum = values.reduce((a, b) => a + b, 0);
    switch (kpi.unitOfMeasure.aggregation) {
      case 'AVERAGE':
        return {
          value: sum / values.length,
          methodLine: 'Average of submitted',
        };
      case 'ALL_YES':
        return {
          value: values.every((v) => v === 1) ? 1 : 0,
          methodLine: 'Yes only if all submitted say Yes',
        };
      default:
        return { value: sum, methodLine: 'Sum of submitted' };
    }
  }

  /** Step 3 formula; shared by the KPI and by each unit (step 4). */
  private percent(
    value: number | null,
    target: number | null,
    lowerIsBetter: boolean,
  ): number | null {
    if (value === null || target === null) return null;
    let raw: number;
    if (lowerIsBetter) {
      raw = value === 0 ? 100 : (target / value) * 100;
    } else if (target === 0) {
      raw = value >= 0 ? 100 : 0;
    } else {
      raw = (value / target) * 100;
    }
    return Math.min(100, Math.round(raw));
  }

  private unitProgress(kpi: CalcKpi, submitted: CalcReport[]): UnitProgress[] {
    return kpi.units.map((u) => {
      const value =
        submitted.find((r) => r.orgUnitId === u.orgUnitId)?.value ?? null;
      return {
        orgUnitId: u.orgUnitId,
        value,
        percent: this.percent(value, u.unitTarget, kpi.direction.lowerIsBetter),
      };
    });
  }
}
