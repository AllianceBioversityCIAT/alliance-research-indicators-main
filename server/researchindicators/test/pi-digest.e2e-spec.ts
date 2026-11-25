// @akili-spec changes/pi-activity-digest/pi-digest-aggregation
//
// Boots the real AppModule (entities.module.ts + main.routes.ts + RolesGuard).
// A missing PiDigestModule import 404s this route. The repository is spied
// after boot so the 200 does not depend on a seeded PI; the route and guard
// are the real ones.

import 'dotenv/config';
import { INestApplication, VersioningType } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { JwtMiddleware } from '../src/domain/shared/middlewares/jwr.middleware';
import { SecRolesEnum } from '../src/domain/shared/enum/sec_role.enum';
import { PiDigestRepository } from '../src/domain/entities/pi-digest/repositories/pi-digest.repository';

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

let roles: number[] = [SecRolesEnum.SYSTEM_ADMIN];

describe('PI digest preview mounted by the real AppModule (P-14)', () => {
  let app: INestApplication;

  beforeAll(async () => {
    jest
      .spyOn(JwtMiddleware.prototype, 'use')
      .mockImplementation(async (req: any, _res: any, next: any) => {
        req.user = {
          sec_user_id: 1,
          email: 'pi-digest-e2e@example.org',
          first_name: 'E2E',
          last_name: 'Digest',
          roles: [...roles],
        };
        next();
      });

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

    let repo: PiDigestRepository | undefined;
    try {
      repo = app.get(PiDigestRepository);
    } catch (error) {
      const missing =
        error instanceof Error && /does not exist/.test(error.message);
      if (!missing) throw error;
    }
    if (!repo) return;

    const portfolio = [
      {
        carnet: 'C12345',
        name: 'Ada Lovelace',
        email: 'ada@example.org',
        sec_user_id: 7,
        project_code: 'P-1',
        project_title: 'Title',
        project_created_at: '2020-01-01 00:00:00',
        active_delegate_count: 1,
      },
    ];
    jest.spyOn(repo, 'findPortfolio').mockImplementation(async (scope) => {
      if (scope.kind === 'pi' && scope.carnet === 'C12345') return portfolio;
      return [];
    });
    jest.spyOn(repo, 'findDelegateHistory').mockResolvedValue([]);
    jest.spyOn(repo, 'findStatusEvents').mockResolvedValue([]);
    jest.spyOn(repo, 'findTipCompletions').mockResolvedValue([]);
    jest.spyOn(repo, 'findPrmsAccepted').mockResolvedValue([]);
    jest.spyOn(repo, 'findResultCounters').mockResolvedValue([]);
    jest.spyOn(repo, 'findPending').mockResolvedValue({
      results_pending_approval: [],
      bilateral_not_synced: [],
    });
  }, 180_000);

  afterAll(async () => {
    await app?.close();
  });

  beforeEach(() => {
    roles = [SecRolesEnum.SYSTEM_ADMIN];
  });

  it('SYSTEM_ADMIN receives 200 and the PI digest payload envelope', async () => {
    const res = await request(app.getHttpServer()).get(
      '/api/pi-digest/preview?carnet=C12345',
    );

    expect(res.status).toBe(200);
    expect(res.body.description).toBe('PI digest payload');
    expect(res.body.status).toBe(200);
    expect(res.body.data.pi.carnet).toBe('C12345');
    expect(res.body.timestamp).toEqual(expect.any(String));
    expect(res.body.path).toBe('/api/pi-digest/preview?carnet=C12345');
    expect(res.body.errors).toBeNull();
  });

  it('a non-admin receives 403', async () => {
    roles = [SecRolesEnum.CONTRIBUTOR];

    const res = await request(app.getHttpServer()).get(
      '/api/pi-digest/preview?carnet=C12345',
    );

    expect(res.status).toBe(403);
  });

  it('a carnet that is not a PI is 404 from the handler', async () => {
    const res = await request(app.getHttpServer()).get(
      '/api/pi-digest/preview?carnet=NOPE',
    );

    expect(res.status).toBe(404);
    expect(res.body.errors).toBe('Carnet is not a PI');
  });

  it('does not mount a versioned alias', async () => {
    const res = await request(app.getHttpServer()).get(
      '/api/v1/pi-digest/preview?carnet=C12345',
    );

    expect(res.status).toBe(404);
  });
});
