import 'dotenv/config';
import { INestApplication, VersioningType } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { DataSource } from 'typeorm';

// @akili-spec institutional-performance/institutional-indicators - T-11 (KZ-017)
//
// The ONE case that proves the KPI controller is mounted by the REAL
// application: boots `AppModule` (entities.module.ts + main.routes.ts + the real
// JwtMiddleware chain) and hits the real, UNVERSIONED URL. The controller spec
// builds its own host module and cannot see a missing `entities.module.ts`
// import; this one can. Config: `npm run test:e2e` (test/jest-e2e.json).
//
// What this cannot reach: the role matrix and the validation rules (the
// controller spec owns those with real guards and pipes), and any KPI table.
// The suite writes nothing. The only data read is `portfolios` (the unknown-id
// 404 asks for portfolio 2147483647, so the 404 is the SERVICE rule), plus the
// startup reads the real AppModule does.
//
// ISOLATION (same as pooled-funding-monitor.app-boot.e2e-spec.ts): CORE
// `ARI_MYSQL_*` is retargeted to `ARI_TEST_MYSQL_*` BEFORE AppModule is
// evaluated, and the suite refuses to boot unless that target is a loopback
// host whose schema name contains "scratch". Unlike the pooled-funding precedent
// it does NOT require an empty `results` table: this suite writes nothing and
// reads only `portfolios`, so a populated scratch (the integration suites leave
// one) is safe.
// Every other outbound endpoint is pointed at the discard port 127.0.0.1:9.
// Auth is `ARI_LOCAL_AUTH_BYPASS=true` (honoured only while IS_PRODUCTION is
// false), set for this process only: the caller is the bypass SYSTEM_ADMIN, so
// a non-404 can only come from the mounted controller + guard.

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
process.env.ARI_LOCAL_AUTH_BYPASS = 'true';

describe('Institutional KPIs mounted by the real AppModule (KZ-017)', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const { AppModule } = await import('../src/app.module');
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleFixture.createNestApplication();
    app.setGlobalPrefix('api');
    app.enableVersioning({ type: VersioningType.URI });
    await app.init();

    const ds = moduleFixture.get(DataSource);
    const opts = ds.options as { host?: string; database?: string };
    if (opts.host !== host || opts.database !== name) {
      throw new Error('AppModule DataSource is not the scratch target');
    }
  }, 180_000);

  afterAll(async () => {
    await app?.close();
  });

  it('GET /api/institutional-kpis/context is mounted: not 404 (reaches the real pipe: 400 without portfolioId)', async () => {
    const res = await request(app.getHttpServer()).get(
      '/api/institutional-kpis/context',
    );
    expect(res.status).not.toBe(404);
    expect(res.status).toBe(400);
    expect(JSON.stringify(res.body.errors)).toContain('portfolioId');
    expect(res.body.path).toBe('/api/institutional-kpis/context');
  });

  it('context with a portfolio that does not exist: the 404 is the SERVICE rule, not a route miss', async () => {
    const res = await request(app.getHttpServer()).get(
      '/api/institutional-kpis/context?portfolioId=2147483647',
    );
    expect(res.status).toBe(404);
    expect(res.body.description).toBe('NotFoundException');
    expect(res.body.errors).toEqual(
      expect.objectContaining({
        description: expect.stringMatching(/portfolio/i),
      }),
    );
  });

  it('a /api/v1 path is not mounted (the controller declares no @Version)', async () => {
    const res = await request(app.getHttpServer()).get(
      '/api/v1/institutional-kpis/context?portfolioId=2',
    );
    expect(res.status).toBe(404);
  });

  it('the literal routes are mounted before :kpiYearId (units is 400 for a missing year, not a bad id)', async () => {
    const res = await request(app.getHttpServer()).get(
      '/api/institutional-kpis/units',
    );
    expect(res.status).toBe(400);
    expect(JSON.stringify(res.body.errors)).toContain('year');
    expect(JSON.stringify(res.body.errors)).not.toContain('kpiYearId');
  });

  it('the consumer read K11 and a write are both mounted', async () => {
    const read = await request(app.getHttpServer()).get(
      '/api/institutional-kpis/read',
    );
    expect(read.status).toBe(400);
    const write = await request(app.getHttpServer())
      .put('/api/institutional-kpis/deadline')
      .send({});
    expect(write.status).toBe(400);
  });

  it('kpi-reporting T-07: K12 publish and K13 unpublish are mounted (400 from the real pipe without a row version, 404 from the service for an unknown KPI year)', async () => {
    for (const action of ['publish', 'unpublish']) {
      const url = `/api/institutional-kpis/999999999/${action}`;
      const noBody = await request(app.getHttpServer()).post(url).send({});
      expect(noBody.status).toBe(400);
      expect(JSON.stringify(noBody.body.errors)).toContain('rowVersion');
      const unknown = await request(app.getHttpServer())
        .post(url)
        .send({ rowVersion: 1 });
      expect(unknown.status).toBe(404);
    }
  });

  // Attempt 2 (integrity lens): a malformed portfolioId must be the controller's
  // own 400 (design section 4), never a 500 from a shared per-request interceptor
  // that runs before the ValidationPipe.
  it('GET /context?portfolioId=abc is 400, not a 500 (the pipe, not an interceptor, judges the query)', async () => {
    const res = await request(app.getHttpServer()).get(
      '/api/institutional-kpis/context?portfolioId=abc',
    );
    expect(res.status).toBe(400);
    expect(JSON.stringify(res.body.errors)).toContain('portfolioId');
  });

  it('GET /read?portfolioId=abc&year=2026 is 400, not a 500', async () => {
    const res = await request(app.getHttpServer()).get(
      '/api/institutional-kpis/read?portfolioId=abc&year=2026',
    );
    expect(res.status).toBe(400);
    expect(JSON.stringify(res.body.errors)).toContain('portfolioId');
  });

  it('GET /context?portfolioId=2&reportYear=abc is 400 (an unknown query field), not a 500', async () => {
    const res = await request(app.getHttpServer()).get(
      '/api/institutional-kpis/context?portfolioId=2&reportYear=abc',
    );
    expect(res.status).toBe(400);
    expect(JSON.stringify(res.body.errors)).toContain('reportYear');
  });
});
