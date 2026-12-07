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
import { PI_ACTIVITY_DIGEST_TEMPLATE_HTML } from '../src/db/migrations/1796050481943-insertPiActivityDigestTemplate';
import { PiDigestManualSendService } from '../src/domain/entities/pi-digest/delivery/pi-digest-manual-send.service';
import { EnvAppConfigUtil } from '../src/domain/shared/utils/env-app-config.util';
import { MessageMicroservice } from '../src/domain/tools/broker/message.microservice';
import { PiDigestEventEnum } from '../src/domain/entities/pi-digest/enum/pi-digest-event.enum';
import { PiDigestRepository } from '../src/domain/entities/pi-digest/repositories/pi-digest.repository';
import { Template } from '../src/domain/shared/auxiliar/template/entities/template.entity';
import { TemplateEnum } from '../src/domain/shared/auxiliar/template/enum/template.enum';
import { SecRolesEnum } from '../src/domain/shared/enum/sec_role.enum';
import { JwtMiddleware } from '../src/domain/shared/middlewares/jwr.middleware';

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
process.env.ARI_CLIENT_HOST = 'https://star.example';

let roles: number[] = [SecRolesEnum.SYSTEM_ADMIN];
let digestTemplate: string | null = PI_ACTIVITY_DIGEST_TEMPLATE_HTML;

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
    jest.spyOn(repo, 'findStatusEvents').mockResolvedValue([
      {
        carnet: 'C12345',
        project_code: 'P-1',
        project_title: 'Title',
        result_id: 100,
        result_code: 'STAR-100',
        result_title: 'A result',
        indicator: 'Knowledge product (KP)',
        event: PiDigestEventEnum.APPROVED,
        at: '2026-11-20T15:04:00.000Z',
      },
    ]);
    jest.spyOn(repo, 'findTipCompletions').mockResolvedValue([]);
    jest.spyOn(repo, 'findPrmsAccepted').mockResolvedValue([]);
    jest.spyOn(repo, 'findResultCounters').mockResolvedValue([]);
    jest.spyOn(repo, 'findPending').mockResolvedValue({
      results_pending_approval: [],
      bilateral_not_synced: [],
    });

    const templateRepo = ds.getRepository(Template);
    const findTemplate = templateRepo.findOne.bind(templateRepo);
    jest.spyOn(templateRepo, 'findOne').mockImplementation((options) => {
      const where = options?.where as { name?: string } | undefined;
      if (where?.name === TemplateEnum.PI_ACTIVITY_DIGEST) {
        if (digestTemplate === null) return Promise.resolve(null);
        return Promise.resolve({
          template: digestTemplate,
        } as Template);
      }
      return findTemplate(options);
    });
  }, 180_000);

  afterAll(async () => {
    await app?.close();
  });

  beforeEach(() => {
    roles = [SecRolesEnum.SYSTEM_ADMIN];
    digestTemplate = PI_ACTIVITY_DIGEST_TEMPLATE_HTML;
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

  it('format=html returns the email preview for a SYSTEM_ADMIN', async () => {
    const res = await request(app.getHttpServer()).get(
      '/api/pi-digest/preview?carnet=C12345&format=html',
    );

    expect(res.status).toBe(200);
    expect(res.body.description).toBe('PI digest email preview');
    expect(res.body.data.subject.startsWith('STAR Portfolio Digest |')).toBe(
      true,
    );
    expect(res.body.data.html).toContain('https://star.example/result/');
    expect(res.headers['content-type']).toContain('application/json');
  });

  it('a non-admin receives 403 for format=html', async () => {
    roles = [SecRolesEnum.CONTRIBUTOR];

    const res = await request(app.getHttpServer()).get(
      '/api/pi-digest/preview?carnet=C12345&format=html',
    );

    expect(res.status).toBe(403);
  });

  it('format=xml is 400', async () => {
    const res = await request(app.getHttpServer()).get(
      '/api/pi-digest/preview?carnet=C12345&format=xml',
    );

    expect(res.status).toBe(400);
  });

  it('a missing template is 503 and errors names pi-activity-digest', async () => {
    digestTemplate = null;

    const res = await request(app.getHttpServer()).get(
      '/api/pi-digest/preview?carnet=C12345&format=html',
    );

    expect(res.status).toBe(503);
    expect(res.body.errors).toContain('pi-activity-digest');
    expect(res.body.description).toBe('PiDigestTemplateMissingException');
  });

  it('an unset ARI_CLIENT_HOST is 503 in the envelope and errors names ARI_CLIENT_HOST', async () => {
    const saved = process.env.ARI_CLIENT_HOST;
    delete process.env.ARI_CLIENT_HOST;
    try {
      const res = await request(app.getHttpServer()).get(
        '/api/pi-digest/preview?carnet=C12345&format=html',
      );

      expect(res.status).toBe(503);
      expect(res.body.status).toBe(503);
      expect(res.body.description).toBe('PiDigestEmailConfigException');
      expect(res.body.errors).toContain('ARI_CLIENT_HOST');
      expect(res.body.timestamp).toEqual(expect.any(String));
      expect(res.body.path).toBe(
        '/api/pi-digest/preview?carnet=C12345&format=html',
      );
    } finally {
      process.env.ARI_CLIENT_HOST = saved;
    }
  });

  it('a strict-mode render failure is 500 in the envelope and errors carries the message', async () => {
    digestTemplate = 'Hello {{unknownField}}';

    const res = await request(app.getHttpServer()).get(
      '/api/pi-digest/preview?carnet=C12345&format=html',
    );

    expect(res.status).toBe(500);
    expect(res.body.status).toBe(500);
    expect(res.body.description).toBe('PiDigestRenderException');
    expect(res.body.errors).toContain('unknownField');
    expect(res.body.timestamp).toEqual(expect.any(String));
    expect(res.body.path).toBe(
      '/api/pi-digest/preview?carnet=C12345&format=html',
    );
  });

  it('an unparsable template is 500 in the envelope', async () => {
    digestTemplate = '<p>{{#if countsOnly}}open</p>';

    const res = await request(app.getHttpServer()).get(
      '/api/pi-digest/preview?carnet=C12345&format=html',
    );

    expect(res.status).toBe(500);
    expect(res.body.description).toBe('PiDigestRenderException');
    expect(res.body.errors).toContain('Parse error');
  });
  describe('POST /api/pi-digest/send (R-PDS-012)', () => {
    // The 200 path spies the config reads and the broker: no email leaves the
    // process. Real delivery is checked at the T-06 HITL.
    it('an empty body is 400', async () => {
      const res = await request(app.getHttpServer())
        .post('/api/pi-digest/send')
        .send({});

      expect(res.status).toBe(400);
    });

    it('a blank carnet is 400', async () => {
      const res = await request(app.getHttpServer())
        .post('/api/pi-digest/send')
        .send({ carnet: '' });

      expect(res.status).toBe(400);
    });

    it('an extra field is 400', async () => {
      const res = await request(app.getHttpServer())
        .post('/api/pi-digest/send')
        .send({ carnet: 'C12345', extra: true });

      expect(res.status).toBe(400);
    });

    it('a whitespace-only carnet is 400', async () => {
      const send = jest.spyOn(PiDigestManualSendService.prototype, 'send');
      try {
        const res = await request(app.getHttpServer())
          .post('/api/pi-digest/send')
          .send({ carnet: '   ' });

        expect(res.status).toBe(400);
        expect(send).not.toHaveBeenCalled();
      } finally {
        send.mockRestore();
      }
    });

    it('a non-admin receives 403 and the service is never called', async () => {
      roles = [SecRolesEnum.CONTRIBUTOR];
      const send = jest.spyOn(PiDigestManualSendService.prototype, 'send');
      try {
        const res = await request(app.getHttpServer())
          .post('/api/pi-digest/send')
          .send({ carnet: 'C12345' });

        expect(res.status).toBe(403);
        expect(send).not.toHaveBeenCalled();
      } finally {
        send.mockRestore();
      }
    });

    it('SYSTEM_ADMIN receives 200 with the actual recipients, redirected to the test address', async () => {
      const raw = (value: string) => ({ value, found: true });
      const spies = [
        jest
          .spyOn(EnvAppConfigUtil.prototype, 'PI_DIGEST_FREQUENCY')
          .mockResolvedValue(raw('weekly')),
        jest
          .spyOn(EnvAppConfigUtil.prototype, 'PI_DIGEST_TEST_TO_EMAIL')
          .mockResolvedValue(raw('qa@example.org')),
      ];
      const sendConfirmed = jest
        .spyOn(MessageMicroservice.prototype, 'sendEmailConfirmed')
        .mockResolvedValue(undefined);
      try {
        const res = await request(app.getHttpServer())
          .post('/api/pi-digest/send')
          .send({ carnet: ' C12345 ' });

        expect(res.status).toBe(200);
        expect(res.body.description).toBe('PI digest sent');
        expect(res.body.status).toBe(200);
        expect(res.body.errors).toBeNull();
        expect(res.body.data.carnet).toBe('C12345');
        expect(res.body.data.environment).toBe('TEST');
        expect(res.body.data.frequency).toBe('weekly');
        expect(res.body.data.to).toEqual(['qa@example.org']);
        expect(res.body.data.cc).toEqual([]);

        expect(sendConfirmed).toHaveBeenCalledTimes(1);
        const body = sendConfirmed.mock.calls[0][0];
        expect(body.to).toEqual(['qa@example.org']);
        expect(body.cc).toEqual([]);
        expect(JSON.stringify(body)).not.toContain('ada@example.org');
        const message = body.message as {
          socketFile?: unknown;
          text?: unknown;
        };
        expect(Buffer.isBuffer(message.socketFile)).toBe(true);
        expect((message.socketFile as Buffer).length).toBeGreaterThan(0);
        expect((message.socketFile as Buffer).toString()).toContain('<html');
        expect(message.text).toBeUndefined();
      } finally {
        sendConfirmed.mockRestore();
        spies.forEach((spy) => spy.mockRestore());
      }
    });

    it('SYSTEM_ADMIN with no test address receives 200 and the real recipients', async () => {
      const raw = (value: string | null, found = true) => ({ value, found });
      const spies = [
        jest
          .spyOn(EnvAppConfigUtil.prototype, 'PI_DIGEST_FREQUENCY')
          .mockResolvedValue(raw('weekly')),
        jest
          .spyOn(EnvAppConfigUtil.prototype, 'PI_DIGEST_TEST_TO_EMAIL')
          .mockResolvedValue(raw(null, false)),
      ];
      const sendConfirmed = jest
        .spyOn(MessageMicroservice.prototype, 'sendEmailConfirmed')
        .mockResolvedValue(undefined);
      try {
        const res = await request(app.getHttpServer())
          .post('/api/pi-digest/send')
          .send({ carnet: 'C12345' });

        expect(res.status).toBe(200);
        expect(res.body.data.environment).toBe('TEST');
        expect(res.body.data.to).toEqual(['ada@example.org']);
        expect(sendConfirmed).toHaveBeenCalledTimes(1);
        expect(sendConfirmed.mock.calls[0][0].to).toEqual(['ada@example.org']);
      } finally {
        sendConfirmed.mockRestore();
        spies.forEach((spy) => spy.mockRestore());
      }
    });
  });
});
