// @akili-spec institutional-performance/institutional-indicators
import { INestApplication, Module } from '@nestjs/common';
import { RouterModule } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import {
  KpiChangeEntryDto,
  KpiContextDto,
  KpiPersonDto,
  KpiUnitOptionDto,
  KpiYearDetailDto,
  KpiYearListDto,
} from './dto/kpi-swagger.dto';
import { InstitutionalKpisController } from './institutional-kpis.controller';
import { KpiReadService } from './kpi-read.service';
import {
  KpiChangeEntry,
  KpiContext,
  KpiPersonView,
  KpiUnitOption,
  KpiYearDetail,
  KpiYearList,
} from './kpi-read.types';
import { KpiWriteService } from './kpi-write.service';

/**
 * T-11 (NFR-KPI-005). The OpenAPI document is built with
 * `SwaggerModule.createDocument` over a testing app; no HTTP server is
 * listened on and no database is read.
 *
 * Config: `npm test`. What this cannot reach (KZ-017): the rendered `/swagger`
 * HTML, and whether a booted production app serves that document (the app-boot
 * e2e proves the route is mounted, not that Swagger lists it).
 */

/** Compile-time: the Swagger class and the service type are mutually assignable. */
type Mutual<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;
const sameShape: {
  detail: Mutual<KpiYearDetail, KpiYearDetailDto>;
  list: Mutual<KpiYearList, KpiYearListDto>;
  context: Mutual<KpiContext, KpiContextDto>;
  change: Mutual<KpiChangeEntry, KpiChangeEntryDto>;
  unit: Mutual<KpiUnitOption, KpiUnitOptionDto>;
  person: Mutual<KpiPersonView, KpiPersonDto>;
} = {
  // An ASSIGNMENT, not `true as Mutual<...>`: a type assertion widens `true` to
  // `boolean` and lets `false` through (the first version of this check could not
  // fail; observed in T-11 attempt 2). Assigning `true` to `false` is TS2322.
  detail: true,
  list: true,
  context: true,
  change: true,
  unit: true,
  person: true,
};

describe('Institutional KPIs OpenAPI document (T-11, NFR-KPI-005)', () => {
  let app: INestApplication;
  let document: ReturnType<typeof SwaggerModule.createDocument>;

  beforeAll(async () => {
    @Module({
      controllers: [InstitutionalKpisController],
      providers: [
        { provide: KpiReadService, useValue: {} },
        { provide: KpiWriteService, useValue: {} },
      ],
    })
    class KpiSwaggerHostModule {}

    const moduleRef = await Test.createTestingModule({
      imports: [
        KpiSwaggerHostModule,
        RouterModule.register([
          { path: 'institutional-kpis', module: KpiSwaggerHostModule },
        ]),
      ],
    }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api');
    await app.init();
    document = SwaggerModule.createDocument(
      app,
      new DocumentBuilder()
        .setTitle('Research Indicators API')
        .setVersion('1.0')
        .addBearerAuth()
        .build(),
    );
  });

  afterAll(async () => {
    await app.close();
  });

  // The runtime expect below is vacuous by itself. The check is the `sameShape`
  // annotation above: ts-jest fails this FILE to compile (and `tsc --noEmit -p
  // tsconfig.json` fails) when a class and its service type stop being mutually
  // assignable.
  it('compiles only while every response class and its service type are mutually assignable', () => {
    expect(Object.values(sameShape).every((value) => value === true)).toBe(
      true,
    );
  });

  const operations = () => {
    const found: Array<{
      key: string;
      operation: {
        tags?: string[];
        summary?: string;
        security?: unknown[];
        parameters?: Array<{ name: string; in: string; required?: boolean }>;
        requestBody?: unknown;
        responses: Record<string, unknown>;
      };
    }> = [];
    for (const [path, item] of Object.entries(document.paths)) {
      for (const method of ['get', 'post', 'put', 'patch', 'delete'] as const) {
        const operation = item?.[method];
        if (operation) {
          found.push({
            key: `${method.toUpperCase()} ${path}`,
            operation: operation as never,
          });
        }
      }
    }
    return found;
  };

  it('documents exactly K0-K13, unversioned, all tagged Institutional KPIs and bearer-protected', () => {
    const expected = [
      'GET /api/institutional-kpis/context', // K0
      'GET /api/institutional-kpis', // K1
      'GET /api/institutional-kpis/{kpiYearId}', // K2
      'GET /api/institutional-kpis/next-code', // K3
      'POST /api/institutional-kpis', // K4
      'PATCH /api/institutional-kpis/{kpiYearId}', // K5
      'DELETE /api/institutional-kpis/{kpiYearId}', // K6
      'POST /api/institutional-kpis/carry-forward', // K7
      'GET /api/institutional-kpis/history', // K8
      'PUT /api/institutional-kpis/deadline', // K9
      'GET /api/institutional-kpis/units', // K10
      'GET /api/institutional-kpis/read', // K11
      'POST /api/institutional-kpis/{kpiYearId}/publish', // K12
      'POST /api/institutional-kpis/{kpiYearId}/unpublish', // K13
    ];
    const found = operations();
    expect(found).toHaveLength(14);
    expect(new Set(found.map((op) => op.key))).toEqual(new Set(expected));
    expect(found.some((op) => op.key.includes('/v1/'))).toBe(false);
    for (const { key, operation } of found) {
      expect({ key, tags: operation.tags }).toEqual({
        key,
        tags: ['Institutional KPIs'],
      });
      expect({ key, summary: Boolean(operation.summary) }).toEqual({
        key,
        summary: true,
      });
      expect({ key, secured: (operation.security ?? []).length > 0 }).toEqual({
        key,
        secured: true,
      });
    }
  });

  it('declares its per-param query, path and body on every handler that takes input', () => {
    const byKey = new Map(operations().map((op) => [op.key, op.operation]));
    const queryNames = (key: string) =>
      (byKey.get(key)?.parameters ?? [])
        .filter((p) => p.in === 'query')
        .map((p) => p.name)
        .sort();
    expect(queryNames('GET /api/institutional-kpis/context')).toEqual([
      'portfolioId',
    ]);
    expect(queryNames('GET /api/institutional-kpis')).toEqual([
      'portfolioId',
      'status',
      'year',
    ]);
    expect(queryNames('GET /api/institutional-kpis/next-code')).toEqual([
      'portfolioId',
    ]);
    expect(queryNames('GET /api/institutional-kpis/history')).toEqual([
      'kpiId',
      'portfolioId',
      'year',
    ]);
    expect(queryNames('GET /api/institutional-kpis/units')).toEqual(['year']);
    expect(queryNames('GET /api/institutional-kpis/read')).toEqual([
      'portfolioId',
      'year',
    ]);
    expect(queryNames('DELETE /api/institutional-kpis/{kpiYearId}')).toEqual([
      'rowVersion',
    ]);
    for (const key of [
      'GET /api/institutional-kpis/{kpiYearId}',
      'PATCH /api/institutional-kpis/{kpiYearId}',
      'DELETE /api/institutional-kpis/{kpiYearId}',
      'POST /api/institutional-kpis/{kpiYearId}/publish',
      'POST /api/institutional-kpis/{kpiYearId}/unpublish',
    ]) {
      expect(
        (byKey.get(key)?.parameters ?? []).some(
          (p) => p.in === 'path' && p.name === 'kpiYearId',
        ),
      ).toBe(true);
    }
    for (const key of [
      'POST /api/institutional-kpis',
      'PATCH /api/institutional-kpis/{kpiYearId}',
      'POST /api/institutional-kpis/carry-forward',
      'PUT /api/institutional-kpis/deadline',
      'POST /api/institutional-kpis/{kpiYearId}/publish',
      'POST /api/institutional-kpis/{kpiYearId}/unpublish',
    ]) {
      expect(byKey.get(key)?.requestBody).toBeDefined();
    }
  });

  it('marks portfolioId required and kpiId optional on the history query', () => {
    const history = operations().find(
      (op) => op.key === 'GET /api/institutional-kpis/history',
    );
    const required = Object.fromEntries(
      (history?.operation.parameters ?? []).map((p) => [p.name, p.required]),
    );
    expect(required).toEqual({
      portfolioId: true,
      year: true,
      kpiId: false,
    });
  });

  it('K11 exposes exactly the people fields carnet, name, email, isActive (P-33)', () => {
    const read = operations().find(
      (op) => op.key === 'GET /api/institutional-kpis/read',
    );
    const ok = read?.operation.responses['200'] as {
      content: {
        'application/json': {
          schema: { type: string; items: { $ref: string } };
        };
      };
    };
    const schema = ok.content['application/json'].schema;
    expect(schema.type).toBe('array');
    expect(schema.items.$ref).toBe('#/components/schemas/KpiYearDetailDto');

    const schemas = (document.components?.schemas ?? {}) as Record<
      string,
      { properties?: Record<string, { items?: { $ref?: string } }> }
    >;
    const detail = schemas['KpiYearDetailDto'];
    expect(detail.properties?.owners?.items?.$ref).toBe(
      '#/components/schemas/KpiPersonDto',
    );
    expect(detail.properties?.custodians?.items?.$ref).toBe(
      '#/components/schemas/KpiPersonDto',
    );
    expect(
      Object.keys(schemas['KpiPersonDto'].properties ?? {}).sort(),
    ).toEqual(['carnet', 'email', 'isActive', 'name']);
    // The K1 row carries the same people shape, nothing wider.
    expect(schemas['KpiListRowDto'].properties?.owners?.items?.$ref).toBe(
      '#/components/schemas/KpiPersonDto',
    );
  });

  it('R-RPT-001: the status is documented on the K1 row and on the K2/K4/K5/K11 detail, as an enum of DRAFT and PUBLISHED; K1 takes an optional status filter; K12 and K13 return the detail', () => {
    const schemas = (document.components?.schemas ?? {}) as Record<
      string,
      {
        properties?: Record<string, { allOf?: Array<{ $ref?: string }> }>;
        enum?: string[];
      }
    >;
    for (const name of ['KpiYearDetailDto', 'KpiListRowDto']) {
      expect({
        name,
        ref: schemas[name].properties?.status?.allOf?.[0]?.$ref,
      }).toEqual({ name, ref: '#/components/schemas/KpiYearStatus' });
    }
    expect(schemas['KpiYearStatus'].enum).toEqual(['DRAFT', 'PUBLISHED']);
    const byKey = new Map(operations().map((op) => [op.key, op.operation]));
    const list = byKey.get('GET /api/institutional-kpis');
    expect(list?.parameters?.find((p) => p.name === 'status')?.required).toBe(
      false,
    );
    for (const action of ['publish', 'unpublish']) {
      const ok = byKey.get(`POST /api/institutional-kpis/{kpiYearId}/${action}`)
        ?.responses['200'] as {
        content: { 'application/json': { schema: { $ref: string } } };
      };
      expect(ok.content['application/json'].schema.$ref).toBe(
        '#/components/schemas/KpiYearDetailDto',
      );
    }
  });
});
