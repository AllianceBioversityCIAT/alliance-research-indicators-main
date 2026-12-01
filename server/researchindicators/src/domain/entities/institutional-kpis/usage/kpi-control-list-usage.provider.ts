// @akili-spec institutional-performance/institutional-indicators
import { Injectable, OnModuleInit } from '@nestjs/common';
import {
  ControlListUsageProvider,
  ControlListUsageRegistry,
} from '../../control-lists/control-list-usage.registry';
import { InstitutionalKpiYearRepository } from '../repositories/institutional-kpi-year.repository';

/** The four lists a KPI year stores a value of (R-KPI-020). */
export const KPI_LIST_KEYS = [
  'kpi.unit_of_measure',
  'kpi.direction',
  'kpi.measurement_frequency',
  'kpi.level',
];

/** FK column of each list on `institutional_kpi_years`; fixed literals, never input. */
const VALUE_COLUMNS = [
  'unit_value_id',
  'direction_value_id',
  'frequency_value_id',
  'level_value_id',
];

/**
 * Control Lists usage provider *KPI setup* (R-KPI-020, design 5.5). Counts KPI
 * years storing each value in any of the four KPI columns. Read by
 * `ControlListsService` (usedBy, inUse, delete block) with plain non-locking
 * reads. The Control Lists registry pushes without dedup (P-4), so
 * registration is guarded exactly as `OrgLevelUsageProvider.onModuleInit`.
 */
@Injectable()
export class KpiControlListUsageProvider
  implements OnModuleInit, ControlListUsageProvider
{
  readonly consumerName = 'KPI setup';
  readonly listKeys = KPI_LIST_KEYS;

  constructor(
    private readonly registry: ControlListUsageRegistry,
    private readonly yearRepository: InstitutionalKpiYearRepository,
  ) {}

  onModuleInit(): void {
    const alreadyRegistered = this.registry
      .getConsumerNamesForKey(KPI_LIST_KEYS[0])
      .includes(this.consumerName);
    if (alreadyRegistered) return;
    this.registry.register(this);
  }

  async countByValueIds(valueIds: number[]): Promise<Record<number, number>> {
    const counts: Record<number, number> = {};
    if (valueIds.length === 0) return counts;
    const marks = valueIds.map(() => '?').join(',');
    for (const column of VALUE_COLUMNS) {
      const rows = (await this.yearRepository.query(
        `SELECT ${column} AS id, COUNT(*) AS total
           FROM institutional_kpi_years
          WHERE ${column} IN (${marks})
          GROUP BY ${column}`,
        valueIds,
      )) as Array<{ id: number | string; total: number | string }>;
      for (const row of rows) {
        counts[Number(row.id)] =
          (counts[Number(row.id)] ?? 0) + Number(row.total);
      }
    }
    return counts;
  }
}
