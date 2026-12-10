import 'reflect-metadata';
import 'dotenv/config';
import { DataSource } from 'typeorm';
import { OrgStructureReadService } from '../src/domain/entities/organizational-structure/org-structure-read.service';
import { OrgUnitRepository } from '../src/domain/entities/organizational-structure/repositories/org-unit.repository';
import { OrgUnitVersionRepository } from '../src/domain/entities/organizational-structure/repositories/org-unit-version.repository';
import { OrgUnitDelegateRepository } from '../src/domain/entities/organizational-structure/repositories/org-unit-delegate.repository';
import { OrgUnitChangeLogRepository } from '../src/domain/entities/organizational-structure/repositories/org-unit-change-log.repository';
import { OrgUnitUsageRegistry } from '../src/domain/entities/organizational-structure/org-unit-usage.registry';
import { ReportingAccessService } from '../src/domain/entities/kpi-reporting/reporting-access.service';
import { SecRolesEnum } from '../src/domain/shared/enum/sec_role.enum';
import {
  createOrgTestDataSource,
  OrgFixtures,
} from './support/org-structure-fixtures';

/**
 * kpi-reporting T-05: who may write a unit's report, against the REAL local
 * MySQL (`ARI_TEST_MYSQL_*`, refused unless local). DC-2 / DC-3: the property
 * lives in the generated SQL, so it is asserted on rows the database returns,
 * never on a mocked query builder (KZ-017).
 *
 * Scope (KZ-017): no controller here, so the HTTP 403 is NOT proven by this
 * suite; the write endpoints (T-10) prove it. This suite proves membership and
 * capacity only.
 *
 * Isolation: own prefix `__KR5_`, own sec_users ids in the 9_105_000_xxx range;
 * `afterAll` deletes exactly the ids this suite created.
 *
 * Fixture, one carnet and one unit per persona (so the director branch and the
 * delegate branch cannot be mistaken for each other):
 *   D  director of UA in 2026                (UA: 2024-2026 has delegate Z, 2026-open has director D)
 *   X  director of UB in 2026; G delegate of UB (2026 version)
 *   P  director of UP (acronym PAR); S delegate of CHILD (parent = UP, acronym CHD)
 *   Y  director of UY in [2024, 2026) only
 *   R  delegate of UR in 2026 (removed mid-test)
 *   N  a sec_user whose carnet is NULL
 */
describe('ReportingAccessService against real MySQL (kpi-reporting T-05)', () => {
  const PREFIX = '__KR5_';
  const YEAR = 2026;
  const USER_BASE = 9105000000;

  let dataSource: DataSource;
  let fixtures: OrgFixtures;
  let access: ReportingAccessService;
  let orgRead: OrgStructureReadService;
  const secUserIds: number[] = [];
  const capturedSql: string[] = [];

  let ua: number;
  let ub: number;
  let up: number;
  let child: number;
  let uy: number;
  let ur: number;
  let delegateRowOfR: number;

  const user = (
    suffix: number,
    roles: number[] = [SecRolesEnum.CONTRIBUTOR],
  ) => ({
    sec_user_id: USER_BASE + suffix,
    roles,
  });
  const secUser = async (suffix: number, carnet: string | null) => {
    const id = USER_BASE + suffix;
    await dataSource.query(
      `INSERT INTO sec_users (sec_user_id, email, carnet, created_at) VALUES (?, ?, ?, NOW())`,
      [id, `kr5_${suffix}@example.org`, carnet],
    );
    secUserIds.push(id);
  };

  beforeAll(async () => {
    dataSource = await createOrgTestDataSource('kpi-reporting-access');
    fixtures = new OrgFixtures(dataSource, PREFIX);
    const unitRepo = new OrgUnitRepository(dataSource);
    const originalQuery = unitRepo.query.bind(unitRepo);
    unitRepo.query = ((sql: string, params?: unknown[]) => {
      capturedSql.push(sql);
      return originalQuery(sql, params);
    }) as typeof unitRepo.query;
    orgRead = new OrgStructureReadService(
      unitRepo,
      new OrgUnitVersionRepository(dataSource),
      new OrgUnitDelegateRepository(dataSource),
      { currentYear: () => YEAR },
      new OrgUnitChangeLogRepository(dataSource),
      new OrgUnitUsageRegistry(),
    );
    access = new ReportingAccessService(dataSource, orgRead);

    const D = await fixtures.staff('D', 'Dir', 'Ector', true);
    const X = await fixtures.staff('X', 'Dir', 'Ub', true);
    const G = await fixtures.staff('G', 'Del', 'Egate', true);
    const P = await fixtures.staff('P', 'Par', 'Ent', true);
    const S = await fixtures.staff('S', 'Sub', 'Del', true);
    const Y = await fixtures.staff('Y', 'Old', 'Year', true);
    const R = await fixtures.staff('R', 'Rem', 'Oved', true);
    const Z = await fixtures.staff('Z', 'Old', 'Delegate', true);
    const Q = await fixtures.staff('Q', 'Dir', 'Ur', true);

    // UA: delegate Z only on the 2024-2026 version; director D on 2026-open.
    ua = await fixtures.unit('UA', [
      { from: 2024, to: 2026, name: 'UA old', acronym: 'UAO', delegates: [Z] },
      { from: 2026, to: null, name: 'UA', acronym: 'UAD', directorCarnet: D },
    ]);
    ub = await fixtures.unit('UB', [
      {
        from: 2026,
        to: null,
        name: 'UB',
        acronym: 'UBG',
        directorCarnet: X,
        delegates: [G],
      },
    ]);
    up = await fixtures.unit('UP', [
      {
        from: 2026,
        to: null,
        name: 'UP',
        acronym: 'PAR',
        directorCarnet: P,
        levelId: 22,
      },
    ]);
    child = await fixtures.unit('CHILD', [
      {
        from: 2026,
        to: null,
        name: 'CHILD',
        acronym: 'CHD',
        parentId: up,
        levelId: 23,
        delegates: [S],
      },
    ]);
    uy = await fixtures.unit('UY', [
      { from: 2024, to: 2026, name: 'UY', acronym: 'UYY', directorCarnet: Y },
    ]);
    ur = await fixtures.unit('UR', [
      { from: 2026, to: null, name: 'UR', acronym: 'URR', directorCarnet: Q },
    ]);
    const urVersion = (
      await dataSource.query(
        `SELECT id FROM org_unit_versions WHERE org_unit_id = ? AND valid_from_year = 2026`,
        [ur],
      )
    )[0].id;
    await fixtures.delegate(Number(urVersion), R);
    delegateRowOfR = (
      await dataSource.query(
        `SELECT id FROM org_unit_delegates WHERE org_unit_version_id = ? AND staff_carnet = ?`,
        [urVersion, R],
      )
    )[0].id;

    await secUser(1, D);
    await secUser(2, G);
    await secUser(3, P);
    await secUser(4, S);
    await secUser(5, Y);
    await secUser(6, R);
    await secUser(7, null); // N: no carnet
    await secUser(8, Z);
    await secUser(9, `${PREFIX}NONE`); // carnet that no unit uses
    console.log(
      `[T-05 fixture] units UA=${ua} UB=${ub} UP=${up} CHILD=${child} UY=${uy} UR=${ur}; ` +
        `D=${D} X=${X} G=${G} P=${P} S=${S} Y=${Y} R=${R} Z=${Z} Q=${Q}`,
    );
  });

  afterAll(async () => {
    if (!dataSource) return;
    if (secUserIds.length > 0) {
      await dataSource.query(
        `DELETE FROM sec_users WHERE sec_user_id IN (${secUserIds.map(() => '?').join(',')}) AND email LIKE 'kr5\\_%'`,
        secUserIds,
      );
    }
    await fixtures?.cleanup();
    await dataSource.destroy();
  });

  const writable = async (suffix: number, year = YEAR) =>
    [...(await access.writableUnits(user(suffix), year))].sort((a, b) => a - b);

  it('director writes exactly the unit it directs (AC.1)', async () => {
    expect(await writable(1)).toEqual([ua]);
    expect(await access.capacityFor(user(1), ua, YEAR)).toEqual({
      allowed: true,
      capacity: 'UAD',
    });
  });

  it('delegate writes the unit it is a delegate of, not the unit of its director (AC.1)', async () => {
    expect(await writable(2)).toEqual([ub]);
    expect(await access.capacityFor(user(2), ub, YEAR)).toEqual({
      allowed: true,
      capacity: 'UBG',
    });
  });

  it('exact membership: the director of a parent does not gain the sub-unit (falsifier a)', async () => {
    expect(await writable(3)).toEqual([up]);
    expect(await access.capacityFor(user(3), child, YEAR)).toEqual({
      allowed: false,
      capacity: null,
    });
  });

  it('delegate of a sub-unit has no access to the parent', async () => {
    expect(await writable(4)).toEqual([child]);
    expect(await access.capacityFor(user(4), up, YEAR)).toEqual({
      allowed: false,
      capacity: null,
    });
    expect(await access.capacityFor(user(4), child, YEAR)).toEqual({
      allowed: true,
      capacity: 'CHD',
    });
  });

  it("a user in another year's version only gets nothing in 2026, and the unit in its own year (falsifier b)", async () => {
    expect(await writable(5, YEAR)).toEqual([]);
    expect(await writable(5, 2025)).toEqual([uy]);
  });

  it('a delegate of an old version only is not a member in the covering version', async () => {
    expect(await writable(8, YEAR)).toEqual([]);
    expect(await writable(8, 2025)).toEqual([ua]);
  });

  it('a delegate removed between two calls loses access on the next call (AC.3, falsifier c)', async () => {
    expect(await writable(6)).toEqual([ur]);
    await dataSource.query(`DELETE FROM org_unit_delegates WHERE id = ?`, [
      delegateRowOfR,
    ]);
    expect(await writable(6)).toEqual([]);
    expect(await access.capacityFor(user(6), ur, YEAR)).toEqual({
      allowed: false,
      capacity: null,
    });
  });

  it('a user whose carnet is NULL writes nothing (AC.1)', async () => {
    expect(await writable(7)).toEqual([]);
    expect(await access.capacityFor(user(7), ua, YEAR)).toEqual({
      allowed: false,
      capacity: null,
    });
  });

  it('a user whose carnet no unit uses writes nothing', async () => {
    expect(await writable(9)).toEqual([]);
  });

  it('an editor writes any unit as Admin, with or without a carnet', async () => {
    expect(
      await access.capacityFor(user(7, [SecRolesEnum.ODS_ADMIN]), up, YEAR),
    ).toEqual({ allowed: true, capacity: 'Admin' });
    expect(
      await access.capacityFor(user(7, [SecRolesEnum.SYSTEM_ADMIN]), up, YEAR),
    ).toEqual({ allowed: true, capacity: 'Admin' });
  });

  it('quotes the generated SQL of the units-managed-by query', () => {
    const managed = capturedSql.filter((sql) =>
      sql.includes('org_unit_delegates dl'),
    );
    expect(managed.length).toBeGreaterThan(0);
    console.log(`[T-05 generated SQL]${managed[0]}`);
    expect(managed[0]).not.toMatch(/parent_id/i);
  });
});
