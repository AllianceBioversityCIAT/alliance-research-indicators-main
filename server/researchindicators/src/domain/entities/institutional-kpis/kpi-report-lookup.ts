// @akili-spec institutional-performance/kpi-reporting
import { Injectable } from '@nestjs/common';

/** The report statuses that block removing a unit (R-RPT-016); *Not started* is the absence of a row. */
export type KpiReportLookupStatus = 'DRAFT' | 'SUBMITTED';

export interface KpiReportLookupEntry {
  orgUnitId: number;
  status: KpiReportLookupStatus;
}

/** One consumer's plug-in into the report-lookup port (design 5.3, D-RPT-7). */
export interface KpiReportLookupProvider {
  consumerName: string;
  /**
   * The Draft or Submitted reports of one KPI-year among the given units.
   * A unit with no report is absent from the result.
   */
  findByKpiYearUnits(
    kpiYearId: number,
    orgUnitIds: number[],
  ): Promise<KpiReportLookupEntry[]>;
}

/**
 * Report-lookup port (design 5.3, D-RPT-7). Owned by this module so KPI setup
 * can refuse removing a contributing unit that has a report without importing
 * the reporting module. Singleton with no constructor dependencies, registered
 * like `KpiReportCountRegistry`; with no provider the result is empty.
 */
@Injectable()
export class KpiReportLookup {
  private readonly providers = new Map<string, KpiReportLookupProvider>();

  register(provider: KpiReportLookupProvider): void {
    this.providers.set(provider.consumerName, provider);
  }

  getConsumerNames(): string[] {
    return [...this.providers.keys()];
  }

  /** Reports of the given units, over every registered provider. */
  async findByKpiYearUnits(
    kpiYearId: number,
    orgUnitIds: number[],
  ): Promise<KpiReportLookupEntry[]> {
    if (orgUnitIds.length === 0) return [];
    const found: KpiReportLookupEntry[] = [];
    for (const provider of this.providers.values()) {
      found.push(...(await provider.findByKpiYearUnits(kpiYearId, orgUnitIds)));
    }
    return found;
  }
}
