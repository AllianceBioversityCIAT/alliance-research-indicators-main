// @akili-spec institutional-performance/kpi-reporting
import { Injectable, OnModuleInit } from '@nestjs/common';
import { DataSource } from 'typeorm';
import {
  KpiReportLookup,
  KpiReportLookupEntry,
  KpiReportLookupProvider,
  KpiReportLookupStatus,
} from '../institutional-kpis/kpi-report-lookup';

/**
 * Report-lookup provider *KPI reporting* (design 5.3, R-RPT-016): the Draft or
 * Submitted reports of one KPI year among the given units; *Not started* is
 * the absence of a row (D-RPT-2). Plain non-locking SELECT on the provider's
 * own connection (same reasoning as `KpiReportCountsProvider`).
 */
@Injectable()
export class KpiReportLookupProviderImpl
  implements OnModuleInit, KpiReportLookupProvider
{
  readonly consumerName = 'KPI reporting';

  constructor(
    private readonly lookup: KpiReportLookup,
    private readonly dataSource: DataSource,
  ) {}

  onModuleInit(): void {
    if (!this.lookup.getConsumerNames().includes(this.consumerName)) {
      this.lookup.register(this);
    }
  }

  async findByKpiYearUnits(
    kpiYearId: number,
    orgUnitIds: number[],
  ): Promise<KpiReportLookupEntry[]> {
    if (orgUnitIds.length === 0) return [];
    const marks = orgUnitIds.map(() => '?').join(',');
    const rows = (await this.dataSource.query(
      `SELECT org_unit_id, status
         FROM institutional_kpi_reports
        WHERE kpi_year_id = ? AND org_unit_id IN (${marks})`,
      [kpiYearId, ...orgUnitIds],
    )) as Array<{ org_unit_id: number | string; status: string }>;
    return rows.map((row) => ({
      orgUnitId: Number(row.org_unit_id),
      status: row.status as KpiReportLookupStatus,
    }));
  }
}
