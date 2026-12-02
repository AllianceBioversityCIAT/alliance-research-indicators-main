// @akili-spec institutional-performance/institutional-indicators
import { Injectable, OnModuleInit } from '@nestjs/common';
import {
  OrgUnitUsageProvider,
  OrgUnitUsageRegistry,
} from '../../organizational-structure/org-unit-usage.registry';
import { InstitutionalKpiYearUnitRepository } from '../repositories/institutional-kpi-year-unit.repository';

/**
 * Org-unit usage provider *KPI setup* (R-KPI-020, design 5.5): KPI years that
 * name the unit as a contributing unit. Read by `OrganizationalStructureService`
 * (delete blocker) and the *Linked data* breakdown with plain non-locking
 * reads; the registry dedups by `consumerName`.
 */
@Injectable()
export class KpiOrgUnitUsageProvider
  implements OnModuleInit, OrgUnitUsageProvider
{
  readonly consumerName = 'KPI setup';

  constructor(
    private readonly registry: OrgUnitUsageRegistry,
    private readonly unitRepository: InstitutionalKpiYearUnitRepository,
  ) {}

  onModuleInit(): void {
    this.registry.register(this);
  }

  async countByUnitIds(unitIds: number[]): Promise<Record<number, number>> {
    const counts: Record<number, number> = {};
    if (unitIds.length === 0) return counts;
    const marks = unitIds.map(() => '?').join(',');
    const rows = (await this.unitRepository.query(
      `SELECT org_unit_id AS id, COUNT(DISTINCT kpi_year_id) AS total
         FROM institutional_kpi_year_units
        WHERE org_unit_id IN (${marks})
        GROUP BY org_unit_id`,
      unitIds,
    )) as Array<{ id: number | string; total: number | string }>;
    for (const row of rows) counts[Number(row.id)] = Number(row.total);
    return counts;
  }
}
