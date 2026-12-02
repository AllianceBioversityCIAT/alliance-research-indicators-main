// @akili-spec institutional-performance/institutional-indicators (T-03, R-KPI-003, R-KPI-002 AC.2)
import 'reflect-metadata';
import 'dotenv/config';
import { INestApplication } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { ControlListsController } from '../src/domain/entities/control-lists/control-lists.controller';
import { ControlListsService } from '../src/domain/entities/control-lists/control-lists.service';
import { ControlListMetadataService } from '../src/domain/entities/control-lists/control-list-metadata.service';
import { ControlListCategoryRepository } from '../src/domain/entities/control-lists/repositories/control-list-category.repository';
import { ControlListRepository } from '../src/domain/entities/control-lists/repositories/control-list.repository';
import { ControlListValueRepository } from '../src/domain/entities/control-lists/repositories/control-list-value.repository';
import { ControlListUsageRegistry } from '../src/domain/entities/control-lists/control-list-usage.registry';
import { CurrentUserUtil } from '../src/domain/shared/utils/current-user.util';
import { RolesGuard } from '../src/domain/shared/guards/roles.guard';
import { SetUpInterceptor } from '../src/domain/shared/Interceptors/setup.interceptor';
import { SecRolesEnum } from '../src/domain/shared/enum/sec_role.enum';
import { appliesToProviders } from './support/control-lists-providers';

/**
 * Attributes and value metadata against a REAL MySQL (ARI_TEST_MYSQL_*,
 * the disposable scratch schema). The properties that live in generated SQL or
 * in a transaction are asserted on the database, not on a call sequence
 * (KZ-001): the default back-fill, the cascade of a deleted attribute, the
 * system rows left untouched, and that a failing metadata write leaves NO
 * value row. Scope (KZ-017): a test-only middleware stands in for
 * `JwtMiddleware`; `GlobalExceptions` is not installed, so a non-HTTP error
 * reads as 500. Every row created here is scoped to one scratch category/list,
 * removed in `afterAll`; no seeded row is read for writing or touched.
 */
/**
 * Typed `metadata` on the by-key and admin values reads, against a REAL MySQL
 * (the disposable scratch schema). Asserted on the HTTP output (KZ-001): the
 * stored strings are `'true'`, `'false'`, `'0'`, and the response must carry
 * JSON booleans/numbers. Expected JSON is written literally, never built with
 * the coercion under test. `org.level` is a seeded list WITHOUT attributes: it
 * is only read here. Scratch rows (one category, one list) are removed in
 * `afterAll`. Scope (KZ-017): a test-only middleware stands in for
 * `JwtMiddleware`; the seeded `org.level` rows of this schema are assumed to
 * exist (the suite fails loudly when they do not).
 */
describe('Control Lists — typed metadata on reads against real MySQL (T-03)', () => {
  let app: INestApplication;
  let dataSource: DataSource;
  let categoryId: number;
  let listId: number;
  const PREFIX = '__t03_reads__';
  const KEY = `${PREFIX}key_${Date.now()}`;
  const http = () => request(app.getHttpServer());
  const q = (sql: string, params: unknown[] = []) =>
    dataSource.query(sql, params);
  const ids: Record<string, number> = {};

  const insertAttr = async (
    key: string,
    dataType: string,
    order: number,
  ): Promise<number> => {
    const r = await q(
      `INSERT INTO control_list_attributes (list_id, attr_key, name, data_type, display_order, created_at)
       VALUES (?, ?, ?, ?, ?, NOW())`,
      [listId, key, key, dataType, order],
    );
    return Number(r.insertId);
  };
  const insertValue = async (
    code: string,
    order: number,
    active: number,
  ): Promise<number> => {
    const r = await q(
      `INSERT INTO control_list_values (list_id, code, value, display_order, is_active, created_at)
       VALUES (?, ?, ?, ?, ?, NOW())`,
      [listId, `${PREFIX}${code}`, `${PREFIX}${code}`, order, active],
    );
    return Number(r.insertId);
  };
  const store = (valueId: number, attributeId: number, value: string | null) =>
    q(
      `INSERT INTO control_list_value_attributes (value_id, attribute_id, value, created_at)
       VALUES (?, ?, ?, NOW())`,
      [valueId, attributeId, value],
    );

  beforeAll(async () => {
    dataSource = new DataSource({
      type: 'mysql',
      host: process.env.ARI_TEST_MYSQL_HOST,
      port: parseInt(process.env.ARI_TEST_MYSQL_PORT, 10),
      username: process.env.ARI_TEST_MYSQL_USER_NAME,
      password: process.env.ARI_TEST_MYSQL_USER_PASS,
      database: process.env.ARI_TEST_MYSQL_NAME,
      entities: [
        `${__dirname}/../src/domain/entities/**/*.entity{.ts,.js}`,
        `${__dirname}/../src/domain/tools/clarisa/entities/**/*.entity{.ts,.js}`,
        `${__dirname}/../src/domain/shared/auxiliar/**/*.entity{.ts,.js}`,
        `${__dirname}/../src/domain/tools/open-search/prms/entities/*.entity{.ts,.js}`,
      ],
      synchronize: false,
      migrationsRun: false,
      logging: false,
      extra: { connectionLimit: 1 },
    });
    await dataSource.initialize();

    const c = await q(
      `INSERT INTO control_list_categories (name, display_order, is_active, created_at)
       VALUES (?, 0, 1, NOW())`,
      [`${PREFIX}category_${Date.now()}`],
    );
    categoryId = Number(c.insertId);
    const l = await q(
      `INSERT INTO control_lists (category_id, list_key, name, code_prefix, is_system, is_active, created_at)
       VALUES (?, ?, ?, 'RDS', 0, 1, NOW())`,
      [categoryId, KEY, `${PREFIX}list`],
    );
    listId = Number(l.insertId);

    const attrBool = await insertAttr('flag', 'BOOLEAN', 1);
    const attrNum = await insertAttr('decimals', 'NUMBER', 2);
    const attrText = await insertAttr('label', 'TEXT', 3);
    const attrNull = await insertAttr('extra', 'NUMBER', 4);
    ids.a = await insertValue('a', 1, 1);
    ids.b = await insertValue('b', 2, 0);
    await store(ids.a, attrBool, 'true');
    await store(ids.a, attrNum, '0');
    await store(ids.a, attrText, 'Hours');
    await store(ids.a, attrNull, null);
    await store(ids.b, attrBool, 'false');
    await store(ids.b, attrNum, '2.5');
    await store(ids.b, attrText, 'x');
    await store(ids.b, attrNull, '7');

    const moduleRef: TestingModule = await Test.createTestingModule({
      controllers: [ControlListsController],
      providers: [
        ControlListsService,
        {
          provide: ControlListCategoryRepository,
          useFactory: () => new ControlListCategoryRepository(dataSource),
        },
        {
          provide: ControlListRepository,
          useFactory: () => new ControlListRepository(dataSource),
        },
        {
          provide: ControlListValueRepository,
          useFactory: () => new ControlListValueRepository(dataSource),
        },
        ...appliesToProviders(dataSource),
        CurrentUserUtil,
        ControlListUsageRegistry,
        Reflector,
        RolesGuard,
      ],
    })
      .overrideInterceptor(SetUpInterceptor)
      .useValue({ intercept: (_ctx, next) => next.handle() })
      .compile();

    metadataService = moduleRef.get(ControlListMetadataService);
    app = moduleRef.createNestApplication();
    app.use((req, _res, next) => {
      req.user = {
        sec_user_id: 1,
        roles: [SecRolesEnum.TECHNICAL_SUPPORT],
      };
      next();
    });
    await app.init();
  });

  afterAll(async () => {
    if (dataSource?.isInitialized) {
      if (listId) {
        await q(`DELETE FROM control_list_values WHERE list_id = ?`, [listId]);
        await q(`DELETE FROM control_list_attributes WHERE list_id = ?`, [
          listId,
        ]);
        await q(`DELETE FROM control_lists WHERE id = ?`, [listId]);
      }
      if (categoryId) {
        await q(`DELETE FROM control_list_categories WHERE id = ?`, [
          categoryId,
        ]);
      }
      await dataSource.destroy();
    }
    if (app) await app.close();
  });

  let metadataService: ControlListMetadataService;

  // R-KPI-003 scenario Typed metadata: JSON booleans/numbers, not strings.
  it('by-key read returns typed JSON metadata (true, 0, false, 2.5, null) - not the stored strings', async () => {
    const res = await http()
      .get(`/by-key/${KEY}/values`)
      .query({ activeOnly: 'false' })
      .expect(200);

    const byCode = Object.fromEntries(
      res.body.data.map((v: { code: string }) => [v.code, v]),
    );
    expect(byCode[`${PREFIX}a`].metadata).toStrictEqual({
      flag: true,
      decimals: 0,
      label: 'Hours',
      extra: null,
    });
    expect(byCode[`${PREFIX}b`].metadata).toStrictEqual({
      flag: false,
      decimals: 2.5,
      label: 'x',
      extra: 7,
    });
  });

  // R-KPI-002 AC.2 server half: the admin values read carries the same metadata.
  it('admin values read carries the same typed metadata', async () => {
    const res = await http().get(`/lists/${listId}/values`).expect(200);

    const byCode = Object.fromEntries(
      res.body.data.map((v: { code: string }) => [v.code, v]),
    );
    expect(byCode[`${PREFIX}a`].metadata).toStrictEqual({
      flag: true,
      decimals: 0,
      label: 'Hours',
      extra: null,
    });
    expect(byCode[`${PREFIX}b`].metadata.flag).toBe(false);
  });

  // Contract: a list without attributes keeps its pre-change shape plus `{}`.
  it('org.level (no attributes) equals its pre-change shape plus metadata: {} - field by field', async () => {
    const res = await http().get('/by-key/org.level/values').expect(200);
    const rows = await q(
      `SELECT v.id, v.list_id, v.code, v.value, v.description, v.display_order, v.is_active
         FROM control_list_values v JOIN control_lists l ON l.id = v.list_id
        WHERE l.list_key = 'org.level' AND v.is_active = 1`,
    );
    expect(res.body.data.length).toBeGreaterThan(0);
    expect(res.body.data).toHaveLength(rows.length);

    for (const value of res.body.data) {
      // The literal key set of the pre-change shape + `metadata`.
      expect(Object.keys(value).sort()).toEqual(
        [
          'appliesTo',
          'appliesToAll',
          'code',
          'description',
          'displayOrder',
          'id',
          'inUse',
          'isActive',
          'listId',
          'metadata',
          'value',
        ].sort(),
      );
      expect(value.metadata).toStrictEqual({});
      const row = rows.find(
        (r: { id: string | number }) => Number(r.id) === Number(value.id),
      );
      expect(row).toBeDefined();
      expect(Number(value.listId)).toBe(Number(row.list_id));
      expect(value.code).toBe(row.code);
      expect(value.value).toBe(row.value);
      expect(value.description).toBe(row.description ?? null);
      expect(value.displayOrder).toBe(row.display_order);
      expect(value.isActive).toBe(true);
      expect(typeof value.inUse).toBe('number');
      expect(Array.isArray(value.appliesTo)).toBe(true);
      expect(typeof value.appliesToAll).toBe('boolean');
    }
  });

  it('forValueIds: ids from two lists in one call, the inactive value carries isActive:false', async () => {
    const orgRow = (
      await q(
        `SELECT v.id FROM control_list_values v JOIN control_lists l ON l.id = v.list_id
          WHERE l.list_key = 'org.level' ORDER BY v.id LIMIT 1`,
      )
    )[0];
    const result = await metadataService.forValueIds([
      ids.a,
      ids.b,
      Number(orgRow.id),
    ]);

    expect(result.get(ids.a)).toStrictEqual({
      listKey: KEY,
      isActive: true,
      metadata: { flag: true, decimals: 0, label: 'Hours', extra: null },
    });
    expect(result.get(ids.b)?.isActive).toBe(false);
    expect(result.get(Number(orgRow.id))).toStrictEqual({
      listKey: 'org.level',
      isActive: true,
      metadata: {},
    });
  });
});
