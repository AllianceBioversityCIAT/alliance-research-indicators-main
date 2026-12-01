// @akili-spec institutional-performance/institutional-indicators
import { ControlListUsageRegistry } from '../../control-lists/control-list-usage.registry';
import { FrameworkUsageRegistry } from '../../strategy-framework/framework-usage.registry';
import { OrgUnitUsageRegistry } from '../../organizational-structure/org-unit-usage.registry';
import { InstitutionalKpiYearRepository } from '../repositories/institutional-kpi-year.repository';
import { InstitutionalKpiYearUnitRepository } from '../repositories/institutional-kpi-year-unit.repository';
import { KpiControlListUsageProvider } from './kpi-control-list-usage.provider';
import { KpiFrameworkUsageProvider } from './kpi-framework-usage.provider';
import { KpiOrgUnitUsageProvider } from './kpi-org-unit-usage.provider';

/**
 * Provider logic over a scripted `query`. What this file cannot reach
 * (KZ-001, KZ-017): the real SQL (column names, GROUP BY, the `parent_id`
 * join) and the real consumer services; both are asserted on database rows in
 * `test/institutional-kpis-usage.integration-spec.ts`.
 *
 * Framework fixture, counts derived by hand: area 1 has dimensions 2 and 3;
 * dimension 2 has indicators 4 (2 KPI years) and 5 (1); dimension 3 has
 * indicator 6 (4). Roll-up: dim 2 = 3 (a max would say 2), dim 3 = 4,
 * area 1 = 7.
 */
const PARENT: Record<number, number | null> = {
  1: null,
  2: 1,
  3: 1,
  4: 2,
  5: 2,
  6: 3,
  7: 1,
};
const KPI_YEARS_BY_INDICATOR: Array<[number, number]> = [
  [4, 2],
  [5, 1],
  [6, 4],
];

const framework = () => {
  const query = jest.fn(async (sql: string, params: number[] = []) => {
    if (sql.includes('GROUP BY indicator_element_id')) {
      return KPI_YEARS_BY_INDICATOR.map(([id, total]) => ({
        id: String(id),
        total: String(total),
      }));
    }
    if (sql.includes('FROM framework_elements')) {
      return params
        .filter((id) => id in PARENT)
        .map((id) => ({ id, parent_id: PARENT[id] }));
    }
    if (sql.includes('GROUP BY objective_id')) {
      return [
        { id: '11', total: '3' },
        { id: '12', total: '1' },
      ].filter((row) => params.includes(Number(row.id)));
    }
    throw new Error(`unscripted ${sql}`);
  });
  const registry = new FrameworkUsageRegistry();
  const provider = new KpiFrameworkUsageProvider(registry, {
    query,
  } as unknown as InstitutionalKpiYearRepository);
  return { provider, registry, query };
};

describe('KpiFrameworkUsageProvider', () => {
  it('counts KPI years per indicator and rolls them up over a three-level tree', async () => {
    const { provider } = framework();

    const counts = await provider.countByElementIds([1, 2, 3, 4, 5, 6, 7]);

    expect(counts).toEqual({ 1: 7, 2: 3, 3: 4, 4: 2, 5: 1, 6: 4 });
    expect(counts[7]).toBeUndefined();
  });

  it('answers only the requested ids', async () => {
    const { provider } = framework();

    expect(await provider.countByElementIds([2])).toEqual({ 2: 3 });
  });

  it('counts KPI years per objective and omits objectives without any', async () => {
    const { provider } = framework();

    expect(await provider.countByObjectiveIds([11, 12, 13])).toEqual({
      11: 3,
      12: 1,
    });
    expect(await provider.countByObjectiveIds([])).toEqual({});
  });

  it('registers itself labelled KPIs and counts through the registry as 0 for unused ids', async () => {
    const { provider, registry } = framework();

    provider.onModuleInit();
    provider.onModuleInit();

    expect(registry.elementLabels()).toEqual([
      { consumerName: 'KPIs', label: 'KPIs' },
    ]);
    const [row] = await registry.countElements([1, 7]);
    expect(row.counts).toEqual({ 1: 7, 7: 0 });
  });
});

describe('KpiControlListUsageProvider', () => {
  const build = (rowsByColumn: Record<string, Array<[number, number]>>) => {
    const query = jest.fn(async (sql: string) => {
      const column = Object.keys(rowsByColumn).find((c) =>
        sql.includes(`GROUP BY ${c}`),
      );
      return (rowsByColumn[column] ?? []).map(([id, total]) => ({ id, total }));
    });
    const registry = new ControlListUsageRegistry();
    const provider = new KpiControlListUsageProvider(registry, {
      query,
    } as unknown as InstitutionalKpiYearRepository);
    return { provider, registry, query };
  };

  it('sums the four FK columns per value id', async () => {
    const { provider } = build({
      unit_value_id: [[5, 2]],
      direction_value_id: [[8, 3]],
      frequency_value_id: [[14, 1]],
      level_value_id: [[15, 4]],
    });

    expect(await provider.countByValueIds([5, 8, 14, 15, 99])).toEqual({
      5: 2,
      8: 3,
      14: 1,
      15: 4,
    });
  });

  it('declares exactly the four KPI list keys', () => {
    const { provider } = build({});

    expect(provider.listKeys).toEqual([
      'kpi.unit_of_measure',
      'kpi.direction',
      'kpi.measurement_frequency',
      'kpi.level',
    ]);
  });

  it('registers once however many times the module initialises', () => {
    const { provider, registry } = build({});

    provider.onModuleInit();
    provider.onModuleInit();

    expect(registry.getConsumerNamesForKey('kpi.direction')).toEqual([
      'KPI setup',
    ]);
  });

  it('does not query for an empty id list', async () => {
    const { provider, query } = build({});

    expect(await provider.countByValueIds([])).toEqual({});
    expect(query).not.toHaveBeenCalled();
  });
});

describe('KpiOrgUnitUsageProvider', () => {
  it('counts KPI years per contributing unit and registers as KPI setup', async () => {
    const query = jest.fn(async () => [
      { id: '7', total: '3' },
      { id: '9', total: '1' },
    ]);
    const registry = new OrgUnitUsageRegistry();
    const provider = new KpiOrgUnitUsageProvider(registry, {
      query,
    } as unknown as InstitutionalKpiYearUnitRepository);

    provider.onModuleInit();

    expect(await provider.countByUnitIds([7, 9, 10])).toEqual({ 7: 3, 9: 1 });
    expect(await registry.getBreakdown(7)).toEqual([
      { consumer: 'KPI setup', count: 3 },
    ]);
    expect(await provider.countByUnitIds([])).toEqual({});
  });
});
