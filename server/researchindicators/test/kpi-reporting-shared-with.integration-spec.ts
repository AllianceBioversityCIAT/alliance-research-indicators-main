// @akili-spec institutional-performance/kpi-reporting
import 'reflect-metadata';
import 'dotenv/config';
import { Global, Module } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { KpiReportingModule } from '../src/domain/entities/kpi-reporting/kpi-reporting.module';
import { ReportReadService } from '../src/domain/entities/kpi-reporting/report-read.service';
import { ReportWriteService } from '../src/domain/entities/kpi-reporting/report-write.service';
import { OrgStructureReadService } from '../src/domain/entities/organizational-structure/org-structure-read.service';
import { SecRolesEnum } from '../src/domain/shared/enum/sec_role.enum';
import { RequestUser } from '../src/domain/shared/global-dto/request-with-user.dto';
import { SetUpInterceptor } from '../src/domain/shared/Interceptors/setup.interceptor';
import { CurrentUserUtil } from '../src/domain/shared/utils/current-user.util';
import { OrgFixtures } from './support/org-structure-fixtures';
import {
  createStfDataSource,
  StrategyFrameworkFixtures,
} from './support/strategy-framework-fixtures';

/**
 * kpi-reporting T-18: *Shared with my unit* (R2 `sharedWithMe[]`, each
 * report's own `sharedContributions[]`), `OrgStructureReadService.descendants`
 * and the reciprocal warnings of R3 and R4, on the REAL local scratch MySQL
 * (`ARI_TEST_MYSQL_*`, refused unless local). KZ-001: assertions are on what
 * the services return and on rows read back with SELECT.
 *
 * KZ-017, what this file cannot reach:
 *  - there is no controller: `warnings[]` is asserted on the service result,
 *    the envelope and DTO serialisation are the controller spec's;
 *  - the caller is a `RequestUser` literal (no JWT, no profile simulation);
 *  - the reporting YEAR is the scratch `app_config` value through the real
 *    `KpiReportingYearResolver` (not stubbed), so every KPI-year here is of it;
 *  - the structure is the one this fixture builds, with versions inserted by
 *    SQL in combinations the server's own save path can produce (a unit
 *    re-parented from next year; a version ended after an entry named it).
 *
 * Fixture (disqualifier: one level cannot test sub-units): the parent P (L2)
 * has the child CH (L3) and below it the grandchild G (L4). M is under P until
 * the end of the reporting year, so it is a sub-unit in that year. F is under
 * Q in the reporting year and moves under P only the year after. X is under P
 * when an entry names it and its version is ended afterwards (the transition is
 * arranged in the test, KZ-015).
 *
 * Isolation: its OWN org units, staff, users (prefix `__KR18_`, sec_users
 * 9_118_000_xxx), portfolio, KPIs and KPI-years; deletes exactly those in
 * `afterAll`. The one shared row is `KPI.REPORTING_OPEN` (saved, set, restored).
 */

const PREFIX = '__KR18_';
/** Every submit needs one evidence link (R-RPT-007, I3). */
const LINK = { url: 'https://example.org/evidence' };
const USER_BASE = 9118000000;
const UOM_COUNT = 2;
const L2 = 21;
const L3 = 22;
const L4 = 23;

type Row = Record<string, any>;

describe('Shared with my unit, descendants and reciprocal warnings (kpi-reporting T-18)', () => {
  let dataSource: DataSource;
  let moduleRef: TestingModule;
  let write: ReportWriteService;
  let read: ReportReadService;
  let orgRead: OrgStructureReadService;
  let org: OrgFixtures;
  let sf: StrategyFrameworkFixtures;

  let portfolioId: number;
  let indicatorId: number;
  let YEAR: number;
  let spec: number;
  let africa: number;
  let other: number;
  let P: number;
  let CH: number;
  let G: number;
  let M: number;
  let Q: number;
  let F: number;
  let X: number;
  let nextKpiNumber = 1;
  const kpiYearIds: number[] = [];
  const kpiIds: number[] = [];
  const userIds: number[] = [];

  const OPEN_KEY = 'KPI.REPORTING_OPEN';
  let openOriginal: { simple_value: string | null; is_active: number } | null =
    null;

  const user = (suffix: number): RequestUser => ({
    sec_user_id: USER_BASE + suffix,
    roles: [SecRolesEnum.CONTRIBUTOR],
  });
  const dirSpec = user(1);
  const dirAfrica = user(2);
  const dirOther = user(3);
  const dirP = user(4);
  const entry = (
    value: number,
    orgUnitIds: number[],
    description = 'work',
  ) => ({
    value,
    description,
    orgUnitIds,
  });

  const secUser = async (suffix: number, carnet: string, first: string) => {
    const id = USER_BASE + suffix;
    await dataSource.query(
      `INSERT INTO sec_users (sec_user_id, first_name, last_name, email, carnet, created_at)
       VALUES (?, ?, 'Tester', ?, ?, NOW())`,
      [id, first, `kr18_${suffix}@example.org`, carnet],
    );
    userIds.push(id);
  };

  const kpiYear = async (
    units: number[],
    year = YEAR,
    joint = true,
  ): Promise<number> => {
    const number = nextKpiNumber++;
    const code = `KPI-${String(number).padStart(3, '0')}`;
    const kpi = await dataSource.query(
      `INSERT INTO institutional_kpis (portfolio_id, number, code, created_at)
       VALUES (?, ?, ?, NOW())`,
      [portfolioId, number, code],
    );
    kpiIds.push(Number(kpi.insertId));
    const row = await dataSource.query(
      `INSERT INTO institutional_kpi_years
         (kpi_id, portfolio_id, year, indicator_element_id, statement, unit_value_id,
          target_mode, joint_reporting, status, created_at)
       VALUES (?, ?, ?, ?, 'KR18 statement', ?, 'ORGANIZATION', ?, 'PUBLISHED', NOW())`,
      [
        Number(kpi.insertId),
        portfolioId,
        year,
        indicatorId,
        UOM_COUNT,
        joint ? 1 : 0,
      ],
    );
    const id = Number(row.insertId);
    kpiYearIds.push(id);
    for (const [index, orgUnitId] of units.entries()) {
      await dataSource.query(
        `INSERT INTO institutional_kpi_year_units (kpi_year_id, org_unit_id, position, created_at)
         VALUES (?, ?, ?, NOW())`,
        [id, orgUnitId, index + 1],
      );
    }
    return id;
  };

  const storedValue = async (
    kpiYearId: number,
    unitId: number,
  ): Promise<string | null> => {
    const rows: Row[] = await dataSource.query(
      'SELECT value FROM institutional_kpi_reports WHERE kpi_year_id = ? AND org_unit_id = ?',
      [kpiYearId, unitId],
    );
    return rows[0]?.value ?? null;
  };

  beforeAll(async () => {
    dataSource = await createStfDataSource('kpi-reporting-shared-with');
    sf = new StrategyFrameworkFixtures(dataSource);
    org = new OrgFixtures(dataSource, PREFIX);

    const [open] = (await dataSource.query(
      'SELECT simple_value, is_active FROM app_config WHERE `key` = ?',
      [OPEN_KEY],
    )) as Array<{ simple_value: string | null; is_active: number }>;
    openOriginal = open ?? null;
    const [reportingYear] = (await dataSource.query(
      'SELECT simple_value FROM app_config WHERE `key` = ? AND is_active = 1',
      ['KPI.REPORTING_YEAR'],
    )) as Array<{ simple_value: string }>;
    YEAR = Number(reportingYear.simple_value);
    expect(YEAR).toBeGreaterThan(2000);

    @Global()
    @Module({
      providers: [{ provide: CurrentUserUtil, useValue: { user_id: 1 } }],
      exports: [CurrentUserUtil],
    })
    class Kr18GlobalModule {}

    moduleRef = await Test.createTestingModule({
      imports: [
        TypeOrmModule.forRootAsync({
          useFactory: () => ({
            type: 'mysql' as const,
            synchronize: false,
            migrationsRun: false,
            logging: false,
            retryAttempts: 1,
            autoLoadEntities: false,
            manualInitialization: true,
          }),
          dataSourceFactory: async () => dataSource,
        }),
        Kr18GlobalModule,
        KpiReportingModule,
      ],
    })
      .overrideInterceptor(SetUpInterceptor)
      .useValue({ intercept: (_ctx, next) => next.handle() })
      .compile();
    await moduleRef.init();
    write = moduleRef.get(ReportWriteService, { strict: false });
    read = moduleRef.get(ReportReadService, { strict: false });
    orgRead = moduleRef.get(OrgStructureReadService, { strict: false });

    portfolioId = await sf.portfolio('KR18');
    const level = async (depth: number, indicator: number) =>
      Number(
        (
          await dataSource.query(
            `INSERT INTO framework_levels (portfolio_id, depth, name, plural_name, short_label, is_indicator_level, created_at)
             VALUES (?, ?, ?, ?, ?, ?, NOW())`,
            [
              portfolioId,
              depth,
              `L${depth}`,
              `L${depth}s`,
              `L${depth}`,
              indicator,
            ],
          )
        ).insertId,
      );
    const element = async (
      levelId: number,
      parentId: number | null,
      code: string,
    ) =>
      Number(
        (
          await dataSource.query(
            `INSERT INTO framework_elements (portfolio_id, level_id, parent_id, code, name, created_at)
             VALUES (?, ?, ?, ?, ?, NOW())`,
            [portfolioId, levelId, parentId, code, `Element ${code}`],
          )
        ).insertId,
      );
    const root = await element(await level(1, 0), null, '1');
    indicatorId = await element(await level(2, 1), root, '1.1');

    const DS = await org.staff('DS', 'Dir', 'Spec', true);
    const DA = await org.staff('DA', 'Dir', 'Africa', true);
    const DO = await org.staff('DO', 'Dir', 'Other', true);
    const DP = await org.staff('DP', 'Dir', 'Parent', true);
    const root2 = (name: string, acronym: string, directorCarnet: string) => [
      { from: 2020, to: null, name, acronym, directorCarnet, levelId: L2 },
    ];
    spec = await org.unit('SPEC', root2('KR18 Spec', 'KSPEC', DS));
    africa = await org.unit('AFR', root2('KR18 Africa', 'KAFR', DA));
    other = await org.unit('OTH', root2('KR18 Other', 'KOTH', DO));
    P = await org.unit('P', root2('KR18 Parent', 'KP', DP));
    Q = await org.unit('Q', root2('KR18 Q', 'KQ', DO));
    const under = (
      parentId: number,
      levelId: number,
      name: string,
      from = 2020,
      to: number | null = null,
    ) => ({ from, to, name, acronym: name, levelId, parentId });
    CH = await org.unit('CH', [under(P, L3, 'KR18 Child')]);
    G = await org.unit('G', [under(CH, L4, 'KR18 Grandchild')]);
    // Under P until the end of the reporting year: a sub-unit in that year.
    M = await org.unit('M', [under(P, L3, 'KR18 Mid', 2020, YEAR + 1)]);
    // Under Q in the reporting year, under P only from the year after.
    F = await org.unit('F', [
      under(Q, L3, 'KR18 Future', 2020, YEAR + 1),
      under(P, L3, 'KR18 Future', YEAR + 1, null),
    ]);
    X = await org.unit('X', [under(P, L3, 'KR18 Ended')]);

    await secUser(1, DS, 'Sam');
    await secUser(2, DA, 'Ana');
    await secUser(3, DO, 'Omar');
    await secUser(4, DP, 'Pia');
  }, 120000);

  beforeEach(async () => {
    await dataSource.query(
      'UPDATE app_config SET simple_value = ?, is_active = 1 WHERE `key` = ?',
      ['true', OPEN_KEY],
    );
  });

  afterAll(async () => {
    try {
      if (dataSource?.isInitialized) {
        if (openOriginal) {
          await dataSource.query(
            'UPDATE app_config SET simple_value = ?, is_active = ? WHERE `key` = ?',
            [openOriginal.simple_value, openOriginal.is_active, OPEN_KEY],
          );
        }
        if (kpiYearIds.length > 0) {
          const marks = kpiYearIds.map(() => '?').join(', ');
          await dataSource.query(
            `DELETE FROM institutional_kpi_report_history WHERE report_id IN
               (SELECT id FROM institutional_kpi_reports WHERE kpi_year_id IN (${marks}))`,
            kpiYearIds,
          );
          await dataSource.query(
            `DELETE FROM institutional_kpi_reports WHERE kpi_year_id IN (${marks})`,
            kpiYearIds,
          );
          await dataSource.query(
            `DELETE FROM institutional_kpi_year_units WHERE kpi_year_id IN (${marks})`,
            kpiYearIds,
          );
          await dataSource.query(
            `DELETE FROM institutional_kpi_years WHERE id IN (${marks})`,
            kpiYearIds,
          );
        }
        if (kpiIds.length > 0) {
          await dataSource.query(
            `DELETE FROM institutional_kpis WHERE id IN (${kpiIds.map(() => '?').join(', ')})`,
            kpiIds,
          );
        }
        if (userIds.length > 0) {
          await dataSource.query(
            `DELETE FROM sec_users WHERE sec_user_id IN (${userIds.map(() => '?').join(', ')}) AND email LIKE 'kr18\\_%'`,
            userIds,
          );
        }
        await org?.cleanup();
        await sf?.cleanup();
      }
    } finally {
      if (moduleRef) await moduleRef.close();
      if (dataSource?.isInitialized) await dataSource.destroy();
    }
  });

  // ------------------------------------------------------------ descendants

  it('B-4 descendants: children and grandchildren, a sub-unit that ends after the year is in it, one that moves under the unit only next year is NOT; the next year shows the move', async () => {
    const inYear = await orgRead.descendants(P, YEAR);
    expect(inYear).toEqual([CH, G, M, X].sort((a, b) => a - b));
    expect(inYear).not.toContain(F);
    expect(inYear).not.toContain(P);

    const nextYear = await orgRead.descendants(P, YEAR + 1);
    expect(nextYear).toEqual([CH, G, F, X].sort((a, b) => a - b));
    expect(nextYear).not.toContain(M);

    expect(await orgRead.descendants(CH, YEAR)).toEqual([G]);
    expect(await orgRead.descendants(G, YEAR)).toEqual([]);
  });

  // ----------------------------------------------------------- shared with

  it('R-RPT-021 AC.1/AC.2 and scenario "Africa sees what SPEC reported with it": a Draft entry is listed with its Draft chip, the chip follows the submit, and Africa\'s value is NOT increased', async () => {
    const ky = await kpiYear([spec, africa]);
    await write.save(dirAfrica, ky, africa, {
      rowVersion: null,
      value: 10,
      description: 'Africa own work',
    });
    await write.save(dirSpec, ky, spec, {
      rowVersion: null,
      description: 'SPEC work',
      sharedContributions: [
        entry(4, [africa], 'Done with Africa'),
        entry(3, [other], 'Done with Other'),
      ],
    });

    const draft = await read.page(dirAfrica, ky, africa);
    expect(draft.sharedWithMe).toEqual([
      {
        fromUnit: { id: spec, acronym: 'KSPEC', name: 'KR18 Spec' },
        status: 'DRAFT',
        value: 4,
        description: 'Done with Africa',
        date: expect.any(String),
      },
    ]);
    // Africa's report value is what Africa typed, and the page value ignores Drafts.
    expect(draft.reports.find((r) => r.id === africa)?.value).toBe(10);

    await write.submit(dirSpec, ky, spec, {
      rowVersion: 1,
      sharedContributions: [
        entry(4, [africa], 'Done with Africa'),
        entry(3, [other], 'Done with Other'),
      ],
      links: [LINK],
    });
    await write.submit(dirAfrica, ky, africa, {
      rowVersion: 1,
      links: [LINK],
    });
    const submitted = await read.page(dirAfrica, ky, africa);
    expect(submitted.sharedWithMe.map((e) => e.status)).toEqual(['SUBMITTED']);
    // 7 (SPEC) + 10 (Africa): the 4 shared with Africa is not added again.
    expect(submitted.cards.progress.value).toBe(17);
    expect(await storedValue(ky, africa)).toBe('10.0000');
  });

  it('R-RPT-021: sub-units count (a grandchild entry shows for its parent), a sub-unit that ended after being named does not, one moved under the unit next year does not, and a unit sees nothing of its own report', async () => {
    const ky = await kpiYear([spec, other]);
    await write.save(dirSpec, ky, spec, {
      rowVersion: null,
      description: 'SPEC',
      sharedContributions: [
        entry(1, [P], 'direct'),
        entry(2, [G], 'grandchild'),
        entry(3, [M], 'mid-year sub-unit'),
        entry(4, [F], 'moves next year'),
        entry(5, [X], 'ends after being named'),
      ],
    });
    await write.save(dirOther, ky, other, {
      rowVersion: null,
      description: 'OTHER',
      sharedContributions: [entry(6, [spec], 'other with spec')],
    });
    // The arranged transition (KZ-015): X's only version ends at the start of the reporting year.
    await dataSource.query(
      'UPDATE org_unit_versions SET valid_to_year = ? WHERE org_unit_id = ?',
      [YEAR, X],
    );
    try {
      const forP = await read.page(dirP, ky, P);
      expect(forP.sharedWithMe.map((e) => e.description)).toEqual([
        'direct',
        'grandchild',
        'mid-year sub-unit',
      ]);
      expect(forP.sharedWithMe.every((e) => e.fromUnit.id === spec)).toBe(true);

      const forCh = await read.page(dirP, ky, CH);
      expect(forCh.sharedWithMe.map((e) => e.description)).toEqual([
        'grandchild',
      ]);

      // SPEC sees OTHER's entry only, never its own.
      const forSpec = await read.page(dirSpec, ky, spec);
      expect(forSpec.sharedWithMe.map((e) => e.description)).toEqual([
        'other with spec',
      ]);
    } finally {
      await dataSource.query(
        'UPDATE org_unit_versions SET valid_to_year = NULL WHERE org_unit_id = ?',
        [X],
      );
    }
  });

  it('R2 reports[].sharedContributions: each report returns its own entries in entry order with sorted units; a report without entries returns []', async () => {
    const ky = await kpiYear([spec, other]);
    await write.save(dirSpec, ky, spec, {
      rowVersion: null,
      description: 'SPEC',
      sharedContributions: [
        entry(2, [other, africa].reverse(), 'second written first'),
        entry(1, [africa], 'then this'),
      ],
    });
    const page = await read.page(dirSpec, ky, spec);
    const mine = page.reports.find((r) => r.id === spec);
    expect(mine?.sharedContributions).toEqual([
      {
        value: 2,
        description: 'second written first',
        orgUnitIds: [other, africa].sort((a, b) => a - b),
      },
      { value: 1, description: 'then this', orgUnitIds: [africa] },
    ]);
    expect(
      page.reports.find((r) => r.id === other)?.sharedContributions,
    ).toEqual([]);
  });

  // ------------------------------------------------------------- structure

  it('R2 structure[] (R-RPT-020): a joint KPI-year lists the units covering its year with their parent in that year; a unit not covering it is absent; a non-admin reader gets it', async () => {
    const ky = await kpiYear([spec, other]);
    // The arranged transition (KZ-015): X's only version ends at the start of the year.
    await dataSource.query(
      'UPDATE org_unit_versions SET valid_to_year = ? WHERE org_unit_id = ?',
      [YEAR, X],
    );
    try {
      // dirSpec is a CONTRIBUTOR, not an editor or admin.
      const page = await read.page(dirSpec, ky, spec);
      expect(page.jointReporting).toBe(true);
      const mine = [spec, africa, other, P, Q, CH, G, M, F];
      const byId = new Map(page.structure.map((u) => [u.id, u]));
      expect(page.structure.map((u) => u.id)).toEqual(
        [...page.structure.map((u) => u.id)].sort((a, b) => a - b),
      );
      expect(byId.get(P)).toEqual({
        id: P,
        name: 'KR18 Parent',
        acronym: 'KP',
        parentId: null,
      });
      expect(byId.get(CH)).toEqual({
        id: CH,
        name: 'KR18 Child',
        acronym: 'KR18 Child',
        parentId: P,
      });
      expect(byId.get(G)?.parentId).toBe(CH);
      // F's parent is the one of THIS year (Q), not next year's (P).
      expect(byId.get(F)?.parentId).toBe(Q);
      expect(byId.get(M)?.parentId).toBe(P);
      for (const id of mine) expect(byId.has(id)).toBe(true);
      // X's version ended before the year: not covering, so absent.
      expect(byId.has(X)).toBe(false);
    } finally {
      await dataSource.query(
        'UPDATE org_unit_versions SET valid_to_year = NULL WHERE org_unit_id = ?',
        [X],
      );
    }
  });

  it('R2 structure[]: for the next year F has its next-year parent P and M (ended) is absent', async () => {
    const ky = await kpiYear([spec, other], YEAR + 1);
    const page = await read.page(dirSpec, ky, spec);
    const byId = new Map(page.structure.map((u) => [u.id, u]));
    expect(byId.get(F)?.parentId).toBe(P);
    expect(byId.has(M)).toBe(false);
  });

  it('R2 structure[]: a non-joint KPI-year returns jointReporting false and structure []', async () => {
    const ky = await kpiYear([spec, other], YEAR, false);
    const page = await read.page(dirSpec, ky, spec);
    expect(page.jointReporting).toBe(false);
    expect(page.structure).toEqual([]);
  });

  // ------------------------------------------------------------- warnings

  it('R-RPT-022 scenario "Warning on a reciprocal entry": the save succeeds with a warning naming SPEC and 4, the value is not reduced, and with both submitted the sum is 7 + 4 = 11', async () => {
    const ky = await kpiYear([spec, africa]);
    const specSave = await write.save(dirSpec, ky, spec, {
      rowVersion: null,
      description: 'SPEC',
      sharedContributions: [entry(4, [africa]), entry(3, [other])],
    });
    // Nobody reported anything naming SPEC yet: no warning.
    expect(specSave.warnings).toEqual([]);

    const saved = await write.save(dirAfrica, ky, africa, {
      rowVersion: null,
      description: 'Africa',
      sharedContributions: [entry(4, [spec])],
    });
    expect(saved).toMatchObject({ status: 'DRAFT', value: 4 });
    expect(saved.warnings).toEqual([
      { unitId: spec, unitName: 'KSPEC', value: 4 },
    ]);

    // The same save again changes nothing and still warns.
    const again = await write.save(dirAfrica, ky, africa, {
      rowVersion: 1,
      sharedContributions: [entry(4, [spec])],
    });
    expect(again.rowVersion).toBe(1);
    expect(again.warnings).toEqual([
      { unitId: spec, unitName: 'KSPEC', value: 4 },
    ]);

    // Submit warns too, and the submit succeeds.
    const africaSubmit = await write.submit(dirAfrica, ky, africa, {
      rowVersion: 1,
      sharedContributions: [entry(4, [spec])],
      links: [LINK],
    });
    expect(africaSubmit.status).toBe('SUBMITTED');
    expect(africaSubmit.warnings).toEqual([
      { unitId: spec, unitName: 'KSPEC', value: 4 },
    ]);
    const specSubmit = await write.submit(dirSpec, ky, spec, {
      rowVersion: 1,
      links: [LINK],
    });
    expect(specSubmit.status).toBe('SUBMITTED');
    // SPEC's own submit sees Africa's reciprocal entry (any status).
    expect(specSubmit.warnings).toEqual([
      { unitId: africa, unitName: 'KAFR', value: 4 },
    ]);

    const rows: Row[] = await dataSource.query(
      'SELECT SUM(value) AS total FROM institutional_kpi_reports WHERE kpi_year_id = ?',
      [ky],
    );
    expect(Number(rows[0].total)).toBe(11);
  });

  it('R-RPT-022 AC.1: no warning without a reciprocal entry, and one naming a sub-unit of the saving unit counts', async () => {
    const ky = await kpiYear([spec, other, P]);
    // OTHER names SPEC only; SPEC saving an entry naming OTHER finds nothing naming SPEC... except OTHER's.
    await write.save(dirOther, ky, other, {
      rowVersion: null,
      description: 'OTHER',
      sharedContributions: [entry(2, [P])],
    });
    // SPEC names OTHER, but OTHER's entry names P, not SPEC: no warning.
    const none = await write.save(dirSpec, ky, spec, {
      rowVersion: null,
      description: 'SPEC',
      sharedContributions: [entry(1, [other])],
    });
    expect(none.warnings).toEqual([]);

    // SPEC's entry names G, a grandchild of P: P saving an entry naming SPEC is warned.
    await write.save(dirSpec, ky, spec, {
      rowVersion: 1,
      sharedContributions: [
        entry(1, [other]),
        entry(3, [G], 'with the grandchild'),
      ],
    });
    const viaSub = await write.save(dirP, ky, P, {
      rowVersion: null,
      description: 'P',
      sharedContributions: [entry(2, [spec])],
    });
    expect(viaSub.warnings).toEqual([
      { unitId: spec, unitName: 'KSPEC', value: 3 },
    ]);
  });
});
