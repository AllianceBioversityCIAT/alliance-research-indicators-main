// @akili-spec changes/pi-activity-digest/pi-digest-aggregation
import { readFileSync } from 'fs';
import { join } from 'path';
import { INestApplication } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { SecRolesEnum } from '../../shared/enum/sec_role.enum';
import { PiDigestPayloadDto } from './dto/pi-digest-payload.dto';
import {
  PiDigestEmailConfigException,
  PiDigestRenderException,
} from './email/pi-digest-email.errors';
import { PiDigestEmailRenderer } from './email/pi-digest-email.renderer';
import { PiDigestManualSendService } from './delivery/pi-digest-manual-send.service';
import { PiDigestController } from './pi-digest.controller';
import { PiDigestService } from './pi-digest.service';

describe('PiDigestController', () => {
  const payload = { pi: { carnet: 'C12345' } } as PiDigestPayloadDto;
  const email = {
    subject: 'STAR Portfolio Digest | 18-25 November 2026',
    html: '<p>preview</p>',
  };
  const aggregateForPi = jest.fn().mockResolvedValue(payload);
  const render = jest.fn().mockResolvedValue(email);
  let app: INestApplication;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [PiDigestController],
      providers: [
        { provide: PiDigestService, useValue: { aggregateForPi } },
        { provide: PiDigestEmailRenderer, useValue: { render } },
        { provide: PiDigestManualSendService, useValue: { send: jest.fn() } },
      ],
    }).compile();
    app = moduleRef.createNestApplication();
    app.use((req, _res, next) => {
      req.user = { sec_user_id: 1, roles: [SecRolesEnum.SYSTEM_ADMIN] };
      next();
    });
    app.setGlobalPrefix('api');
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(() => {
    aggregateForPi.mockClear();
    aggregateForPi.mockResolvedValue(payload);
    render.mockReset();
    render.mockResolvedValue(email);
  });

  it('delegates the preview and returns the PI digest payload envelope', async () => {
    const res = await request(app.getHttpServer()).get(
      '/api/preview?carnet=C12345&start=2026-11-18T10:00:00.000Z&end=2026-11-25T10:00:00.000Z',
    );

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      description: 'PI digest payload',
      status: 200,
      data: payload,
      errors: null,
    });
    expect(aggregateForPi).toHaveBeenCalledWith('C12345', {
      start: new Date('2026-11-18T10:00:00.000Z'),
      end: new Date('2026-11-25T10:00:00.000Z'),
    });
  });

  it('uses the weekly default when both bounds are omitted', async () => {
    const before = Date.now();
    const res = await request(app.getHttpServer()).get(
      '/api/preview?carnet=C12345',
    );
    const after = Date.now();

    expect(res.status).toBe(200);
    const [, bounds] = aggregateForPi.mock.calls[0];
    expect(bounds.end.getTime() - bounds.start.getTime()).toBe(
      7 * 24 * 60 * 60 * 1000,
    );
    expect(bounds.end.getTime()).toBeGreaterThanOrEqual(before);
    expect(bounds.end.getTime()).toBeLessThanOrEqual(after);
  });

  it('returns 400 when carnet is missing', async () => {
    const res = await request(app.getHttpServer()).get('/api/preview');

    expect(res.status).toBe(400);
    expect(aggregateForPi).not.toHaveBeenCalled();
  });

  it('returns 400 when only start is sent', async () => {
    const res = await request(app.getHttpServer()).get(
      '/api/preview?carnet=C12345&start=2026-11-18T10:00:00.000Z',
    );

    expect(res.status).toBe(400);
    expect(JSON.stringify(res.body)).toContain(
      'Period requires both start and end, or neither',
    );
    expect(aggregateForPi).not.toHaveBeenCalled();
  });

  it('returns 400 for a date that is not ISO 8601', async () => {
    const res = await request(app.getHttpServer()).get(
      '/api/preview?carnet=C12345&start=not-a-date&end=also-bad',
    );

    expect(res.status).toBe(400);
    expect(aggregateForPi).not.toHaveBeenCalled();
  });

  it('returns 400 when start is not before end', async () => {
    const res = await request(app.getHttpServer()).get(
      '/api/preview?carnet=C12345&start=2026-11-25T10:00:00.000Z&end=2026-11-25T10:00:00.000Z',
    );

    expect(res.status).toBe(400);
    expect(JSON.stringify(res.body)).toContain(
      'Period start must be before end',
    );
    expect(aggregateForPi).not.toHaveBeenCalled();
  });

  it('returns 400 for empty bounds instead of the default period', async () => {
    const res = await request(app.getHttpServer()).get(
      '/api/preview?carnet=C12345&start=&end=',
    );

    expect(res.status).toBe(400);
    expect(aggregateForPi).not.toHaveBeenCalled();
  });

  it('returns 400 for an offset-less date-time', async () => {
    const res = await request(app.getHttpServer()).get(
      '/api/preview?carnet=C12345&start=2026-11-18T10:00:00&end=2026-11-25T10:00:00',
    );

    expect(res.status).toBe(400);
    expect(JSON.stringify(res.body)).toContain('Z or numeric offset');
    expect(aggregateForPi).not.toHaveBeenCalled();
  });

  it('declares Swagger, role and validation decorators in the controller source', () => {
    const source = readFileSync(
      join(__dirname, 'pi-digest.controller.ts'),
      'utf8',
    );

    expect(source).toContain("@ApiTags('PI Digest')");
    expect(source).toContain('@ApiBearerAuth()');
    expect(source).toContain('@ApiOperation(');
    expect(source.match(/@ApiQuery\(/g)).toHaveLength(4);
    expect(source).toContain("name: 'format'");
    expect(source).toContain('@Roles(SecRolesEnum.SYSTEM_ADMIN)');
    expect(source).toContain('@UseGuards(RolesGuard)');
    expect(source).toContain('new ValidationPipe(');
  });

  it('returns { subject, html } when format is html', async () => {
    const res = await request(app.getHttpServer()).get(
      '/api/preview?carnet=C12345&format=html',
    );

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      description: 'PI digest email preview',
      status: 200,
      data: email,
      errors: null,
    });
    expect(render).toHaveBeenCalledWith(payload);
  });

  it('passes an unset host through as 503', async () => {
    render.mockRejectedValue(new PiDigestEmailConfigException());

    const res = await request(app.getHttpServer()).get(
      '/api/preview?carnet=C12345&format=html',
    );

    expect(res.status).toBe(503);
    expect(JSON.stringify(res.body)).toContain('ARI_CLIENT_HOST');
  });

  it('passes a render failure through as 500', async () => {
    render.mockRejectedValue(new PiDigestRenderException('strict-mode miss'));

    const res = await request(app.getHttpServer()).get(
      '/api/preview?carnet=C12345&format=html',
    );

    expect(res.status).toBe(500);
    expect(JSON.stringify(res.body)).toContain('strict-mode miss');
  });

  it('lists format in the generated OpenAPI document', () => {
    const document = SwaggerModule.createDocument(
      app,
      new DocumentBuilder()
        .setTitle('Research Indicators API')
        .setVersion('1.0')
        .addBearerAuth()
        .build(),
    );
    const parameters = Object.values(document.paths).flatMap(
      (path) => path.get?.parameters ?? [],
    );
    const format = parameters.find(
      (parameter) => 'name' in parameter && parameter.name === 'format',
    );

    expect(format).toMatchObject({
      name: 'format',
      in: 'query',
      required: false,
      schema: { type: 'string', enum: ['json', 'html'] },
    });
  });
});
