// @akili-spec institutional-performance/institutional-indicators
import { INestApplication, Module, NotFoundException } from '@nestjs/common';
import { RouterModule } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { DataSource, QueryFailedError } from 'typeorm';
import { GlobalExceptions } from '../../shared/error-management/global.exception';
import { SecRolesEnum } from '../../shared/enum/sec_role.enum';
import { MACHINE_CREDENTIAL_FORBIDDEN_MESSAGE } from '../../shared/guards/human-credential.guard';
import { CurrentUserUtil } from '../../shared/utils/current-user.util';
import { LoggerUtil } from '../../shared/utils/logger.util';
import { ControlListMetadataService } from '../control-lists/control-list-metadata.service';
import { OrgStructureReadService } from '../organizational-structure/org-structure-read.service';
import { InstitutionalKpisController } from './institutional-kpis.controller';
import {
  KpiExceptionFilter,
  KPI_CHANGE_IN_PROGRESS,
  KPI_UNEXPECTED_FAILURE,
} from './kpi-exception.filter';
import { KpiReadService } from './kpi-read.service';
import { KpiReportCountRegistry } from './kpi-report-count.registry';
import { KpiReportLookup } from './kpi-report-lookup';
import { KpiRulesService } from './kpi-rules.service';
import { KpiReportingYearResolver } from './kpi-reporting-year.resolver';
import { KpiWriteService } from './kpi-write.service';

/**
 * T-11 (R-KPI-023 AC.1, NFR-KPI-003). Allowed and denied are the HTTP status
 * from the REAL `RolesGuard` and `HumanCredentialGuard` with a stubbed
 * `request.user` (a guard mocked to allow would prove nothing). The URLs go
 * through the real `RouterModule` prefix, so they are the production paths
 * `/api/institutional-kpis/...`.
 *
 * Config: `npm test` (jest `rootDir: src`).
 *
 * What this cannot reach (KZ-017): `JwtMiddleware` (the user is planted on the
 * request), the `ResponseInterceptor` envelope,
 * the real services and any database (mocked), and whether the production
 * `AppModule` mounts this module. The last is `test/institutional-kpis.app-boot.e2e-spec.ts`
 * (`npm run test:e2e`); the real services against a database are
 * `test/institutional-kpis-*.integration-spec.ts` (`npm run test:integration`).
 */

const BASE = '/api/institutional-kpis';

type Method = 'get' | 'post' | 'patch' | 'put' | 'delete';

interface RouteCase {
  id: string;
  method: Method;
  url: string;
  audience: 'admin' | 'consumer';
  write: boolean;
  body?: Record<string, unknown>;
  status: number;
  touch: () => jest.Mock;
}

describe('InstitutionalKpisController (T-11)', () => {
  const read = {
    getContext: jest.fn(),
    getYearList: jest.fn(),
    getDetail: jest.fn(),
    getNextCode: jest.fn(),
    getHistory: jest.fn(),
    getUnits: jest.fn(),
    readYear: jest.fn(),
  };
  const write = {
    create: jest.fn(),
    update: jest.fn(),
    delete: jest.fn(),
    carryForward: jest.fn(),
    setReportingDeadline: jest.fn(),
    publish: jest.fn(),
    unpublish: jest.fn(),
  };
  const actor: { roles: number[]; credential: string; noUser?: boolean } = {
    roles: [SecRolesEnum.ODS_ADMIN],
    credential: 'jwt',
  };

  const createBody = {
    portfolioId: 2,
    year: 2026,
    indicatorElementId: 5,
    statement: 'Cattle yield',
  };

  const routes: RouteCase[] = [
    {
      id: 'K0',
      method: 'get',
      url: `${BASE}/context?portfolioId=2`,
      audience: 'admin',
      write: false,
      status: 200,
      touch: () => read.getContext,
    },
    {
      id: 'K3',
      method: 'get',
      url: `${BASE}/next-code?portfolioId=2`,
      audience: 'admin',
      write: false,
      status: 200,
      touch: () => read.getNextCode,
    },
    {
      id: 'K10',
      method: 'get',
      url: `${BASE}/units?year=2026`,
      audience: 'admin',
      write: false,
      status: 200,
      touch: () => read.getUnits,
    },
    {
      id: 'K11',
      method: 'get',
      url: `${BASE}/read?portfolioId=2&year=2026`,
      audience: 'consumer',
      write: false,
      status: 200,
      touch: () => read.readYear,
    },
    {
      id: 'K8',
      method: 'get',
      url: `${BASE}/history?portfolioId=2&year=2026`,
      audience: 'admin',
      write: false,
      status: 200,
      touch: () => read.getHistory,
    },
    {
      id: 'K1',
      method: 'get',
      url: `${BASE}?portfolioId=2&year=2026`,
      audience: 'admin',
      write: false,
      status: 200,
      touch: () => read.getYearList,
    },
    {
      id: 'K4',
      method: 'post',
      url: BASE,
      audience: 'admin',
      write: true,
      body: createBody,
      status: 201,
      touch: () => write.create,
    },
    {
      id: 'K7',
      method: 'post',
      url: `${BASE}/carry-forward`,
      audience: 'admin',
      write: true,
      body: { portfolioId: 2, fromYear: 2026 },
      status: 200,
      touch: () => write.carryForward,
    },
    {
      id: 'K9',
      method: 'put',
      url: `${BASE}/deadline`,
      audience: 'admin',
      write: true,
      body: { portfolioId: 2, year: 2026, text: 'end of February 2027' },
      status: 200,
      touch: () => write.setReportingDeadline,
    },
    {
      id: 'K2',
      method: 'get',
      url: `${BASE}/14`,
      audience: 'admin',
      write: false,
      status: 200,
      touch: () => read.getDetail,
    },
    {
      id: 'K5',
      method: 'patch',
      url: `${BASE}/14`,
      audience: 'admin',
      write: true,
      body: { rowVersion: 1, statement: 'Cattle yield, revised' },
      status: 200,
      touch: () => write.update,
    },
    {
      id: 'K12',
      method: 'post',
      url: `${BASE}/14/publish`,
      audience: 'admin',
      write: true,
      body: { rowVersion: 1 },
      status: 200,
      touch: () => write.publish,
    },
    {
      id: 'K13',
      method: 'post',
      url: `${BASE}/14/unpublish`,
      audience: 'admin',
      write: true,
      body: { rowVersion: 1 },
      status: 200,
      touch: () => write.unpublish,
    },
    {
      id: 'K6',
      method: 'delete',
      url: `${BASE}/14?rowVersion=1`,
      audience: 'admin',
      write: true,
      status: 200,
      touch: () => write.delete,
    },
  ];

  const roleCases = routes.flatMap((route) =>
    (
      [
        ['ODS Admin', SecRolesEnum.ODS_ADMIN, true],
        ['System Admin', SecRolesEnum.SYSTEM_ADMIN, true],
        ['Center Admin', SecRolesEnum.CENTER_ADMIN, false],
        ['Technical Support', SecRolesEnum.TECHNICAL_SUPPORT, false],
        ['Contributor', SecRolesEnum.CONTRIBUTOR, false],
      ] as const
    ).map(([label, role, adminRole]) => ({
      id: route.id,
      route,
      label,
      role,
      allowed: route.audience === 'consumer' || adminRole,
    })),
  );

  let app: INestApplication;
  let errorSpy: jest.SpyInstance;

  const send = (route: Pick<RouteCase, 'method' | 'url' | 'body'>) => {
    const call = request(app.getHttpServer())[route.method](route.url);
    return route.body ? call.send(route.body) : call;
  };

  beforeAll(async () => {
    errorSpy = jest
      .spyOn(LoggerUtil.prototype, '_error')
      .mockImplementation(() => undefined);

    @Module({
      controllers: [InstitutionalKpisController],
      providers: [
        { provide: KpiReadService, useValue: read },
        { provide: KpiWriteService, useValue: write },
      ],
    })
    class KpiHostModule {}

    const moduleRef = await Test.createTestingModule({
      imports: [
        KpiHostModule,
        RouterModule.register([
          { path: 'institutional-kpis', module: KpiHostModule },
        ]),
      ],
    }).compile();
    app = moduleRef.createNestApplication();
    app.use((req, _res, next) => {
      req.user = actor.noUser
        ? undefined
        : { roles: actor.roles, sec_user_id: 7 };
      req.credential = actor.credential;
      next();
    });
    app.useGlobalFilters(new GlobalExceptions());
    app.setGlobalPrefix('api');
    await app.init();
  });

  afterAll(async () => {
    errorSpy.mockRestore();
    await app.close();
  });

  beforeEach(() => {
    jest.resetAllMocks();
    actor.roles = [SecRolesEnum.ODS_ADMIN];
    actor.credential = 'jwt';
    actor.noUser = false;
    read.getContext.mockResolvedValue({ years: [] });
    read.getYearList.mockResolvedValue({ rows: [] });
    read.getDetail.mockResolvedValue({ id: 14, rowVersion: 3 });
    read.getNextCode.mockResolvedValue({ code: 'KPI-001' });
    read.getHistory.mockResolvedValue([]);
    read.getUnits.mockResolvedValue([]);
    read.readYear.mockResolvedValue([]);
    write.create.mockResolvedValue({ kpiYearId: 14, rowVersion: 1 });
    write.update.mockResolvedValue({ kpiYearId: 14, changed: true });
    write.delete.mockResolvedValue({
      kpiYearId: 14,
      kpiId: 3,
      code: 'KPI-003',
      year: 2026,
    });
    write.carryForward.mockResolvedValue({
      portfolioId: 2,
      fromYear: 2026,
      toYear: 2027,
      copied: 4,
      withoutObjective: 1,
    });
    write.publish.mockResolvedValue({ kpiYearId: 14, changed: true });
    write.unpublish.mockResolvedValue({ kpiYearId: 14, changed: true });
    write.setReportingDeadline.mockResolvedValue({
      portfolioId: 2,
      year: 2026,
      reportingDeadline: 'end of February 2027',
      changed: true,
    });
  });

  describe('roles over HTTP, per handler (R-KPI-023 AC.1, NFR-KPI-003)', () => {
    it('covers all fourteen operations K0-K13', () => {
      expect(routes.map((route) => route.id).sort()).toEqual(
        [
          'K0',
          'K1',
          'K2',
          'K3',
          'K4',
          'K5',
          'K6',
          'K7',
          'K8',
          'K9',
          'K10',
          'K11',
          'K12',
          'K13',
        ].sort(),
      );
    });

    it.each(roleCases)(
      '$id as $label -> allowed: $allowed',
      async ({ route, role, allowed }) => {
        actor.roles = [role];
        const res = await send(route);
        if (allowed) {
          expect(res.status).toBe(route.status);
          expect(route.touch()).toHaveBeenCalled();
        } else {
          expect(res.status).toBe(403);
          expect(route.touch()).not.toHaveBeenCalled();
        }
      },
    );

    it('denies a request whose req.user is undefined (the RolesGuard `!user` branch) on an admin route', async () => {
      actor.noUser = true;
      const res = await send(routes[0]);
      expect(res.status).toBe(403);
      expect(read.getContext).not.toHaveBeenCalled();
    });

    it('a request with no user still reaches the K11 consumer handler (no @Roles: the guard has nothing to enforce)', async () => {
      actor.noUser = true;
      const res = await send(routes.find((route) => route.id === 'K11'));
      expect(res.status).toBe(200);
    });
  });

  describe('machine credentials (R-KPI-023: writes reject machine tokens)', () => {
    const writes = routes.filter((route) => route.write);

    it('there are seven writes: K4, K5, K6, K7, K9, K12, K13', () => {
      expect(writes.map((route) => route.id).sort()).toEqual([
        'K12',
        'K13',
        'K4',
        'K5',
        'K6',
        'K7',
        'K9',
      ]);
    });

    it.each(writes)(
      '$id with roles [ODS Admin] and a machine credential is 403',
      async (route) => {
        actor.credential = 'machine';
        const res = await send(route);
        expect(res.status).toBe(403);
        expect(res.body.errors).toBe(MACHINE_CREDENTIAL_FORBIDDEN_MESSAGE);
        expect(route.touch()).not.toHaveBeenCalled();
      },
    );

    it.each(writes)(
      '$id with roles [System Admin] and a machine credential is 403',
      async (route) => {
        actor.roles = [SecRolesEnum.SYSTEM_ADMIN];
        actor.credential = 'machine';
        const res = await send(route);
        expect(res.status).toBe(403);
        expect(route.touch()).not.toHaveBeenCalled();
      },
    );

    it('K11 (consumer read) stays open to a machine credential with an unrelated role', async () => {
      actor.roles = [SecRolesEnum.CONTRIBUTOR];
      actor.credential = 'machine';
      const res = await request(app.getHttpServer()).get(
        `${BASE}/read?portfolioId=2&year=2026`,
      );
      expect(res.status).toBe(200);
      expect(read.readYear).toHaveBeenCalledWith(2, 2026);
    });

    it('an admin READ is not a write: a machine credential whose user is an ODS Admin may read (HumanCredentialGuard is on writes only)', async () => {
      actor.credential = 'machine';
      const res = await request(app.getHttpServer()).get(
        `${BASE}/context?portfolioId=2`,
      );
      expect(res.status).toBe(200);
    });
  });

  describe('route order: a literal path never reaches :kpiYearId (JD-9)', () => {
    const literals = routes.filter((route) =>
      ['K0', 'K3', 'K10', 'K11', 'K8', 'K7', 'K9'].includes(route.id),
    );

    it('lists the seven literal routes of design section 4', () => {
      expect(literals.map((route) => route.id).sort()).toEqual(
        ['K0', 'K3', 'K7', 'K8', 'K9', 'K10', 'K11'].sort(),
      );
    });

    it.each(literals)(
      '$id $method $url reaches its own handler and not K2, K5 or K6',
      async (route) => {
        const res = await send(route);
        expect(res.status).toBe(route.status);
        expect(route.touch()).toHaveBeenCalledTimes(1);
        expect(read.getDetail).not.toHaveBeenCalled();
        expect(write.update).not.toHaveBeenCalled();
        expect(write.delete).not.toHaveBeenCalled();
      },
    );

    it('a numeric segment still reaches the :kpiYearId handler', async () => {
      const res = await request(app.getHttpServer()).get(`${BASE}/14`);
      expect(res.status).toBe(200);
      expect(read.getDetail).toHaveBeenCalledWith(14);
    });
  });

  describe('return shapes (design section 4)', () => {
    it('K4 returns the KPI year detail with 201', async () => {
      const res = await request(app.getHttpServer())
        .post(BASE)
        .send(createBody);
      expect(res.status).toBe(201);
      expect(write.create).toHaveBeenCalledWith(
        expect.objectContaining(createBody),
      );
      expect(read.getDetail).toHaveBeenCalledWith(14);
      expect(res.body.data).toEqual({ id: 14, rowVersion: 3 });
    });

    it.each([
      ['K12', 'publish', 'KPI published'],
      ['K13', 'unpublish', 'KPI moved back to draft'],
    ] as const)(
      '%s POST /:kpiYearId/%s passes the id and the row version and returns the detail',
      async (_id, action, description) => {
        const res = await request(app.getHttpServer())
          .post(`${BASE}/14/${action}`)
          .send({ rowVersion: 3 });
        expect(res.status).toBe(200);
        expect(write[action]).toHaveBeenCalledWith(14, 3);
        expect(read.getDetail).toHaveBeenCalledWith(14);
        expect(res.body.data).toEqual({ id: 14, rowVersion: 3 });
        expect(res.body.description).toBe(description);
      },
    );

    it.each(['publish', 'unpublish'] as const)(
      '%s rejects a body without a numeric row version with 400 before the service',
      async (action) => {
        for (const body of [{}, { rowVersion: '3' }, { rowVersion: 0 }]) {
          const res = await request(app.getHttpServer())
            .post(`${BASE}/14/${action}`)
            .send(body);
          expect(res.status).toBe(400);
        }
        expect(write[action]).not.toHaveBeenCalled();
      },
    );

    it('K1 passes the status filter to the read; without it the filter is undefined', async () => {
      await request(app.getHttpServer()).get(
        `${BASE}?portfolioId=2&year=2026&status=PUBLISHED`,
      );
      expect(read.getYearList).toHaveBeenLastCalledWith(2, 2026, 'PUBLISHED');
      await request(app.getHttpServer()).get(`${BASE}?portfolioId=2&year=2026`);
      expect(read.getYearList).toHaveBeenLastCalledWith(2, 2026, undefined);
    });

    it('K1 with an unknown status is 400, and K11 still refuses a status query (whitelist)', async () => {
      const bad = await request(app.getHttpServer()).get(
        `${BASE}?portfolioId=2&year=2026&status=OPEN`,
      );
      expect(bad.status).toBe(400);
      expect(read.getYearList).not.toHaveBeenCalled();
      const k11 = await request(app.getHttpServer()).get(
        `${BASE}/read?portfolioId=2&year=2026&status=PUBLISHED`,
      );
      expect(k11.status).toBe(400);
      expect(read.readYear).not.toHaveBeenCalled();
    });

    it('K5 returns the detail, also on a no-op update', async () => {
      write.update.mockResolvedValue({ kpiYearId: 14, changed: false });
      const res = await request(app.getHttpServer())
        .patch(`${BASE}/14`)
        .send({ rowVersion: 3 });
      expect(res.status).toBe(200);
      expect(write.update).toHaveBeenCalledWith(
        14,
        expect.objectContaining({ rowVersion: 3 }),
      );
      expect(read.getDetail).toHaveBeenCalledWith(14);
      expect(res.body.data).toEqual({ id: 14, rowVersion: 3 });
    });

    it('K6 returns { id } of the deleted KPI year', async () => {
      const res = await request(app.getHttpServer()).delete(
        `${BASE}/14?rowVersion=2`,
      );
      expect(res.status).toBe(200);
      expect(write.delete).toHaveBeenCalledWith(14, 2);
      expect(res.body.data).toEqual({ id: 14 });
    });

    it('K7 returns { copied, withoutObjective } only', async () => {
      const res = await request(app.getHttpServer())
        .post(`${BASE}/carry-forward`)
        .send({ portfolioId: 2, fromYear: 2026 });
      expect(write.carryForward).toHaveBeenCalledWith(2, 2026);
      expect(res.body.data).toEqual({ copied: 4, withoutObjective: 1 });
    });

    it('K9 returns { text }, and an empty string clears it to null (round trip)', async () => {
      write.setReportingDeadline.mockResolvedValue({
        portfolioId: 2,
        year: 2026,
        reportingDeadline: null,
        changed: true,
      });
      const res = await request(app.getHttpServer())
        .put(`${BASE}/deadline`)
        .send({ portfolioId: 2, year: 2026, text: '' });
      expect(res.status).toBe(200);
      expect(write.setReportingDeadline).toHaveBeenCalledWith(2, 2026, '');
      expect(res.body.data).toEqual({ text: null });
    });

    it('K8 passes the optional kpiId as a number', async () => {
      await request(app.getHttpServer()).get(
        `${BASE}/history?portfolioId=2&year=2026&kpiId=9`,
      );
      expect(read.getHistory).toHaveBeenCalledWith(2, 2026, 9);
    });
  });

  describe('validation at the HTTP edge: real pipes + GlobalExceptions (T-07 pointer 2, R-KPI-005)', () => {
    it('PATCH with a target of 5 decimals is 400 and never reaches the service', async () => {
      const res = await request(app.getHttpServer())
        .patch(`${BASE}/14`)
        .send({ rowVersion: 1, targetValue: 12.00001 });
      expect(res.status).toBe(400);
      expect(JSON.stringify(res.body.errors)).toContain('targetValue');
      expect(write.update).not.toHaveBeenCalled();
    });

    it('control: the same PATCH with 4 decimals passes the edge', async () => {
      const res = await request(app.getHttpServer())
        .patch(`${BASE}/14`)
        .send({ rowVersion: 1, targetValue: 12.0001 });
      expect(res.status).toBe(200);
      expect(write.update).toHaveBeenCalledWith(
        14,
        expect.objectContaining({ targetValue: 12.0001 }),
      );
    });

    it('PATCH with owners: null is 400', async () => {
      const res = await request(app.getHttpServer())
        .patch(`${BASE}/14`)
        .send({ rowVersion: 1, owners: null });
      expect(res.status).toBe(400);
      expect(JSON.stringify(res.body.errors)).toContain('owners');
      expect(write.update).not.toHaveBeenCalled();
    });

    it('PATCH with an id in the body is 400 (R-KPI-005)', async () => {
      const res = await request(app.getHttpServer())
        .patch(`${BASE}/14`)
        .send({ rowVersion: 1, id: 99 });
      expect(res.status).toBe(400);
      expect(JSON.stringify(res.body.errors)).toContain(
        'property id should not exist',
      );
      expect(write.update).not.toHaveBeenCalled();
    });

    it('PATCH with a unit target of 5 decimals inside units is 400', async () => {
      const res = await request(app.getHttpServer())
        .patch(`${BASE}/14`)
        .send({
          rowVersion: 1,
          units: [{ orgUnitId: 1, unitTarget: 1.00001 }],
        });
      expect(res.status).toBe(400);
      expect(write.update).not.toHaveBeenCalled();
    });

    it('POST with an id in the body is 400', async () => {
      const res = await request(app.getHttpServer())
        .post(BASE)
        .send({ ...createBody, id: 5 });
      expect(res.status).toBe(400);
      expect(JSON.stringify(res.body.errors)).toContain(
        'property id should not exist',
      );
      expect(write.create).not.toHaveBeenCalled();
    });

    it('POST with a code in the body is 400 (the server assigns it)', async () => {
      const res = await request(app.getHttpServer())
        .post(BASE)
        .send({ ...createBody, code: 'KPI-999' });
      expect(res.status).toBe(400);
      expect(write.create).not.toHaveBeenCalled();
    });

    it.each([
      ['absent', { portfolioId: 2, year: 2026 }],
      ['null', { portfolioId: 2, year: 2026, text: null }],
      ['a number', { portfolioId: 2, year: 2026, text: 5 }],
      ['201 characters', { portfolioId: 2, year: 2026, text: 'x'.repeat(201) }],
    ])('K9 with text %s is 400 and nothing is saved', async (_label, body) => {
      const res = await request(app.getHttpServer())
        .put(`${BASE}/deadline`)
        .send(body);
      expect(res.status).toBe(400);
      expect(write.setReportingDeadline).not.toHaveBeenCalled();
    });

    it('K9 trims the text before the service and counts the trimmed length', async () => {
      const res = await request(app.getHttpServer())
        .put(`${BASE}/deadline`)
        .send({ portfolioId: 2, year: 2026, text: `  ${'x'.repeat(200)}  ` });
      expect(res.status).toBe(200);
      expect(write.setReportingDeadline).toHaveBeenCalledWith(
        2,
        2026,
        'x'.repeat(200),
      );
    });

    it.each([
      ['GET /context without portfolioId', 'get', `${BASE}/context`, undefined],
      [
        'GET /context with a non-numeric portfolioId',
        'get',
        `${BASE}/context?portfolioId=abc`,
        undefined,
      ],
      [
        'GET /context with an unknown query field',
        'get',
        `${BASE}/context?portfolioId=2&foo=1`,
        undefined,
      ],
      ['GET /units without year', 'get', `${BASE}/units`, undefined],
      [
        'GET /history with year 1999',
        'get',
        `${BASE}/history?portfolioId=2&year=1999`,
        undefined,
      ],
      ['GET /:kpiYearId non numeric', 'get', `${BASE}/abc`, undefined],
      ['GET /:kpiYearId zero', 'get', `${BASE}/0`, undefined],
      ['DELETE without rowVersion', 'delete', `${BASE}/14`, undefined],
      [
        'POST /carry-forward without fromYear',
        'post',
        `${BASE}/carry-forward`,
        { portfolioId: 2 },
      ],
      [
        'POST /carry-forward with an unknown field',
        'post',
        `${BASE}/carry-forward`,
        { portfolioId: 2, fromYear: 2026, toYear: 2027 },
      ],
    ] as const)('%s is 400', async (_label, method, url, body) => {
      const res = await send({
        method,
        url,
        body: body as Record<string, unknown> | undefined,
      });
      expect(res.status).toBe(400);
      for (const mock of [...Object.values(read), ...Object.values(write)]) {
        expect(mock).not.toHaveBeenCalled();
      }
    });
  });

  describe('K7 body is strict: no query-style coercion (attempt 2)', () => {
    it.each([
      ['portfolioId "2" (a string)', { portfolioId: '2', fromYear: 2026 }],
      ['fromYear "2026" (a string)', { portfolioId: 2, fromYear: '2026' }],
      ['fromYear true', { portfolioId: 2, fromYear: true }],
      ['portfolioId true', { portfolioId: true, fromYear: 2026 }],
      ['fromYear 2026.5', { portfolioId: 2, fromYear: 2026.5 }],
    ])(
      'POST /carry-forward with %s is 400 and nothing is copied',
      async (_label, body) => {
        const res = await request(app.getHttpServer())
          .post(`${BASE}/carry-forward`)
          .send(body);
        expect(res.status).toBe(400);
        expect(write.carryForward).not.toHaveBeenCalled();
      },
    );
  });

  describe('error mapping (T-08 pointer 4, module scope)', () => {
    const lockConflict = (errno: number, code: string, message: string) =>
      new QueryFailedError(
        'UPDATE institutional_kpi_years ...',
        [],
        Object.assign(new Error(message), { errno, code }),
      );
    const conflicts = [
      [1213, 'ER_LOCK_DEADLOCK', 'Deadlock found when trying to get lock'],
      [1205, 'ER_LOCK_WAIT_TIMEOUT', 'Lock wait timeout exceeded'],
    ] as const;
    const writeCalls = [
      ['K5 update', 'patch', `${BASE}/14`, { rowVersion: 1, comments: 'x' }],
      ['K6 delete', 'delete', `${BASE}/14?rowVersion=1`, undefined],
      ['K12 publish', 'post', `${BASE}/14/publish`, { rowVersion: 1 }],
      ['K13 unpublish', 'post', `${BASE}/14/unpublish`, { rowVersion: 1 }],
      [
        'K7 carry forward',
        'post',
        `${BASE}/carry-forward`,
        { portfolioId: 2, fromYear: 2026 },
      ],
    ] as const;

    describe.each(conflicts)('MySQL %i (%s)', (errno, code, message) => {
      it.each(writeCalls)(
        'on %s is a retryable 409, not a 500',
        async (_label, method, url, body) => {
          const error = lockConflict(errno, code, message);
          write.update.mockRejectedValue(error);
          write.delete.mockRejectedValue(error);
          write.carryForward.mockRejectedValue(error);
          write.publish.mockRejectedValue(error);
          write.unpublish.mockRejectedValue(error);
          const res = await send({
            method,
            url,
            body: body as Record<string, unknown> | undefined,
          });
          expect(res.status).toBe(409);
          expect(res.body.status).toBe(409);
          expect(res.body.errors).toEqual({
            description: KPI_CHANGE_IN_PROGRESS,
            retryable: true,
          });
          expect(JSON.stringify(res.body)).not.toContain(message);
        },
      );
    });

    it('a raw error from the report-count seam (K2, via the read) is a fixed 500 that hides its own message', async () => {
      read.getDetail.mockRejectedValue(
        new Error('provider results-reports: connect ECONNREFUSED 10.0.0.9'),
      );
      const res = await request(app.getHttpServer()).get(`${BASE}/14`);
      expect(res.status).toBe(500);
      expect(res.body.errors).toEqual({ description: KPI_UNEXPECTED_FAILURE });
      expect(JSON.stringify(res.body)).not.toContain('ECONNREFUSED');
    });

    it('a raw error on a write after the commit (getDetail) is the same fixed 500', async () => {
      read.getDetail.mockRejectedValue(new Error('boom: sql syntax near x'));
      const res = await request(app.getHttpServer())
        .post(BASE)
        .send(createBody);
      expect(res.status).toBe(500);
      expect(JSON.stringify(res.body)).not.toContain('sql syntax');
    });

    it('a domain HttpException passes through unchanged (404 of the services)', async () => {
      read.getDetail.mockRejectedValue(
        new NotFoundException({
          message: { description: 'KPI year not found', field: 'kpiYearId' },
        }),
      );
      const res = await request(app.getHttpServer()).get(`${BASE}/14`);
      expect(res.status).toBe(404);
      expect(res.body.errors).toEqual({
        description: 'KPI year not found',
        field: 'kpiYearId',
      });
    });

    it('the filter is scoped to this controller: GlobalExceptions is unchanged', async () => {
      const filters = Reflect.getMetadata(
        '__exceptionFilters__',
        InstitutionalKpisController,
      ) as unknown[];
      expect(filters).toEqual([KpiExceptionFilter]);
    });
  });
});

/**
 * T-11 pointer 9. The write service reads the audit user from the
 * request-scoped `CurrentUserUtil`. This builds the REAL `KpiWriteService` and
 * the REAL `CurrentUserUtil` (the other providers are inert stubs) and asserts
 * that the service instance the controller got sees the HTTP user planted on
 * the request. What it cannot reach: `JwtMiddleware` populating `request.user`
 * (the real app-boot e2e), and the audit columns (the write integration specs).
 */
describe('InstitutionalKpisController audit user (T-11 pointer 9)', () => {
  let app: INestApplication;
  let seen: { user_id?: number; roles?: number[] } = {};
  let spy: jest.SpyInstance;

  beforeAll(async () => {
    @Module({
      controllers: [InstitutionalKpisController],
      providers: [
        KpiWriteService,
        CurrentUserUtil,
        { provide: DataSource, useValue: {} },
        { provide: KpiRulesService, useValue: {} },
        { provide: ControlListMetadataService, useValue: {} },
        { provide: OrgStructureReadService, useValue: {} },
        { provide: KpiReportCountRegistry, useValue: {} },
        { provide: KpiReportingYearResolver, useValue: {} },
        { provide: KpiReportLookup, useValue: {} },
        {
          provide: KpiReadService,
          useValue: { getDetail: jest.fn().mockResolvedValue({ id: 14 }) },
        },
      ],
    })
    class KpiAuditHostModule {}

    const moduleRef = await Test.createTestingModule({
      imports: [
        KpiAuditHostModule,
        RouterModule.register([
          { path: 'institutional-kpis', module: KpiAuditHostModule },
        ]),
      ],
    }).compile();
    app = moduleRef.createNestApplication();
    app.use((req, _res, next) => {
      req.user = { roles: [SecRolesEnum.ODS_ADMIN], sec_user_id: 7 };
      req.credential = 'jwt';
      next();
    });
    app.setGlobalPrefix('api');
    await app.init();

    spy = jest
      .spyOn(KpiWriteService.prototype, 'update')
      .mockImplementation(function (this: KpiWriteService) {
        const currentUser = (
          this as unknown as { currentUser: CurrentUserUtil }
        ).currentUser;
        seen = { user_id: currentUser.user_id, roles: currentUser.roles };
        return Promise.resolve({
          kpiYearId: 14,
          kpiId: 3,
          code: 'KPI-003',
          rowVersion: 2,
          changed: true,
        });
      });
  });

  afterAll(async () => {
    spy.mockRestore();
    await app.close();
  });

  it('the write service behind K5 sees the request user (audit field source)', async () => {
    const res = await request(app.getHttpServer())
      .patch(`${BASE}/14`)
      .send({ rowVersion: 1, comments: 'x' });
    expect(res.status).toBe(200);
    expect(seen.user_id).toBe(7);
    expect(seen.roles).toEqual([SecRolesEnum.ODS_ADMIN]);
  });
});
