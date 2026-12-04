// @akili-spec institutional-performance/institutional-indicators
import 'reflect-metadata';
import 'dotenv/config';
import { TestingModule } from '@nestjs/testing';
import { DataSource } from 'typeorm';
import { KpiReadService } from '../src/domain/entities/institutional-kpis/kpi-read.service';
import {
  removeInstitutionalKpisSeed,
  seedInstitutionalKpis,
} from '../src/db/seeds/institutional-kpis.seed';
import {
  InstitutionalKpiSeedRow,
  SEED_KPIS,
} from '../src/db/seeds/seed-data/institutional-kpis.data';
import { createStfDataSource } from './support/strategy-framework-fixtures';
import { bootKpiModule } from './support/kpi-read-fixtures';

/**
 * T-12: the KPI seed on the real scratch schema (R-KPI-022 AC.2) and the
 * seeded half of R-KPI-021 AC.1 (K11 returns the seeded 2026 year).
 *
 * PRECONDITION: `1795100000005-seedKpisAsOf20261203` is applied on the
 * scratch database (`npm run migration:test:execute`). The suite reads the
 * counts it finds, asserts them, and leaves the database as it found it
 * (it only writes `KPI-9xx` fixture rows and deletes them in `finally`).
 *
 * KZ-017, what this file cannot reach: (b) calls the seed function on an
 * autocommit runner, so "nothing written" proves the seed resolves every
 * reference BEFORE its first write; the migration's own transaction and
 * rollback are not exercised here. K11 is called as `KpiReadService.readYear`
 * through the Nest container (CurrentUserUtil replaced), not over HTTP, so
 * the controller, guards and envelope are not reached. This scratch database
 * is not Dev: Dev rows created by hand are not seen.
 * Jest config: `test/jest-integration.json`.
 */

interface Counts {
  kpis: number;
  years: number;
  units: number;
  logs: number;
  deadline: string | null;
}

describe('KPI seed on the scratch schema (T-12)', () => {
  let dataSource: DataSource;
  let moduleRef: TestingModule;
  let reader: KpiReadService;
  let before: Counts;

  const counts = async (): Promise<Counts> => {
    const [row] = (await dataSource.query(
      `SELECT
         (SELECT COUNT(*) FROM institutional_kpis) AS kpis,
         (SELECT COUNT(*) FROM institutional_kpi_years) AS years,
         (SELECT COUNT(*) FROM institutional_kpi_year_units) AS units,
         (SELECT COUNT(*) FROM institutional_kpi_change_log) AS logs`,
    )) as Array<Record<string, string | number>>;
    const deadline = (await dataSource.query(
      'SELECT reporting_deadline FROM institutional_kpi_year_settings WHERE portfolio_id = 2 AND year = 2026',
    )) as Array<{ reporting_deadline: string | null }>;
    return {
      kpis: Number(row.kpis),
      years: Number(row.years),
      units: Number(row.units),
      logs: Number(row.logs),
      deadline: deadline[0]?.reporting_deadline ?? null,
    };
  };

  const runSeed = async (rows?: readonly InstitutionalKpiSeedRow[]) => {
    const runner = dataSource.createQueryRunner();
    await runner.connect();
    try {
      return await seedInstitutionalKpis(runner, rows);
    } finally {
      await runner.release();
    }
  };

  beforeAll(async () => {
    dataSource = await createStfDataSource('institutional-kpis-seed');
    before = await counts();
    if (before.kpis < SEED_KPIS.length) {
      throw new Error(
        `scratch DB holds ${before.kpis} KPIs: apply 1795100000005 first (npm run migration:test:execute)`,
      );
    }
    moduleRef = await bootKpiModule(dataSource);
    reader = moduleRef.get(KpiReadService, { strict: false });
  }, 120000);

  afterAll(async () => {
    try {
      // Direct delete by fixture code: `removeInstitutionalKpisSeed` would
      // also delete the real seeded deadline row.
      await dataSource.query(
        "DELETE FROM institutional_kpi_change_log WHERE kpi_id IN (SELECT id FROM institutional_kpis WHERE code IN ('KPI-901', 'KPI-902'))",
      );
      await dataSource.query(
        "DELETE FROM institutional_kpi_years WHERE kpi_id IN (SELECT id FROM institutional_kpis WHERE code IN ('KPI-901', 'KPI-902'))",
      );
      await dataSource.query(
        "DELETE FROM institutional_kpis WHERE code IN ('KPI-901', 'KPI-902')",
      );
      expect(await counts()).toEqual(before);
    } finally {
      if (moduleRef) await moduleRef.close();
      if (dataSource?.isInitialized) await dataSource.destroy();
    }
  });

  const fixtureRows = (): InstitutionalKpiSeedRow[] => [
    { ...SEED_KPIS[0], code: 'KPI-901', orgUnitIds: [] },
    {
      ...SEED_KPIS[0],
      code: 'KPI-902',
      indicatorCode: '9.9.9',
      orgUnitIds: [],
    },
  ];

  it('holds the migrated data: 72 KPIs, 72 years, 94 units, 72 logs and the deadline', () => {
    expect(before).toEqual({
      kpis: 72,
      years: 72,
      units: 94,
      logs: 72,
      deadline: 'end of February 2027 (to be confirmed)',
    });
  });

  it('(a) a second run of the seed inserts nothing and changes no count', async () => {
    const inserted = await runSeed();
    expect(inserted).toBe(0);
    expect(await counts()).toEqual(before);
  });

  it('(b) an unknown indicator code rejects naming the KPI and writes nothing, not even the valid row before it', async () => {
    await expect(runSeed(fixtureRows())).rejects.toThrow(
      /KPI seed KPI-902: indicator 9\.9\.9/,
    );
    expect(await counts()).toEqual(before);
    const stray = await dataSource.query(
      "SELECT code FROM institutional_kpis WHERE code IN ('KPI-901', 'KPI-902')",
    );
    expect(stray).toEqual([]);
  });

  it('K11 readYear(2, 2026) returns the 72 seeded KPI years (R-KPI-021 AC.1, seeded half)', async () => {
    const details = await reader.readYear(2, 2026);
    expect(details).toHaveLength(72);
    expect(new Set(details.map((d) => d.code))).toEqual(
      new Set(SEED_KPIS.map((k) => k.code)),
    );
    const byCode = new Map(details.map((d) => [d.code, d]));
    expect(byCode.get('KPI-017')?.units.map((u) => u.orgUnitId)).toEqual([
      88, 89, 103, 96,
    ]);
    expect(byCode.get('KPI-017')?.targetValue).toBeNull();
    expect(byCode.get('KPI-111')?.indicator.code).toBe('4.4.1');
    expect(byCode.get('KPI-131')?.indicator.code).toBe('4.5.1');
  });

  it('K11 readYear(2, 2027), a year in range with no KPIs, returns []', async () => {
    expect(await reader.readYear(2, 2027)).toEqual([]);
  });

  it('down removes only KPIs with a seed log row: a pre-existing KPI under a seeded code survives with its year, units and history', async () => {
    // Everything runs in one transaction that is ROLLED BACK, so the scratch
    // DB is untouched (the real seeded deadline included).
    const runner = dataSource.createQueryRunner();
    await runner.connect();
    await runner.startTransaction();
    try {
      const handMade = { ...SEED_KPIS[0], code: 'KPI-903', orgUnitIds: [2] };
      const seeded = { ...SEED_KPIS[0], code: 'KPI-904', orgUnitIds: [2] };
      await seedInstitutionalKpis(runner, [handMade, seeded]);
      // KPI-903 becomes "pre-existing": its origin was not this seed
      await runner.query(
        "UPDATE institutional_kpi_change_log SET action = 'create' WHERE kpi_id = (SELECT id FROM institutional_kpis WHERE code = 'KPI-903')",
      );
      await removeInstitutionalKpisSeed(runner, [handMade, seeded]);
      const left = (await runner.query(
        `SELECT k.code,
                (SELECT COUNT(*) FROM institutional_kpi_years y WHERE y.kpi_id = k.id) AS years,
                (SELECT COUNT(*) FROM institutional_kpi_year_units u JOIN institutional_kpi_years y ON y.id = u.kpi_year_id WHERE y.kpi_id = k.id) AS units,
                (SELECT COUNT(*) FROM institutional_kpi_change_log l WHERE l.kpi_id = k.id) AS logs
           FROM institutional_kpis k WHERE k.code IN ('KPI-903', 'KPI-904')`,
      )) as Array<Record<string, string | number>>;
      expect(left).toHaveLength(1);
      expect(left[0].code).toBe('KPI-903');
      expect(Number(left[0].years)).toBe(1);
      expect(Number(left[0].units)).toBe(1);
      expect(Number(left[0].logs)).toBe(1);
      const c = await runner.query(
        'SELECT COUNT(*) AS n FROM institutional_kpis WHERE code <> ?',
        ['KPI-903'],
      );
      expect(Number(c[0].n)).toBe(72);
    } finally {
      await runner.rollbackTransaction();
      await runner.release();
    }
    expect(await counts()).toEqual(before);
  });
});
