// @akili-spec institutional-performance/institutional-indicators
import { Injectable, OnModuleInit } from '@nestjs/common';
import {
  FrameworkUsageProvider,
  FrameworkUsageRegistry,
} from '../../strategy-framework/framework-usage.registry';
import { InstitutionalKpiYearRepository } from '../repositories/institutional-kpi-year.repository';

/**
 * Usage provider labelled *KPIs* into the Strategy Framework (R-KPI-020,
 * design 5.5). Elements count KPI years of the element and of every
 * descendant, so an area or a dimension shows the total of its indicators;
 * objectives (IOB) count their own KPI years.
 *
 * Read by `FrameworkReadService` (editor counts, delete blocker) and the
 * strategy-framework delete path, possibly inside the caller's transaction:
 * every query here is a plain non-locking read on the shared connection pool.
 * The roll-up uses this provider's own `framework_elements.parent_id` walk
 * (not `FrameworkReadService.resolve`, which caps at 200 ids, JD-10): the
 * counted indicators are walked UPWARD, so the cost does not depend on how
 * many ids the caller asks about. Registry dedups by `consumerName`.
 */
@Injectable()
export class KpiFrameworkUsageProvider
  implements OnModuleInit, FrameworkUsageProvider
{
  readonly consumerName = 'KPIs';
  readonly label = 'KPIs';

  constructor(
    private readonly registry: FrameworkUsageRegistry,
    private readonly yearRepository: InstitutionalKpiYearRepository,
  ) {}

  onModuleInit(): void {
    this.registry.register(this);
  }

  async countByElementIds(ids: number[]): Promise<Record<number, number>> {
    const requested = new Set(ids.map(Number));
    const direct = (await this.yearRepository.query(
      `SELECT indicator_element_id AS id, COUNT(*) AS total
         FROM institutional_kpi_years
        GROUP BY indicator_element_id`,
    )) as Array<{ id: number | string; total: number | string }>;

    const parentOf = new Map<number, number | null>();
    let frontier = direct.map((row) => Number(row.id));
    while (frontier.length > 0) {
      const marks = frontier.map(() => '?').join(',');
      const rows = (await this.yearRepository.query(
        `SELECT id, parent_id FROM framework_elements WHERE id IN (${marks})`,
        frontier,
      )) as Array<{ id: number | string; parent_id: number | string | null }>;
      const next: number[] = [];
      for (const row of rows) {
        const parent = row.parent_id === null ? null : Number(row.parent_id);
        parentOf.set(Number(row.id), parent);
        if (parent !== null && !parentOf.has(parent)) next.push(parent);
      }
      frontier = [...new Set(next)];
    }

    const counts: Record<number, number> = {};
    for (const row of direct) {
      const total = Number(row.total);
      const seen = new Set<number>();
      let cursor: number | null = Number(row.id);
      while (cursor !== null && !seen.has(cursor)) {
        seen.add(cursor);
        if (requested.has(cursor))
          counts[cursor] = (counts[cursor] ?? 0) + total;
        cursor = parentOf.get(cursor) ?? null;
      }
    }
    return counts;
  }

  async countByObjectiveIds(ids: number[]): Promise<Record<number, number>> {
    if (ids.length === 0) return {};
    const marks = ids.map(() => '?').join(',');
    const rows = (await this.yearRepository.query(
      `SELECT objective_id AS id, COUNT(*) AS total
         FROM institutional_kpi_years
        WHERE objective_id IN (${marks})
        GROUP BY objective_id`,
      ids,
    )) as Array<{ id: number | string; total: number | string }>;
    const counts: Record<number, number> = {};
    for (const row of rows) counts[Number(row.id)] = Number(row.total);
    return counts;
  }
}
