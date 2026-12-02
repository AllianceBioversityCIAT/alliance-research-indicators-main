// @akili-spec institutional-performance/institutional-indicators
import { Injectable } from '@nestjs/common';

export interface KpiReportCounts {
  /** Draft or submitted reports of the KPI year (blocks delete, R-KPI-013). */
  reports: number;
  /** Shared contributions of the KPI year (blocks joint reporting off, R-KPI-012). */
  sharedContributions: number;
}

/** One consumer's plug-in into the report-count seam (design 5.6, R-KPI-021). */
export interface KpiReportCountProvider {
  consumerName: string;
  /** Missing ids read as zeros. */
  countByKpiYearIds(
    kpiYearIds: number[],
  ): Promise<Record<number, KpiReportCounts>>;
}

/**
 * Report-count seam (design 5.6). Singleton with no constructor dependencies
 * so any module can inject it. Deduplicated by `consumerName` as
 * `OrgUnitUsageRegistry`; with no provider every count is zero.
 */
@Injectable()
export class KpiReportCountRegistry {
  private readonly providers = new Map<string, KpiReportCountProvider>();

  register(provider: KpiReportCountProvider): void {
    this.providers.set(provider.consumerName, provider);
  }

  getConsumerNames(): string[] {
    return [...this.providers.keys()];
  }

  /** Sum over every registered provider, one entry per requested id. */
  async countByKpiYearIds(
    kpiYearIds: number[],
  ): Promise<Record<number, KpiReportCounts>> {
    const totals: Record<number, KpiReportCounts> = {};
    for (const id of kpiYearIds) {
      totals[id] = { reports: 0, sharedContributions: 0 };
    }
    for (const provider of this.providers.values()) {
      const counts = await provider.countByKpiYearIds(kpiYearIds);
      for (const id of kpiYearIds) {
        totals[id].reports += Number(counts[id]?.reports ?? 0);
        totals[id].sharedContributions += Number(
          counts[id]?.sharedContributions ?? 0,
        );
      }
    }
    return totals;
  }
}
