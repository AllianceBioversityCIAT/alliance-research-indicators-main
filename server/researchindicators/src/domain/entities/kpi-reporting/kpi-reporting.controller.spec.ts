// @akili-spec institutional-performance/kpi-reporting
import {
  ConflictException,
  INestApplication,
  Module,
  NotFoundException,
} from '@nestjs/common';
import { RouterModule } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { QueryFailedError } from 'typeorm';
import { GlobalExceptions } from '../../shared/error-management/global.exception';
import { SecRolesEnum } from '../../shared/enum/sec_role.enum';
import { MACHINE_CREDENTIAL_FORBIDDEN_MESSAGE } from '../../shared/guards/human-credential.guard';
import { LoggerUtil } from '../../shared/utils/logger.util';
import {
  KPI_CHANGE_IN_PROGRESS,
  KPI_UNEXPECTED_FAILURE,
} from '../institutional-kpis/kpi-exception.filter';
import { KpiReportingController } from './kpi-reporting.controller';
import { ReportReadService } from './report-read.service';
import { ReportWriteService } from './report-write.service';

/**
 * T-10 (R-RPT-004, NFR-RPT-002, design 4). Allowed and denied are the HTTP
 * status from the REAL `HumanCredentialGuard`, `RolesGuard`, `ValidationPipe`
 * and `KpiExceptionFilter`, with a planted `request.user` and `credential`. The
 * URLs go through the real `RouterModule` prefix, so they are the production
 * paths `/api/kpi-reporting/...`.
 *
 * Config: `npm test` (jest `rootDir: src`).
 *
 * What this cannot reach (KZ-017): `JwtMiddleware` (the user and credential
 * are planted), the `ResponseInterceptor` envelope, the real services and the
 * database (mocked), so WHO may write WHICH unit is not decided here: that is
 * `test/kpi-reporting-http.e2e-spec.ts`, which runs the real access service.
 * Whether the production `AppModule` mounts this controller is the same e2e.
 */

const BASE = '/api/kpi-reporting';
const saveBody = { rowVersion: null, value: 12, description: 'Text' };

describe('KpiReportingController (T-10)', () => {
  const read = {
    context: jest.fn(),
    home: jest.fn(),
    page: jest.fn(),
    dashboardRead: jest.fn(),
  };
  const write = {
    save: jest.fn(),
    submit: jest.fn(),
    reopen: jest.fn(),
  };
  const actor: { roles: number[]; credential: string } = {
    roles: [SecRolesEnum.CONTRIBUTOR],
    credential: 'jwt',
  };

  let app: INestApplication;
  let errorSpy: jest.SpyInstance;

  beforeAll(async () => {
    errorSpy = jest
      .spyOn(LoggerUtil.prototype, '_error')
      .mockImplementation(() => undefined);

    @Module({
      controllers: [KpiReportingController],
      providers: [
        { provide: ReportReadService, useValue: read },
        { provide: ReportWriteService, useValue: write },
      ],
    })
    class ReportingHostModule {}

    const moduleRef = await Test.createTestingModule({
      imports: [
        ReportingHostModule,
        RouterModule.register([
          { path: 'kpi-reporting', module: ReportingHostModule },
        ]),
      ],
    }).compile();
    app = moduleRef.createNestApplication();
    app.use((req, _res, next) => {
      req.user = { roles: actor.roles, sec_user_id: 7 };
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
    actor.roles = [SecRolesEnum.CONTRIBUTOR];
    actor.credential = 'jwt';
    read.context.mockResolvedValue({ reportingYear: 2026 });
    read.home.mockResolvedValue({ rows: [] });
    read.page.mockResolvedValue({ kpiYearId: 14 });
    read.dashboardRead.mockResolvedValue([]);
    write.save.mockResolvedValue({ id: 1, rowVersion: 1 });
    write.submit.mockResolvedValue({ id: 1, rowVersion: 2 });
    write.reopen.mockResolvedValue({ id: 1, rowVersion: 3 });
  });

  const user = () => ({ roles: actor.roles, sec_user_id: 7 });

  describe('route order: a literal path never reaches :kpiYearId (child 4 JD-9)', () => {
    it('GET /context reaches R0 and not the KPI page', async () => {
      const res = await request(app.getHttpServer()).get(`${BASE}/context`);
      expect(res.status).toBe(200);
      expect(read.context).toHaveBeenCalledTimes(1);
      expect(read.page).not.toHaveBeenCalled();
    });

    it('GET /read?year reaches R6 and not the KPI page (a page handler would be 400 for kpiYearId "read")', async () => {
      const res = await request(app.getHttpServer()).get(
        `${BASE}/read?year=2026`,
      );
      expect(res.status).toBe(200);
      expect(read.dashboardRead).toHaveBeenCalledWith(2026);
      expect(read.page).not.toHaveBeenCalled();
    });

    it('a numeric segment still reaches the :kpiYearId handler', async () => {
      const res = await request(app.getHttpServer()).get(`${BASE}/14`);
      expect(res.status).toBe(200);
      expect(read.page).toHaveBeenCalledWith(user(), 14, undefined);
    });

    it('GET / (R1) is its own handler', async () => {
      const res = await request(app.getHttpServer()).get(`${BASE}?year=2026`);
      expect(res.status).toBe(200);
      expect(read.home).toHaveBeenCalledWith(user(), 2026, undefined);
      expect(read.page).not.toHaveBeenCalled();
    });
  });

  describe('reads are open to any authenticated caller, machine credentials included (D-9)', () => {
    const reads = [
      ['R0', `${BASE}/context`, () => read.context],
      ['R1', `${BASE}?year=2026`, () => read.home],
      ['R2', `${BASE}/14`, () => read.page],
      ['R6', `${BASE}/read?year=2026`, () => read.dashboardRead],
    ] as const;

    it.each(reads)(
      '%s answers 200 to a Contributor with no unit',
      async (_id, url, touch) => {
        const res = await request(app.getHttpServer()).get(url);
        expect(res.status).toBe(200);
        expect(res.body.status).toBe(200);
        expect(touch()).toHaveBeenCalledTimes(1);
      },
    );

    it.each(reads)(
      '%s answers 200 to a machine credential whose user is an ODS Admin (HumanCredentialGuard is on writes only)',
      async (_id, url, touch) => {
        actor.roles = [SecRolesEnum.ODS_ADMIN];
        actor.credential = 'machine';
        const res = await request(app.getHttpServer()).get(url);
        expect(res.status).toBe(200);
        expect(touch()).toHaveBeenCalledTimes(1);
      },
    );

    it('R1 and R2 pass the optional unitId as a number', async () => {
      await request(app.getHttpServer()).get(`${BASE}?year=2026&unitId=12`);
      expect(read.home).toHaveBeenLastCalledWith(user(), 2026, 12);
      await request(app.getHttpServer()).get(`${BASE}/14?unitId=12`);
      expect(read.page).toHaveBeenLastCalledWith(user(), 14, 12);
    });
  });

  describe('machine credentials never write (NFR-RPT-002)', () => {
    const writes = [
      ['R3', 'put', `${BASE}/14/units/12`, saveBody, () => write.save],
      [
        'R4',
        'post',
        `${BASE}/14/units/12/submit`,
        saveBody,
        () => write.submit,
      ],
      [
        'R5',
        'post',
        `${BASE}/14/units/12/reopen`,
        { rowVersion: 2 },
        () => write.reopen,
      ],
    ] as const;

    it.each(writes)(
      '%s with a machine credential whose user is an ODS Admin is 403 and the service is never called',
      async (_id, method, url, body, touch) => {
        actor.roles = [SecRolesEnum.ODS_ADMIN];
        actor.credential = 'machine';
        const res = await request(app.getHttpServer())[method](url).send(body);
        expect(res.status).toBe(403);
        expect(res.body.errors).toBe(MACHINE_CREDENTIAL_FORBIDDEN_MESSAGE);
        expect(touch()).not.toHaveBeenCalled();
      },
    );

    it.each(writes)(
      '%s with a machine credential whose user is a System Admin is 403',
      async (_id, method, url, body, touch) => {
        actor.roles = [SecRolesEnum.SYSTEM_ADMIN];
        actor.credential = 'machine';
        const res = await request(app.getHttpServer())[method](url).send(body);
        expect(res.status).toBe(403);
        expect(touch()).not.toHaveBeenCalled();
      },
    );

    it.each(writes)(
      '%s with a signed-in user reaches the service (access is decided there, not by @Roles)',
      async (_id, method, url, body, touch) => {
        const res = await request(app.getHttpServer())[method](url).send(body);
        expect(res.status).toBe(200);
        expect(touch()).toHaveBeenCalledTimes(1);
      },
    );
  });

  describe('wiring and edge validation', () => {
    it('R3 passes the caller, both path ids as numbers and the body to the write service', async () => {
      const res = await request(app.getHttpServer())
        .put(`${BASE}/14/units/12`)
        .send(saveBody);
      expect(res.status).toBe(200);
      expect(write.save).toHaveBeenCalledWith(
        user(),
        14,
        12,
        expect.objectContaining(saveBody),
      );
      expect(res.body.data).toEqual({ id: 1, rowVersion: 1 });
      expect(res.body.description).toBe('KPI report saved');
    });

    it('R4 submits and R5 reopens with the caller and ids', async () => {
      const submit = await request(app.getHttpServer())
        .post(`${BASE}/14/units/12/submit`)
        .send(saveBody);
      expect(submit.status).toBe(200);
      expect(write.submit).toHaveBeenCalledWith(
        user(),
        14,
        12,
        expect.objectContaining(saveBody),
      );
      const reopen = await request(app.getHttpServer())
        .post(`${BASE}/14/units/12/reopen`)
        .send({ rowVersion: 2 });
      expect(reopen.status).toBe(200);
      expect(write.reopen).toHaveBeenCalledWith(
        user(),
        14,
        12,
        expect.objectContaining({ rowVersion: 2 }),
      );
    });

    it.each([
      ['a non-numeric kpiYearId', `${BASE}/abc/units/12`],
      ['a zero kpiYearId', `${BASE}/0/units/12`],
      ['a non-integer orgUnitId', `${BASE}/14/units/1.5`],
      ['a negative orgUnitId', `${BASE}/14/units/-3`],
      ['a non-numeric orgUnitId', `${BASE}/14/units/x`],
    ])('R3 with %s is 400 before the service', async (_label, url) => {
      const res = await request(app.getHttpServer()).put(url).send(saveBody);
      expect(res.status).toBe(400);
      expect(write.save).not.toHaveBeenCalled();
    });

    it.each([
      ['no body', {}],
      ['rowVersion "1" (a string)', { rowVersion: '1' }],
      ['value "12" (a string)', { rowVersion: null, value: '12' }],
      ['an unknown field', { rowVersion: null, kpiYearId: 99 }],
    ])('R3 with %s is 400 before the service', async (_label, body) => {
      const res = await request(app.getHttpServer())
        .put(`${BASE}/14/units/12`)
        .send(body);
      expect(res.status).toBe(400);
      expect(write.save).not.toHaveBeenCalled();
    });

    it('R5 without a numeric rowVersion is 400 (null is not allowed: a missing report cannot be reopened)', async () => {
      for (const body of [{}, { rowVersion: null }, { rowVersion: '2' }]) {
        const res = await request(app.getHttpServer())
          .post(`${BASE}/14/units/12/reopen`)
          .send(body);
        expect(res.status).toBe(400);
      }
      expect(write.reopen).not.toHaveBeenCalled();
    });

    it.each([
      ['R1 without year', `${BASE}`],
      ['R1 with year abc', `${BASE}?year=abc`],
      ['R1 with year 1999', `${BASE}?year=1999`],
      ['R1 with unitId 0', `${BASE}?year=2026&unitId=0`],
      ['R1 with an unknown field', `${BASE}?year=2026&status=OPEN`],
      ['R2 with kpiYearId abc', `${BASE}/abc`],
      ['R2 with kpiYearId 0', `${BASE}/0`],
      ['R2 with unitId abc', `${BASE}/14?unitId=abc`],
      ['R6 without year', `${BASE}/read`],
      ['R6 with year abc', `${BASE}/read?year=abc`],
      ['R6 with an unknown field', `${BASE}/read?year=2026&portfolioId=2`],
    ])('%s is 400 and no service runs', async (_label, url) => {
      const res = await request(app.getHttpServer()).get(url);
      expect(res.status).toBe(400);
      expect(read.home).not.toHaveBeenCalled();
      expect(read.page).not.toHaveBeenCalled();
      expect(read.dashboardRead).not.toHaveBeenCalled();
    });

    it('a /api/v1 path is not mounted (no @Version)', async () => {
      const res = await request(app.getHttpServer()).get(
        '/api/v1/kpi-reporting/context',
      );
      expect(res.status).toBe(404);
    });
  });

  describe('error mapping (B-15, JD-W3): the child 4 KpiExceptionFilter', () => {
    const lockConflict = (errno: number, code: string, message: string) =>
      new QueryFailedError(
        'UPDATE institutional_kpi_reports ...',
        [],
        Object.assign(new Error(message), { errno, code }),
      );
    const conflicts = [
      [1213, 'ER_LOCK_DEADLOCK', 'Deadlock found when trying to get lock'],
      [1205, 'ER_LOCK_WAIT_TIMEOUT', 'Lock wait timeout exceeded'],
    ] as const;
    const writeCalls = [
      ['R3 save', 'put', `${BASE}/14/units/12`, saveBody],
      ['R4 submit', 'post', `${BASE}/14/units/12/submit`, saveBody],
      ['R5 reopen', 'post', `${BASE}/14/units/12/reopen`, { rowVersion: 2 }],
    ] as const;

    describe.each(conflicts)('MySQL %i (%s)', (errno, code, message) => {
      it.each(writeCalls)(
        'on %s is a retryable 409, not a 500, and the SQL message does not leak',
        async (_label, method, url, body) => {
          const error = lockConflict(errno, code, message);
          write.save.mockRejectedValue(error);
          write.submit.mockRejectedValue(error);
          write.reopen.mockRejectedValue(error);
          const res = await request(app.getHttpServer())
            [method](url)
            .send(body);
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

    it('a raw error from a read is a fixed 500 that hides its own message', async () => {
      read.page.mockRejectedValue(
        new Error('provider results-reports: connect ECONNREFUSED 10.0.0.9'),
      );
      const res = await request(app.getHttpServer()).get(`${BASE}/14`);
      expect(res.status).toBe(500);
      expect(res.body.errors).toEqual({ description: KPI_UNEXPECTED_FAILURE });
      expect(JSON.stringify(res.body)).not.toContain('ECONNREFUSED');
    });

    it('a domain HttpException passes through unchanged (the rules keep their 404 and 409)', async () => {
      read.page.mockRejectedValue(
        new NotFoundException({
          message: { description: 'KPI year not found' },
        }),
      );
      const notFound = await request(app.getHttpServer()).get(`${BASE}/14`);
      expect(notFound.status).toBe(404);
      expect(notFound.body.errors).toEqual({
        description: 'KPI year not found',
      });
      write.save.mockRejectedValue(
        new ConflictException({
          message: { description: 'Reporting is closed.' },
        }),
      );
      const closed = await request(app.getHttpServer())
        .put(`${BASE}/14/units/12`)
        .send(saveBody);
      expect(closed.status).toBe(409);
      expect(closed.body.errors).toEqual({
        description: 'Reporting is closed.',
      });
    });
  });
});
