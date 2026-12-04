// @akili-spec institutional-performance/institutional-indicators
import { QueryRunner } from 'typeorm';
import {
  InstitutionalKpiSeedRow,
  KPI_SEED_DEADLINE,
  SEED_KPIS,
} from './seed-data/institutional-kpis.data';
import { KPI_LISTS, KPI_VALUE_LIST } from './kpi-list-attributes.seed';
import {
  removeInstitutionalKpisSeed,
  seedInstitutionalKpis,
} from './institutional-kpis.seed';

/**
 * Unit spec for the KPI seed function (R-KPI-022 AC.2, design 3.4).
 *
 * The fake runner is a small in-memory store keyed on the statement text, so
 * idempotence is observable through what it holds.
 *
 * CANNOT PROVE (KZ-017): an in-memory store does not enforce the unique index
 * `uq_ikpi_portfolio_code`, foreign keys, or the real SQL. That is the run on
 * the scratch database recorded in execution.md T-12.
 */

interface Store {
  kpis: Array<{ id: number; code: string }>;
  years: Array<{ kpiId: number; params: unknown[] }>;
  units: Array<{ yearId: number; orgUnitId: number; position: number }>;
  logs: Array<{ kpiId: number; action: string }>;
  settings: Array<{ year: number; deadline: string }>;
  statements: string[];
  unparameterised: string[];
}

const INDICATORS = [...new Set(SEED_KPIS.map((k) => k.indicatorCode))];
const OBJECTIVES = [
  ...new Set(
    SEED_KPIS.flatMap((k) => (k.objectiveCode ? [k.objectiveCode] : [])),
  ),
];
const ORGS = [...new Set(SEED_KPIS.flatMap((k) => k.orgUnitIds))];

const makeRunner = (
  store: Store,
  opts: { indicators?: string[]; existingDeadline?: string } = {},
): QueryRunner => {
  let next = 1000;
  if (opts.existingDeadline !== undefined) {
    store.settings.push({ year: 2026, deadline: opts.existingDeadline });
  }
  const indicators = opts.indicators ?? INDICATORS;
  const query = (sql: string, params: unknown[] = []): Promise<unknown> => {
    store.statements.push(sql);
    if (params.length === 0) store.unparameterised.push(sql);
    const s = sql.replace(/\s+/g, ' ');
    if (s.includes('FROM `framework_elements`')) {
      return Promise.resolve(
        indicators.map((code, i) => ({ id: 500 + i, code })),
      );
    }
    if (s.includes('FROM `institutional_objectives`')) {
      return Promise.resolve(
        OBJECTIVES.map((code, i) => ({ id: 700 + i, code })),
      );
    }
    if (s.includes('FROM `control_list_values`')) {
      return Promise.resolve(
        Object.entries(KPI_VALUE_LIST).map(([id, key]) => ({
          id: Number(id),
          list_id: KPI_LISTS.find((l) => l.listKey === key)?.id,
        })),
      );
    }
    if (s.includes('FROM `org_units`')) {
      return Promise.resolve(ORGS.map((id) => ({ id })));
    }
    if (s.startsWith('SELECT `code` FROM `institutional_kpis`')) {
      return Promise.resolve(store.kpis.map((k) => ({ code: k.code })));
    }
    if (s.startsWith('INSERT INTO `institutional_kpis`')) {
      next += 1;
      store.kpis.push({ id: next, code: String(params[2]) });
      return Promise.resolve({ insertId: next, affectedRows: 1 });
    }
    if (s.startsWith('INSERT INTO `institutional_kpi_years`')) {
      next += 1;
      store.years.push({ kpiId: Number(params[0]), params });
      return Promise.resolve({ insertId: next, affectedRows: 1 });
    }
    if (s.startsWith('INSERT INTO `institutional_kpi_year_units`')) {
      store.units.push({
        yearId: Number(params[0]),
        orgUnitId: Number(params[1]),
        position: Number(params[2]),
      });
      return Promise.resolve({ affectedRows: 1 });
    }
    if (s.startsWith('INSERT INTO `institutional_kpi_change_log`')) {
      store.logs.push({ kpiId: Number(params[0]), action: 'seed' });
      return Promise.resolve({ affectedRows: 1 });
    }
    if (s.startsWith('INSERT INTO `institutional_kpi_year_settings`')) {
      if (store.settings.length === 0) {
        store.settings.push({ year: 2026, deadline: String(params[2]) });
        return Promise.resolve({ affectedRows: 1 });
      }
      return Promise.resolve({ affectedRows: 0 });
    }
    return Promise.resolve([]);
  };
  return { query } as unknown as QueryRunner;
};

const emptyStore = (): Store => ({
  kpis: [],
  years: [],
  units: [],
  logs: [],
  settings: [],
  statements: [],
  unparameterised: [],
});

describe('seedInstitutionalKpis', () => {
  it('inserts 72 KPIs, 72 years, one unit row per marked unit, 72 seed logs and the deadline', async () => {
    const store = emptyStore();
    const inserted = await seedInstitutionalKpis(makeRunner(store));
    expect(inserted).toBe(72);
    expect(store.kpis).toHaveLength(72);
    expect(store.years).toHaveLength(72);
    expect(store.units).toHaveLength(94);
    expect(store.logs).toHaveLength(72);
    expect(store.settings).toEqual([
      { year: 2026, deadline: KPI_SEED_DEADLINE },
    ]);
  });

  it('is idempotent by code: a second run over the same store inserts nothing', async () => {
    const store = emptyStore();
    await seedInstitutionalKpis(makeRunner(store));
    const again = await seedInstitutionalKpis(makeRunner(store));
    expect(again).toBe(0);
    expect(store.kpis).toHaveLength(72);
    expect(store.years).toHaveLength(72);
  });

  it('inserts only the KPIs whose code is absent', async () => {
    const store = emptyStore();
    store.kpis.push({ id: 1, code: 'KPI-001' }, { id: 2, code: 'KPI-002' });
    expect(await seedInstitutionalKpis(makeRunner(store))).toBe(70);
    expect(store.kpis.filter((k) => k.code === 'KPI-001')).toHaveLength(1);
  });

  it('does not overwrite an existing deadline row', async () => {
    const store = emptyStore();
    await seedInstitutionalKpis(
      makeRunner(store, { existingDeadline: 'edited by ODS' }),
    );
    expect(store.settings).toEqual([{ year: 2026, deadline: 'edited by ODS' }]);
  });

  it('fails naming the KPI when its indicator code does not resolve, and inserts nothing before validating', async () => {
    const store = emptyStore();
    const fixture: InstitutionalKpiSeedRow[] = [
      { ...SEED_KPIS[0], code: 'KPI-901', indicatorCode: '9.9.9' },
    ];
    await expect(
      seedInstitutionalKpis(makeRunner(store), fixture),
    ).rejects.toThrow(/KPI-901.*indicator 9\.9\.9/);
    expect(store.kpis).toHaveLength(0);
  });

  it('fails naming the KPI for an unknown objective, org unit and value id', async () => {
    const bad: Array<[Partial<InstitutionalKpiSeedRow>, RegExp]> = [
      [{ objectiveCode: 'IOB-99' }, /KPI-902.*objective IOB-99/],
      [{ orgUnitIds: [99999] }, /KPI-902.*org unit 99999/],
      [{ unitValueId: 18 }, /KPI-902.*value id 18/],
    ];
    for (const [patch, message] of bad) {
      const store = emptyStore();
      await expect(
        seedInstitutionalKpis(makeRunner(store), [
          { ...SEED_KPIS[0], code: 'KPI-902', ...patch },
        ]),
      ).rejects.toThrow(message);
      expect(store.kpis).toHaveLength(0);
    }
  });

  it('resolves the indicator by code, not by name: a renamed framework element still resolves', async () => {
    const store = emptyStore();
    // the fake runner returns only code and id, so a name lookup has nothing to match on
    await expect(
      seedInstitutionalKpis(makeRunner(store), [SEED_KPIS[0]]),
    ).resolves.toBe(1);
  });

  it('carries no ? or :word in a statement that passes no parameters', async () => {
    const store = emptyStore();
    await seedInstitutionalKpis(makeRunner(store));
    expect(store.unparameterised.length).toBeGreaterThan(0);
    for (const sql of store.unparameterised) expect(sql).not.toMatch(/\?|:\w/);
  });
});

describe('removeInstitutionalKpisSeed', () => {
  const recorder = (seededIds: number[]) => {
    const calls: Array<{ sql: string; params: unknown[] }> = [];
    const query = (sql: string, params: unknown[] = []) => {
      const s = sql.replace(/\s+/g, ' ');
      calls.push({ sql: s, params });
      if (s.startsWith('SELECT DISTINCT')) {
        return Promise.resolve(seededIds.map((kpi_id) => ({ kpi_id })));
      }
      return Promise.resolve({ affectedRows: 0 });
    };
    return { runner: { query } as unknown as QueryRunner, calls };
  };

  it('selects the KPIs by their seed change-log row, then deletes by those ids and the change log last', async () => {
    const { runner, calls } = recorder([1001, 1002]);
    await removeInstitutionalKpisSeed(runner);
    expect(calls[0].sql).toMatch(/log.`action` = 'seed'/);
    const deletes = calls.filter((c) => c.sql.startsWith('DELETE'));
    const tables = deletes.map((c) => /FROM `(\w+)`/.exec(c.sql)?.[1]);
    expect(tables).toEqual([
      'institutional_kpi_years',
      'institutional_kpis',
      'institutional_kpi_change_log',
      'institutional_kpi_year_settings',
    ]);
    // the three KPI deletes carry the captured ids and no KPI code
    for (const c of deletes.slice(0, 3)) {
      expect(c.params).toEqual(expect.arrayContaining([1001, 1002]));
      expect(c.params.some((p) => typeof p === 'string')).toBe(false);
      expect(c.sql).not.toMatch(/`code`/);
    }
  });

  it('deletes no KPI, year or log when no KPI carries a seed log row (a pre-existing KPI under a seeded code survives)', async () => {
    const { runner, calls } = recorder([]);
    await removeInstitutionalKpisSeed(runner);
    const tables = calls
      .filter((c) => c.sql.startsWith('DELETE'))
      .map((c) => /FROM `(\w+)`/.exec(c.sql)?.[1]);
    expect(tables).toEqual(['institutional_kpi_year_settings']);
  });

  it('deletes the deadline only while it holds the seeded text', async () => {
    const { runner, calls } = recorder([]);
    await removeInstitutionalKpisSeed(runner);
    const del = calls.find((c) =>
      c.sql.includes('DELETE FROM `institutional_kpi_year_settings`'),
    );
    expect(del?.sql).toMatch(/`reporting_deadline` = \?/);
    expect(del?.params).toContain(KPI_SEED_DEADLINE);
  });
});
