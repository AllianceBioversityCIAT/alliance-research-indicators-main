// @akili-spec changes/pi-activity-digest/pi-digest-aggregation
import { readFileSync } from 'fs';
import { join } from 'path';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { SecRolesEnum } from '../../shared/enum/sec_role.enum';
import { PiDigestPayloadDto } from './dto/pi-digest-payload.dto';
import { PiDigestController } from './pi-digest.controller';
import { PiDigestService } from './pi-digest.service';

describe('PiDigestController', () => {
  const payload = { pi: { carnet: 'C12345' } } as PiDigestPayloadDto;
  const aggregateForPi = jest.fn().mockResolvedValue(payload);
  let app: INestApplication;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [PiDigestController],
      providers: [{ provide: PiDigestService, useValue: { aggregateForPi } }],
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
    expect(source.match(/@ApiQuery\(/g)).toHaveLength(3);
    expect(source).toContain('@Roles(SecRolesEnum.SYSTEM_ADMIN)');
    expect(source).toContain('@UseGuards(RolesGuard)');
    expect(source).toContain('new ValidationPipe(');
  });
});
