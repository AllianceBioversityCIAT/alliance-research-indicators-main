// @akili-spec institutional-performance/kpi-reporting
import { Injectable, OnModuleInit } from '@nestjs/common';
import { DataSource } from 'typeorm';
import {
  KpiReportCountProvider,
  KpiReportCounts,
  KpiReportCountRegistry,
} from '../institutional-kpis/kpi-report-count.registry';

/**
 * Report-count provider *KPI reporting* (design 5.8, R-RPT-017): the
 * `reports` count of child 4's seam is the Draft or Submitted rows of the KPI
 * year (every row: *Not started* is no row); `sharedContributions` is the
 * number of shared contribution ENTRIES (not units, not reports) of those
 * reports (R-RPT-020, I2). Two grouped, plain non-locking SELECTs on the
 * provider's own connection; that is safe because every report writer takes the
 * KPI-year lock first (design 5.1 step 0, D-RPT-13), so child 4 reads under its
 * own locks.
 * Registration is guarded as `KpiOrgUnitUsageProvider.onModuleInit`.
 */
@Injectable()
export class KpiReportCountsProvider
  implements OnModuleInit, KpiReportCountProvider
{
  readonly consumerName = 'KPI reporting';

  constructor(
    private readonly registry: KpiReportCountRegistry,
    private readonly dataSource: DataSource,
  ) {}

  onModuleInit(): void {
    if (!this.registry.getConsumerNames().includes(this.consumerName)) {
      this.registry.register(this);
    }
  }

  async countByKpiYearIds(
    kpiYearIds: number[],
  ): Promise<Record<number, KpiReportCounts>> {
    const counts: Record<number, KpiReportCounts> = {};
    if (kpiYearIds.length === 0) return counts;
    const marks = kpiYearIds.map(() => '?').join(',');
    const rows = (await this.dataSource.query(
      `SELECT kpi_year_id AS id, COUNT(*) AS total
         FROM institutional_kpi_reports
        WHERE kpi_year_id IN (${marks})
        GROUP BY kpi_year_id`,
      kpiYearIds,
    )) as Array<{ id: number | string; total: number | string }>;
    for (const row of rows) {
      counts[Number(row.id)] = {
        reports: Number(row.total),
        sharedContributions: 0,
      };
    }
    const entries = (await this.dataSource.query(
      `SELECT r.kpi_year_id AS id, COUNT(*) AS total
         FROM institutional_kpi_shared_contributions s
         JOIN institutional_kpi_reports r ON r.id = s.report_id
        WHERE r.kpi_year_id IN (${marks})
        GROUP BY r.kpi_year_id`,
      kpiYearIds,
    )) as Array<{ id: number | string; total: number | string }>;
    for (const row of entries) {
      const id = Number(row.id);
      counts[id] = {
        reports: counts[id]?.reports ?? 0,
        sharedContributions: Number(row.total),
      };
    }
    return counts;
  }
}
