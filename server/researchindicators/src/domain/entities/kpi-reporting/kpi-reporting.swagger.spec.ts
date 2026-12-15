// @akili-spec institutional-performance/kpi-reporting
import { INestApplication, Module } from '@nestjs/common';
import { RouterModule } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { KpiReportingController } from './kpi-reporting.controller';
import { ReportReadService } from './report-read.service';
import { ReportWriteService } from './report-write.service';

/**
 * T-10 (requirements 9: Swagger on every endpoint). The OpenAPI document is
 * built with `SwaggerModule.createDocument` over a testing app; no HTTP server
 * is listened on and no database is read.
 *
 * Config: `npm test`. What this cannot reach (KZ-017): the rendered `/swagger`
 * HTML, and whether a booted production app serves that document (the e2e
 * proves the routes are mounted, not that Swagger lists them).
 */

type Operation = {
  tags?: string[];
  summary?: string;
  description?: string;
  security?: unknown[];
  parameters?: Array<{ name: string; in: string; required?: boolean }>;
  requestBody?: unknown;
  responses: Record<string, unknown>;
};

describe('KPI reporting OpenAPI document (T-10)', () => {
  let app: INestApplication;
  let document: ReturnType<typeof SwaggerModule.createDocument>;

  beforeAll(async () => {
    @Module({
      controllers: [KpiReportingController],
      providers: [
        { provide: ReportReadService, useValue: {} },
        { provide: ReportWriteService, useValue: {} },
      ],
    })
    class ReportingSwaggerHostModule {}

    const moduleRef = await Test.createTestingModule({
      imports: [
        ReportingSwaggerHostModule,
        RouterModule.register([
          { path: 'kpi-reporting', module: ReportingSwaggerHostModule },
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

  const operations = () => {
    const found = new Map<string, Operation>();
    for (const [path, item] of Object.entries(document.paths)) {
      for (const method of ['get', 'post', 'put', 'patch', 'delete'] as const) {
        const operation = item?.[method];
        if (operation) {
          found.set(`${method.toUpperCase()} ${path}`, operation as never);
        }
      }
    }
    return found;
  };

  it('documents exactly R0-R6, unversioned, all tagged KPI reporting and bearer-protected', () => {
    const expected = [
      'GET /api/kpi-reporting/context', // R0
      'GET /api/kpi-reporting', // R1
      'GET /api/kpi-reporting/{kpiYearId}', // R2
      'PUT /api/kpi-reporting/{kpiYearId}/units/{orgUnitId}', // R3
      'POST /api/kpi-reporting/{kpiYearId}/units/{orgUnitId}/submit', // R4
      'POST /api/kpi-reporting/{kpiYearId}/units/{orgUnitId}/reopen', // R5
      'GET /api/kpi-reporting/read', // R6
    ];
    const found = operations();
    expect(new Set(found.keys())).toEqual(new Set(expected));
    expect([...found.keys()].some((key) => key.includes('/v1/'))).toBe(false);
    for (const [key, operation] of found) {
      expect({ key, tags: operation.tags }).toEqual({
        key,
        tags: ['KPI reporting'],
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
    const found = operations();
    const names = (key: string, where: string) =>
      (found.get(key)?.parameters ?? [])
        .filter((p) => p.in === where)
        .map((p) => p.name)
        .sort();

    expect(names('GET /api/kpi-reporting/context', 'query')).toEqual([]);
    expect(names('GET /api/kpi-reporting', 'query')).toEqual([
      'unitId',
      'year',
    ]);
    expect(names('GET /api/kpi-reporting/read', 'query')).toEqual(['year']);
    expect(names('GET /api/kpi-reporting/{kpiYearId}', 'path')).toEqual([
      'kpiYearId',
    ]);
    expect(names('GET /api/kpi-reporting/{kpiYearId}', 'query')).toEqual([
      'unitId',
    ]);
    for (const key of [
      'PUT /api/kpi-reporting/{kpiYearId}/units/{orgUnitId}',
      'POST /api/kpi-reporting/{kpiYearId}/units/{orgUnitId}/submit',
      'POST /api/kpi-reporting/{kpiYearId}/units/{orgUnitId}/reopen',
    ]) {
      expect({ key, path: names(key, 'path') }).toEqual({
        key,
        path: ['kpiYearId', 'orgUnitId'],
      });
      expect({ key, body: Boolean(found.get(key)?.requestBody) }).toEqual({
        key,
        body: true,
      });
    }
  });

  it('marks year required and unitId optional on R1', () => {
    const parameters =
      operations().get('GET /api/kpi-reporting')?.parameters ?? [];
    expect(parameters.find((p) => p.name === 'year')?.required).toBe(true);
    expect(parameters.find((p) => p.name === 'unitId')?.required).toBe(false);
  });

  it('documents the 403 of every write and the 409 of the writes and of the context reads', () => {
    const found = operations();
    for (const key of [
      'PUT /api/kpi-reporting/{kpiYearId}/units/{orgUnitId}',
      'POST /api/kpi-reporting/{kpiYearId}/units/{orgUnitId}/submit',
      'POST /api/kpi-reporting/{kpiYearId}/units/{orgUnitId}/reopen',
    ]) {
      const responses = Object.keys(found.get(key)?.responses ?? {});
      expect({ key, responses }).toEqual({
        key,
        responses: expect.arrayContaining(['200', '400', '403', '404', '409']),
      });
    }
    for (const key of [
      'GET /api/kpi-reporting/context',
      'GET /api/kpi-reporting',
      'GET /api/kpi-reporting/read',
    ]) {
      expect(Object.keys(found.get(key)?.responses ?? {})).toContain('409');
    }
    expect(
      Object.keys(
        found.get('GET /api/kpi-reporting/{kpiYearId}')?.responses ?? {},
      ),
    ).toContain('404');
  });

  it('states that R6 returns unitTarget in every target mode', () => {
    const description =
      operations().get('GET /api/kpi-reporting/read')?.description ?? '';
    expect(description).toContain('unitTarget');
    expect(description).toContain('every target mode');
  });

  it('references a response schema on R0, R2, R3, R4, R5 and R6', () => {
    const found = operations();
    const schemaOf = (key: string) =>
      JSON.stringify(
        (
          found.get(key)?.responses['200'] as {
            content?: Record<string, { schema?: unknown }>;
          }
        )?.content?.['application/json']?.schema ?? {},
      );
    expect(schemaOf('GET /api/kpi-reporting/context')).toContain(
      'ReportContextDto',
    );
    expect(schemaOf('GET /api/kpi-reporting/{kpiYearId}')).toContain(
      'KpiReportPageDto',
    );
    expect(schemaOf('GET /api/kpi-reporting')).toContain('ReportHomeDto');
    expect(schemaOf('GET /api/kpi-reporting/read')).toContain(
      'DashboardKpiDto',
    );
    for (const key of [
      'PUT /api/kpi-reporting/{kpiYearId}/units/{orgUnitId}',
      'POST /api/kpi-reporting/{kpiYearId}/units/{orgUnitId}/submit',
      'POST /api/kpi-reporting/{kpiYearId}/units/{orgUnitId}/reopen',
    ]) {
      expect({ key, schema: schemaOf(key) }).toEqual({
        key,
        schema: expect.stringContaining('KpiReportDto'),
      });
    }
  });

  it('shows links, and not keepEvidenceIds, on the R3 / R4 body schema (T-22, R-RPT-023)', () => {
    const schemas = (
      document.components as {
        schemas: Record<string, { properties?: Record<string, unknown> }>;
      }
    ).schemas;
    const props = Object.keys(schemas.SaveReportDto.properties ?? {});
    expect(props).toContain('links');
    expect(props).not.toContain('keepEvidenceIds');
    expect(Object.keys(schemas.EvidenceLinkDto.properties ?? {})).toEqual([
      'url',
      'label',
    ]);
  });
});
