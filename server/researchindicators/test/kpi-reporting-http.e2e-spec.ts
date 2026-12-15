import 'dotenv/config';
import { INestApplication, VersioningType } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import * as bcrypt from 'bcrypt';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { OrgFixtures } from './support/org-structure-fixtures';

// @akili-spec institutional-performance/kpi-reporting - T-10
//
// R-RPT-004 AC.1 / AC.2, R-RPT-002 AC.1, NFR-RPT-002, B-15: the seven personas
// end to end over HTTP. Boots the REAL `AppModule` (entities.module.ts +
// main.routes.ts + the real `JwtMiddleware`, `RolesGuard`,
// `HumanCredentialGuard`, `ValidationPipe`, `KpiExceptionFilter`) on the local
// scratch schema, with the REAL `ReportingAccessService` and write pipeline
// reading the REAL org structure and `sec_users.carnet`. Nothing about access
// is mocked: the DISQUALIFIER of the task is a mocked access service.
//
// Authentication, and what it cannot reach (KZ-017):
//  - the machine token is REAL: an `app_secrets` row with a bcrypt hash whose
//    responsible user is an ODS Admin, sent as base64({client_id,client_secret})
//    through the real `AppSecretsService.validation`. This is the case that
//    makes `HumanCredentialGuard` matter: without it that token writes as Admin;
//  - the user personas are NOT real ROAR JWTs: `RoarManagementService.validateToken`
//    (the call to the ROAR service that checks a JWT signature) is stubbed to
//    return the persona for the token string. Everything after it is real
//    (header parsing, token-type detection, impersonation step, `req.credential`).
//    A real Cognito/ROAR JWT, its signature and its expiry are therefore not
//    exercised here;
//  - `ARI_LOCAL_AUTH_BYPASS` is forced `false`, so an unauthenticated request
//    takes the real 401 path;
//  - profile simulation (`X-Impersonation-Session`) is not used;
//  - increments I2 to I4 (shared contributions, evidence, STAR) do not exist.
//
// ISOLATION (as institutional-kpis.app-boot.e2e-spec.ts): CORE `ARI_MYSQL_*`
// is retargeted to `ARI_TEST_MYSQL_*` BEFORE AppModule is evaluated, and the
// suite refuses to boot unless that target is a loopback host whose schema name
// contains "scratch". The suite creates its OWN portfolio (years 2090-2090, so
// it never competes with the seed portfolio for "the portfolio covering the
// reporting year"), KPIs, KPI-years, org units, staff, users and one app secret
// (prefix `__K10_`, sec_users 9_110_000_xxx) and deletes exactly those ids in
// `afterAll`. The one shared row is `KPI.REPORTING_OPEN`: saved, set per test,
// restored (value AND is_active). `KPI.REPORTING_YEAR` is only read.
// Run with `npm run test:e2e` (test/jest-e2e.json).

const requireInherited = (name: string): string => {
  const value = process.env[name];
  if (!value) {
    throw new Error(
      `abort before boot: ${name} is unset; no CORE/Dev fallback`,
    );
  }
  return value;
};

const host = requireInherited('ARI_TEST_MYSQL_HOST');
const name = requireInherited('ARI_TEST_MYSQL_NAME');
if (!['127.0.0.1', 'localhost'].includes(host) || !/scratch/i.test(name)) {
  throw new Error(
    `abort before boot: ${host}/${name} is not the local disposable scratch schema`,
  );
}
process.env.ARI_MYSQL_HOST = host;
process.env.ARI_MYSQL_USER_NAME = requireInherited('ARI_TEST_MYSQL_USER_NAME');
process.env.ARI_MYSQL_USER_PASS = requireInherited('ARI_TEST_MYSQL_USER_PASS');
process.env.ARI_MYSQL_NAME = name;
process.env.DB_PORT = requireInherited('ARI_TEST_MYSQL_PORT');

const SINK = 'http://127.0.0.1:9';
for (const key of [
  'ARI_ROAR_MANAGEMENT_HOST',
  'ARI_OPENSEARCH_URL',
  'ARI_OPEN_SEARCH_PRMS_HOST',
  'ARI_SEARCH_PRMS_URL',
  'ARI_CLARISA_HOST',
  'ARI_AGRESSO_URL',
  'ARI_TIP_API_URL',
  'STAR_MS_FILE_MANAGER_URL',
  'STAR_MS_AI_URL',
]) {
  process.env[key] = SINK;
}
process.env.ARI_MQ_HOST = '127.0.0.1:9';
process.env.ARI_IS_PRODUCTION = 'false';
// The opposite of the app-boot suite: authentication must be REAL here.
process.env.ARI_LOCAL_AUTH_BYPASS = 'false';

const PREFIX = '__K10_';
const USER_BASE = 9110000000;
const BASE = '/api/kpi-reporting';
const ROLE_SYSTEM_ADMIN = 1;
const ROLE_CONTRIBUTOR = 3;
const ROLE_ODS_ADMIN = 11;
const OPEN_KEY = 'KPI.REPORTING_OPEN';
const MACHINE_FORBIDDEN =
  'This action requires a signed-in user; machine credentials are not allowed.';
const CLOSED = 'Reporting is closed.';

type Row = Record<string, any>;
type Persona =
  | 'ods'
  | 'sys'
  | 'dirA'
  | 'delA'
  | 'delB'
  | 'dirC'
  | 'outsider'
  | 'noCarnet';

describe('KPI reporting over HTTP on the real AppModule (kpi-reporting T-10)', () => {
  let app: INestApplication;
  let dataSource: DataSource;
  let moduleFixture: TestingModule;
  let org: OrgFixtures;
  let server: ReturnType<INestApplication['getHttpServer']>;

  let YEAR: number;
  let portfolioId: number;
  let indicatorId: number;
  let unitA: number;
  let unitB: number;
  let unitC: number;
  let versionB: number;
  let nextKpiNumber = 1;
  const kpiYearIds: number[] = [];
  const kpiIds: number[] = [];
  const userIds: number[] = [];
  const secretIds: number[] = [];
  let machineToken: string;
  let openOriginal: { simple_value: string | null; is_active: number } | null =
    null;

  const personas: Record<
    Persona,
    { id: number; carnet: string | null; roles: number[] }
  > = {
    ods: { id: USER_BASE + 1, carnet: null, roles: [ROLE_ODS_ADMIN] },
    sys: { id: USER_BASE + 2, carnet: null, roles: [ROLE_SYSTEM_ADMIN] },
    dirA: {
      id: USER_BASE + 3,
      carnet: `${PREFIX}DA`,
      roles: [ROLE_CONTRIBUTOR],
    },
    delA: {
      id: USER_BASE + 4,
      carnet: `${PREFIX}EA`,
      roles: [ROLE_CONTRIBUTOR],
    },
    delB: {
      id: USER_BASE + 5,
      carnet: `${PREFIX}EB`,
      roles: [ROLE_CONTRIBUTOR],
    },
    dirC: {
      id: USER_BASE + 6,
      carnet: `${PREFIX}DC`,
      roles: [ROLE_CONTRIBUTOR],
    },
    outsider: {
      id: USER_BASE + 7,
      carnet: `${PREFIX}NONE`,
      roles: [ROLE_CONTRIBUTOR],
    },
    noCarnet: { id: USER_BASE + 8, carnet: null, roles: [ROLE_CONTRIBUTOR] },
  };
  const MACHINE_USER = USER_BASE + 9;

  const tokenOf = (persona: Persona) => `persona-${persona}`;

  type Who = Persona | 'machine' | 'anonymous';
  const authHeader = (who: Who): string | undefined => {
    if (who === 'anonymous') return undefined;
    return `Bearer ${who === 'machine' ? machineToken : tokenOf(who)}`;
  };
  const send = (
    who: Who,
    method: 'get' | 'put' | 'post',
    url: string,
    body?: Record<string, unknown>,
  ) => {
    let call = request(server)[method](url);
    const header = authHeader(who);
    if (header) call = call.set('Authorization', header);
    return body ? call.send(body) : call;
  };

  const setSwitch = async (value: string): Promise<void> => {
    await dataSource.query(
      'UPDATE app_config SET simple_value = ?, is_active = 1 WHERE `key` = ?',
      [value, OPEN_KEY],
    );
  };

  const secUser = async (
    id: number,
    carnet: string | null,
    first: string,
    last: string,
  ) => {
    await dataSource.query(
      `INSERT INTO sec_users (sec_user_id, first_name, last_name, email, carnet, created_at)
       VALUES (?, ?, ?, ?, ?, NOW())`,
      [id, first, last, `k10_${id}@example.org`, carnet],
    );
    userIds.push(id);
  };

  /** A published (or draft) KPI-year of the reporting year, contributed by A and B. */
  const kpiYear = async (
    opts: { status?: 'DRAFT' | 'PUBLISHED'; units?: number[] } = {},
  ): Promise<number> => {
    const number = nextKpiNumber++;
    const kpi = await dataSource.query(
      `INSERT INTO institutional_kpis (portfolio_id, number, code, created_at)
       VALUES (?, ?, ?, NOW())`,
      [portfolioId, number, `KPI-${String(number).padStart(3, '0')}`],
    );
    kpiIds.push(Number(kpi.insertId));
    const row = await dataSource.query(
      `INSERT INTO institutional_kpi_years
         (kpi_id, portfolio_id, year, indicator_element_id, statement, unit_value_id,
          target_mode, joint_reporting, status, created_at)
       VALUES (?, ?, ?, ?, 'K10 statement', 2, 'ORGANIZATION', 0, ?, NOW())`,
      [
        Number(kpi.insertId),
        portfolioId,
        YEAR,
        indicatorId,
        opts.status ?? 'PUBLISHED',
      ],
    );
    const id = Number(row.insertId);
    kpiYearIds.push(id);
    for (const [index, orgUnitId] of (opts.units ?? [unitA, unitB]).entries()) {
      await dataSource.query(
        `INSERT INTO institutional_kpi_year_units (kpi_year_id, org_unit_id, position, created_at)
         VALUES (?, ?, ?, NOW())`,
        [id, orgUnitId, index + 1],
      );
    }
    return id;
  };

  const reportsOf = async (kpiYearId: number, unitId: number): Promise<Row[]> =>
    dataSource.query(
      `SELECT status, value, description, row_version, last_saved_by, last_saved_capacity
         FROM institutional_kpi_reports WHERE kpi_year_id = ? AND org_unit_id = ?`,
      [kpiYearId, unitId],
    );

  const saveUrl = (kpiYearId: number, unitId: number, tail = '') =>
    `${BASE}/${kpiYearId}/units/${unitId}${tail}`;
  const saveBody = {
    rowVersion: null,
    value: 5,
    description: 'K10 text',
    links: [{ url: 'https://example.org/evidence', label: 'Evidence' }],
  };

  beforeAll(async () => {
    const { AppModule } = await import('../src/app.module');
    const { RoarManagementService } = await import(
      '../src/domain/tools/roar-management/roar-management.service'
    );

    // Stub ONLY the ROAR signature check; everything after it is the real middleware.
    const byToken = new Map<string, Record<string, unknown>>();
    for (const [key, p] of Object.entries(personas)) {
      byToken.set(tokenOf(key as Persona), {
        sec_user_id: p.id,
        email: `k10_${p.id}@example.org`,
        first_name: key,
        last_name: 'K10',
        roles: p.roles,
      });
    }
    jest
      .spyOn(RoarManagementService.prototype, 'validateToken')
      .mockImplementation(async (token: string) => {
        const user = byToken.get(token);
        return user
          ? ({ isValid: true, user } as never)
          : ({ isValid: false } as never);
      });

    moduleFixture = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleFixture.createNestApplication();
    app.setGlobalPrefix('api');
    app.enableVersioning({ type: VersioningType.URI });
    await app.init();
    server = app.getHttpServer();

    dataSource = moduleFixture.get(DataSource);
    const opts = dataSource.options as { host?: string; database?: string };
    if (opts.host !== host || opts.database !== name) {
      throw new Error('AppModule DataSource is not the scratch target');
    }
    org = new OrgFixtures(dataSource, PREFIX);

    const [open] = (await dataSource.query(
      'SELECT simple_value, is_active FROM app_config WHERE `key` = ?',
      [OPEN_KEY],
    )) as Array<{ simple_value: string | null; is_active: number }>;
    openOriginal = open ?? null;
    const [year] = (await dataSource.query(
      'SELECT simple_value FROM app_config WHERE `key` = ? AND is_active = 1',
      ['KPI.REPORTING_YEAR'],
    )) as Array<{ simple_value: string }>;
    YEAR = Number(year.simple_value);
    expect(YEAR).toBeGreaterThan(2000);

    // Own portfolio, outside the reporting year so R0/R1/R6 keep seeing the seed one.
    portfolioId = Number(
      (
        await dataSource.query(
          `INSERT INTO portfolios (name, description, start_year, end_year, is_active, created_at)
           VALUES (?, 'T-10 e2e fixture', 2090, 2090, 1, NOW())`,
          [`${PREFIX}portfolio`],
        )
      ).insertId,
    );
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

    // Org structure. A (director DA, delegate EA) and B (director DB, delegate EB)
    // contribute; C (director DC) does not.
    const DA = await org.staff('DA', 'Dir', 'Alpha', true);
    const DB = await org.staff('DB', 'Dir', 'Beta', true);
    const DC = await org.staff('DC', 'Dir', 'Gamma', true);
    const EA = await org.staff('EA', 'Del', 'Alpha', true);
    const EB = await org.staff('EB', 'Del', 'Beta', true);
    unitA = await org.unit('A', [
      {
        from: 2020,
        to: null,
        name: 'K10 Unit A',
        acronym: 'KTA',
        directorCarnet: DA,
        delegates: [EA],
      },
    ]);
    unitB = await org.unit('B', [
      {
        from: 2020,
        to: null,
        name: 'K10 Unit B',
        acronym: 'KTB',
        directorCarnet: DB,
        delegates: [EB],
      },
    ]);
    unitC = await org.unit('C', [
      {
        from: 2020,
        to: null,
        name: 'K10 Unit C',
        acronym: 'KTC',
        directorCarnet: DC,
      },
    ]);
    versionB = Number(
      (
        (await dataSource.query(
          'SELECT id FROM org_unit_versions WHERE org_unit_id = ?',
          [unitB],
        )) as Array<{ id: number }>
      )[0].id,
    );

    for (const [key, p] of Object.entries(personas)) {
      await secUser(p.id, p.carnet, key, 'K10');
    }
    // The machine token's responsible user: an ODS Admin, with a real role row.
    await secUser(MACHINE_USER, null, 'Machine', 'Owner');
    await dataSource.query(
      `INSERT INTO sec_user_roles (user_id, role_id, is_active, created_at) VALUES (?, ?, 1, NOW())`,
      [MACHINE_USER, ROLE_ODS_ADMIN],
    );
    const clientId = `k10-${Date.now()}`;
    const secret = 'k10-secret';
    const inserted = await dataSource.query(
      `INSERT INTO app_secrets (app_secret_key, app_secret_uuid, app_secret_description, responsible_user_id, created_at)
       VALUES (?, ?, 'K10 e2e machine token', ?, NOW())`,
      [bcrypt.hashSync(secret, 4), clientId, MACHINE_USER],
    );
    secretIds.push(Number(inserted.insertId));
    machineToken = Buffer.from(
      JSON.stringify({ client_id: clientId, client_secret: secret }),
    ).toString('base64');
  }, 180_000);

  beforeEach(async () => {
    await setSwitch('true');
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
        const marks = (ids: number[]) => ids.map(() => '?').join(', ');
        if (kpiYearIds.length > 0) {
          await dataSource.query(
            `DELETE FROM institutional_kpi_report_history WHERE report_id IN
               (SELECT id FROM institutional_kpi_reports WHERE kpi_year_id IN (${marks(kpiYearIds)}))`,
            kpiYearIds,
          );
          await dataSource.query(
            `DELETE FROM institutional_kpi_reports WHERE kpi_year_id IN (${marks(kpiYearIds)})`,
            kpiYearIds,
          );
          await dataSource.query(
            `DELETE FROM institutional_kpi_year_units WHERE kpi_year_id IN (${marks(kpiYearIds)})`,
            kpiYearIds,
          );
          await dataSource.query(
            `DELETE FROM institutional_kpi_years WHERE id IN (${marks(kpiYearIds)})`,
            kpiYearIds,
          );
        }
        if (kpiIds.length > 0) {
          await dataSource.query(
            `DELETE FROM institutional_kpis WHERE id IN (${marks(kpiIds)})`,
            kpiIds,
          );
        }
        if (secretIds.length > 0) {
          await dataSource.query(
            `DELETE FROM app_secrets WHERE app_secret_id IN (${marks(secretIds)}) AND app_secret_uuid LIKE 'k10-%'`,
            secretIds,
          );
        }
        if (userIds.length > 0) {
          await dataSource.query(
            `DELETE FROM sec_user_roles WHERE user_id IN (${marks(userIds)})`,
            userIds,
          );
          await dataSource.query(
            `DELETE FROM sec_users WHERE sec_user_id IN (${marks(userIds)}) AND email LIKE 'k10\\_%'`,
            userIds,
          );
        }
        await org?.cleanup();
        if (portfolioId) {
          // Children first: `parent_id` is RESTRICT.
          await dataSource.query(
            'DELETE FROM framework_elements WHERE portfolio_id = ? AND parent_id IS NOT NULL',
            [portfolioId],
          );
          await dataSource.query(
            'DELETE FROM framework_elements WHERE portfolio_id = ?',
            [portfolioId],
          );
          await dataSource.query(
            'DELETE FROM framework_levels WHERE portfolio_id = ?',
            [portfolioId],
          );
          await dataSource.query(
            'DELETE FROM portfolios WHERE id = ? AND name LIKE ?',
            [portfolioId, `${PREFIX}%`],
          );
        }
      }
    } finally {
      jest.restoreAllMocks();
      await app?.close();
    }
  });

  // ------------------------------------------------------------------ mount

  it('the controller is mounted by the real AppModule, unversioned, with the literals before :kpiYearId', async () => {
    const context = await send('outsider', 'get', `${BASE}/context`);
    expect(context.status).toBe(200);
    expect(context.body.path).toBe(`${BASE}/context`);
    const dashboard = await send(
      'outsider',
      'get',
      `${BASE}/read?year=${YEAR}`,
    );
    expect(dashboard.status).toBe(200);
    expect(Array.isArray(dashboard.body.data)).toBe(true);
    const v1 = await send('outsider', 'get', '/api/v1/kpi-reporting/context');
    expect(v1.status).toBe(404);
  });

  it('Swagger of the booted app lists R0-R6 under the KPI reporting tag', () => {
    const document = SwaggerModule.createDocument(
      app,
      new DocumentBuilder()
        .setTitle('t')
        .setVersion('1')
        .addBearerAuth()
        .build(),
    );
    const found: string[] = [];
    for (const [path, item] of Object.entries(document.paths)) {
      if (!path.startsWith(BASE)) continue;
      for (const method of ['get', 'put', 'post'] as const) {
        const op = item?.[method] as { tags?: string[] } | undefined;
        if (op) {
          expect(op.tags).toEqual(['KPI reporting']);
          found.push(`${method.toUpperCase()} ${path}`);
        }
      }
    }
    console.log(`[T-10 swagger] ${found.sort().join(' | ')}`);
    expect(found.sort()).toEqual(
      [
        `GET ${BASE}/context`,
        `GET ${BASE}`,
        `GET ${BASE}/{kpiYearId}`,
        `PUT ${BASE}/{kpiYearId}/units/{orgUnitId}`,
        `POST ${BASE}/{kpiYearId}/units/{orgUnitId}/submit`,
        `POST ${BASE}/{kpiYearId}/units/{orgUnitId}/reopen`,
        `GET ${BASE}/read`,
      ].sort(),
    );
  });

  // ------------------------------------------------------------------ reads

  describe('R-RPT-004 AC.2: reads', () => {
    const everyone: Who[] = [
      'ods',
      'sys',
      'dirA',
      'delA',
      'dirC',
      'outsider',
      'noCarnet',
      'machine',
    ];

    it.each(everyone)('%s reads R0, R1, R2 and R6 (200)', async (who) => {
      const ky = await kpiYear();
      const [r0, r1, r2, r6] = await Promise.all([
        send(who, 'get', `${BASE}/context`),
        send(who, 'get', `${BASE}?year=${YEAR}`),
        send(who, 'get', `${BASE}/${ky}`),
        send(who, 'get', `${BASE}/read?year=${YEAR}`),
      ]);
      expect([r0.status, r1.status, r2.status, r6.status]).toEqual([
        200, 200, 200, 200,
      ]);
      expect(r2.body.data.kpiYearId).toBe(ky);
    });

    it('an unauthenticated read is 401, as every API; so is an unknown token', async () => {
      for (const url of [
        `${BASE}/context`,
        `${BASE}?year=${YEAR}`,
        `${BASE}/14`,
        `${BASE}/read?year=${YEAR}`,
      ]) {
        const res = await send('anonymous', 'get', url);
        expect({ url, status: res.status }).toEqual({ url, status: 401 });
      }
      const unknown = await request(server)
        .get(`${BASE}/context`)
        .set('Authorization', 'Bearer not-a-known-token');
      expect(unknown.status).toBe(401);
    });

    it('R0 tells each caller their units and role from the REAL org structure', async () => {
      const unitsOf = async (who: Who) =>
        (await send(who, 'get', `${BASE}/context`)).body.data;
      const dirA = await unitsOf('dirA');
      expect(dirA.myUnits.map((u: Row) => u.id)).toEqual([unitA]);
      expect(dirA.isEditor).toBe(false);
      expect((await unitsOf('delA')).myUnits.map((u: Row) => u.id)).toEqual([
        unitA,
      ]);
      expect((await unitsOf('outsider')).myUnits).toEqual([]);
      expect((await unitsOf('noCarnet')).myUnits).toEqual([]);
      const ods = await unitsOf('ods');
      expect(ods.isEditor).toBe(true);
      expect(ods.reportingYear).toBe(YEAR);
      expect((await unitsOf('sys')).isEditor).toBe(true);
    });

    it('R2 canEdit is the write right of the caller, per unit', async () => {
      const ky = await kpiYear();
      const canEdit = async (who: Who) =>
        Object.fromEntries(
          (await send(who, 'get', `${BASE}/${ky}`)).body.data.reports.map(
            (r: Row) => [r.id, r.canEdit],
          ),
        );
      expect(await canEdit('dirA')).toEqual({ [unitA]: true, [unitB]: false });
      expect(await canEdit('ods')).toEqual({ [unitA]: true, [unitB]: true });
      expect(await canEdit('outsider')).toEqual({
        [unitA]: false,
        [unitB]: false,
      });
      expect(await canEdit('noCarnet')).toEqual({
        [unitA]: false,
        [unitB]: false,
      });
    });

    it('a Draft KPI-year is 404 on R2 for every reader (reads hide it)', async () => {
      const draft = await kpiYear({ status: 'DRAFT' });
      for (const who of ['ods', 'dirA', 'machine'] as Who[]) {
        const res = await send(who, 'get', `${BASE}/${draft}`);
        expect({ who, status: res.status }).toEqual({ who, status: 404 });
      }
    });
  });

  // ------------------------------------------------------------------ R3

  describe('R-RPT-004 AC.1 / R-RPT-002 AC.1: R3 save, one request per persona', () => {
    type Case = {
      label: string;
      who: Who;
      unit: () => number;
      switch: 'true' | 'false';
      status: number;
      capacity?: string;
    };
    const cases: Case[] = [
      {
        label: 'ODS Admin',
        who: 'ods',
        unit: () => unitA,
        switch: 'true',
        status: 200,
        capacity: 'ADMIN',
      },
      {
        label: 'System Admin',
        who: 'sys',
        unit: () => unitB,
        switch: 'true',
        status: 200,
        capacity: 'ADMIN',
      },
      {
        label: 'director of A on A',
        who: 'dirA',
        unit: () => unitA,
        switch: 'true',
        status: 200,
        capacity: 'UNIT',
      },
      {
        label: 'delegate of A on A',
        who: 'delA',
        unit: () => unitA,
        switch: 'true',
        status: 200,
        capacity: 'UNIT',
      },
      {
        label: 'director of A on B (another unit)',
        who: 'dirA',
        unit: () => unitB,
        switch: 'true',
        status: 403,
      },
      {
        label: 'delegate of A on B',
        who: 'delA',
        unit: () => unitB,
        switch: 'true',
        status: 403,
      },
      {
        label: 'director of C (non-contributing) on A',
        who: 'dirC',
        unit: () => unitA,
        switch: 'true',
        status: 403,
      },
      {
        label: 'director of C on C (the unit does not contribute)',
        who: 'dirC',
        unit: () => unitC,
        switch: 'true',
        status: 403,
      },
      {
        label: 'ODS Admin on C (the unit does not contribute)',
        who: 'ods',
        unit: () => unitC,
        switch: 'true',
        status: 403,
      },
      {
        label: 'non-member with a carnet',
        who: 'outsider',
        unit: () => unitA,
        switch: 'true',
        status: 403,
      },
      {
        label: 'user without a carnet',
        who: 'noCarnet',
        unit: () => unitA,
        switch: 'true',
        status: 403,
      },
      {
        label: 'machine token of an ODS Admin on A',
        who: 'machine',
        unit: () => unitA,
        switch: 'true',
        status: 403,
      },
      {
        label: 'machine token of an ODS Admin on B',
        who: 'machine',
        unit: () => unitB,
        switch: 'true',
        status: 403,
      },
      {
        label: 'anonymous',
        who: 'anonymous',
        unit: () => unitA,
        switch: 'true',
        status: 401,
      },
      {
        label: 'switch OFF: director of A',
        who: 'dirA',
        unit: () => unitA,
        switch: 'false',
        status: 409,
      },
      {
        label: 'switch OFF: delegate of A',
        who: 'delA',
        unit: () => unitA,
        switch: 'false',
        status: 409,
      },
      {
        label: 'switch OFF: ODS Admin still writes',
        who: 'ods',
        unit: () => unitA,
        switch: 'false',
        status: 200,
        capacity: 'ADMIN',
      },
      {
        label: 'switch OFF: System Admin still writes',
        who: 'sys',
        unit: () => unitB,
        switch: 'false',
        status: 200,
        capacity: 'ADMIN',
      },
    ];

    it.each(cases)(
      '$label -> $status',
      async ({ who, unit, switch: flag, status, capacity }) => {
        await setSwitch(flag);
        const ky = await kpiYear();
        const res = await send(who, 'put', saveUrl(ky, unit()), saveBody);
        expect(res.status).toBe(status);
        const rows = await reportsOf(ky, unit());
        if (status === 200) {
          expect(res.body.data).toMatchObject({
            status: 'DRAFT',
            value: 5,
            rowVersion: 1,
            lastSavedCapacity: capacity,
          });
          expect(rows).toHaveLength(1);
          expect(rows[0]).toMatchObject({
            status: 'DRAFT',
            last_saved_capacity: capacity,
          });
        } else {
          // A refused write leaves NO row behind.
          expect(rows).toHaveLength(0);
        }
        if (who === 'machine') {
          expect(res.body.errors).toBe(MACHINE_FORBIDDEN);
        }
        if (flag === 'false' && status === 409) {
          expect(res.body.errors).toMatchObject({ description: CLOSED });
        }
      },
    );

    it('the machine token is real: the same token reads (200) and the same ODS Admin as a user writes (200)', async () => {
      const ky = await kpiYear();
      expect((await send('machine', 'get', `${BASE}/${ky}`)).status).toBe(200);
      expect(
        (await send('machine', 'put', saveUrl(ky, unitA), saveBody)).status,
      ).toBe(403);
      expect(
        (await send('ods', 'put', saveUrl(ky, unitA), saveBody)).status,
      ).toBe(200);
    });

    it('R-RPT-004 AC.3: a delegate removed from the org structure loses write access on the next request', async () => {
      const ky = await kpiYear();
      const first = await send('delB', 'put', saveUrl(ky, unitB), saveBody);
      expect(first.status).toBe(200);
      await dataSource.query(
        'DELETE FROM org_unit_delegates WHERE org_unit_version_id = ? AND staff_carnet = ?',
        [versionB, `${PREFIX}EB`],
      );
      const second = await send('delB', 'put', saveUrl(ky, unitB), {
        ...saveBody,
        rowVersion: 1,
        value: 6,
      });
      expect(second.status).toBe(403);
      expect((await reportsOf(ky, unitB))[0]).toMatchObject({
        value: '5.0000',
      });
      await org.delegate(versionB, `${PREFIX}EB`);
    });

    it('a stale row version is a 409 that names who saved last; a bad path id or body never reaches the service (400)', async () => {
      const ky = await kpiYear();
      await send('dirA', 'put', saveUrl(ky, unitA), saveBody);
      const stale = await send('dirA', 'put', saveUrl(ky, unitA), saveBody);
      expect(stale.status).toBe(409);
      expect(stale.body.errors).toMatchObject({ field: 'rowVersion' });
      for (const url of [
        `${BASE}/abc/units/${unitA}`,
        `${BASE}/${ky}/units/0`,
        `${BASE}/${ky}/units/1.5`,
      ]) {
        const res = await send('ods', 'put', url, saveBody);
        expect({ url, status: res.status }).toEqual({ url, status: 400 });
      }
      const body = await send('ods', 'put', saveUrl(ky, unitA), {
        rowVersion: 1,
        value: 'x',
      });
      expect(body.status).toBe(400);
    });
  });

  // ------------------------------------------------------------------ R4, R5

  describe('R4 submit and R5 reopen, per persona and state', () => {
    it('R4: director and delegate submit (200 SUBMITTED), ODS Admin and System Admin submit, everyone else 403, nothing is stored for a refused caller', async () => {
      for (const [who, unit] of [
        ['dirA', unitA],
        ['delA', unitA],
        ['ods', unitB],
        ['sys', unitA],
      ] as Array<[Persona, number]>) {
        const ky = await kpiYear();
        const res = await send(
          who,
          'post',
          saveUrl(ky, unit, '/submit'),
          saveBody,
        );
        expect({ who, status: res.status }).toEqual({ who, status: 200 });
        expect(res.body.data.status).toBe('SUBMITTED');
      }
      for (const who of ['outsider', 'noCarnet', 'dirC', 'machine'] as Who[]) {
        const ky = await kpiYear();
        const res = await send(
          who,
          'post',
          saveUrl(ky, unitA, '/submit'),
          saveBody,
        );
        expect({ who, status: res.status }).toEqual({ who, status: 403 });
        expect(await reportsOf(ky, unitA)).toHaveLength(0);
      }
      const ky = await kpiYear();
      expect(
        (
          await send(
            'anonymous',
            'post',
            saveUrl(ky, unitA, '/submit'),
            saveBody,
          )
        ).status,
      ).toBe(401);
    });

    it('R4 without the fields a submit needs is 400 with `missing`, and nothing is stored', async () => {
      const ky = await kpiYear();
      const res = await send('dirA', 'post', saveUrl(ky, unitA, '/submit'), {
        rowVersion: null,
        value: 3,
      });
      expect(res.status).toBe(400);
      expect(res.body.errors.missing).toEqual(['description', 'evidence']);
      expect(await reportsOf(ky, unitA)).toHaveLength(0);
    });

    it('R-RPT-024 AC.1: submit without evidence is 400 listing "at least one evidence link"; with one link it is 200; a bad link is 400 with the reason', async () => {
      const ky = await kpiYear();
      const noLink = {
        rowVersion: null,
        value: 3,
        description: 'text',
      };
      const refused = await send(
        'dirA',
        'post',
        saveUrl(ky, unitA, '/submit'),
        noLink,
      );
      expect(refused.status).toBe(400);
      expect(refused.body.errors.missing).toEqual(['evidence']);
      expect(refused.body.errors.description).toBe(
        'To submit, add at least one evidence link.',
      );
      expect(await reportsOf(ky, unitA)).toHaveLength(0);

      const bad = await send('dirA', 'post', saveUrl(ky, unitA, '/submit'), {
        ...noLink,
        links: [{ url: 'javascript:alert(1)' }],
      });
      expect(bad.status).toBe(400);
      expect(JSON.stringify(bad.body.errors)).toContain('links[0].url');
      expect(await reportsOf(ky, unitA)).toHaveLength(0);

      const ok = await send('dirA', 'post', saveUrl(ky, unitA, '/submit'), {
        ...noLink,
        links: [{ url: 'https://example.org/report', label: 'Report' }],
      });
      expect(ok.status).toBe(200);
      expect(ok.body.data.status).toBe('SUBMITTED');

      // R2 returns the stored link (every signed-in user reads it).
      const page = await send('outsider', 'get', `${BASE}/${ky}`);
      expect(page.status).toBe(200);
      const report = page.body.data.reports.find(
        (r: { id: number }) => r.id === unitA,
      );
      expect(report.evidence).toEqual([
        {
          id: expect.any(Number),
          url: 'https://example.org/report',
          label: 'Report',
        },
      ]);
    });

    it('R5: a unit member reopens its submitted report; outsiders, a user without a carnet and the machine token get 403; the switch off is 409 for the unit and 200 for ODS', async () => {
      const ky = await kpiYear();
      const submitted = await send(
        'dirA',
        'post',
        saveUrl(ky, unitA, '/submit'),
        saveBody,
      );
      expect(submitted.status).toBe(200);
      const version = submitted.body.data.rowVersion;
      for (const who of ['outsider', 'noCarnet', 'dirC', 'machine'] as Who[]) {
        const res = await send(who, 'post', saveUrl(ky, unitA, '/reopen'), {
          rowVersion: version,
        });
        expect({ who, status: res.status }).toEqual({ who, status: 403 });
      }
      expect((await reportsOf(ky, unitA))[0].status).toBe('SUBMITTED');

      await setSwitch('false');
      const closed = await send('dirA', 'post', saveUrl(ky, unitA, '/reopen'), {
        rowVersion: version,
      });
      expect(closed.status).toBe(409);
      expect(closed.body.errors).toMatchObject({ description: CLOSED });
      expect((await reportsOf(ky, unitA))[0].status).toBe('SUBMITTED');
      const byOds = await send('ods', 'post', saveUrl(ky, unitA, '/reopen'), {
        rowVersion: version,
      });
      expect(byOds.status).toBe(200);
      expect(byOds.body.data.status).toBe('DRAFT');

      await setSwitch('true');
      const again = await send('dirA', 'post', saveUrl(ky, unitA, '/reopen'), {
        rowVersion: byOds.body.data.rowVersion,
      });
      expect(again.status).toBe(409); // a Draft is not reopened
    });

    it('a unit cannot edit its submitted report (409); an ODS Admin can and it stays Submitted', async () => {
      const ky = await kpiYear();
      const submitted = await send(
        'dirA',
        'post',
        saveUrl(ky, unitA, '/submit'),
        saveBody,
      );
      const version = submitted.body.data.rowVersion;
      const byUnit = await send('dirA', 'put', saveUrl(ky, unitA), {
        ...saveBody,
        rowVersion: version,
        value: 9,
      });
      expect(byUnit.status).toBe(409);
      const byOds = await send('ods', 'put', saveUrl(ky, unitA), {
        ...saveBody,
        rowVersion: version,
        value: 9,
      });
      expect(byOds.status).toBe(200);
      expect(byOds.body.data).toMatchObject({ status: 'SUBMITTED', value: 9 });
    });
  });

  // ------------------------------------------------------------------ lock

  it('B-15 / JD-W3: a REAL MySQL lock wait timeout (1205) on the KPI-year row is a retryable 409, not a 500', async () => {
    const ky = await kpiYear();
    const holder = dataSource.createQueryRunner();
    await holder.connect();
    try {
      await holder.startTransaction();
      await holder.query(
        'SELECT id FROM institutional_kpi_years WHERE id = ? FOR UPDATE',
        [ky],
      );
      const started = Date.now();
      const res = await send('ods', 'put', saveUrl(ky, unitA), saveBody);
      console.log(
        `[T-10 lock] waited ${Date.now() - started} ms -> ${res.status} ${JSON.stringify(res.body.errors)}`,
      );
      expect(res.status).toBe(409);
      expect(res.body.errors).toEqual({
        description: 'Another change is in progress, try again',
        retryable: true,
      });
    } finally {
      await holder.rollbackTransaction().catch(() => undefined);
      await holder.release();
    }
    // The lock was released: the same request now succeeds.
    const retry = await send('ods', 'put', saveUrl(ky, unitA), saveBody);
    expect(retry.status).toBe(200);
  }, 115_000);
});
