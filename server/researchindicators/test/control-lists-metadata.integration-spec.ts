// @akili-spec institutional-performance/institutional-indicators (T-02, R-KPI-001, R-KPI-002)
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
describe('Control Lists — attributes and value metadata against real MySQL (T-02)', () => {
  let app: INestApplication;
  let dataSource: DataSource;
  let metadataService: ControlListMetadataService;
  let categoryId: number;
  let listId: number;
  const PREFIX = '__t02_meta__';
  const TS = JSON.stringify([SecRolesEnum.TECHNICAL_SUPPORT]);
  const http = () => request(app.getHttpServer());
  const q = (sql: string, params: unknown[] = []) =>
    dataSource.query(sql, params);

  const insertValue = async (code: string) => {
    const r = await q(
      `INSERT INTO control_list_values (list_id, code, value, display_order, is_active, created_at)
       VALUES (?, ?, ?, 1, 1, NOW())`,
      [listId, `${PREFIX}${code}`, `${PREFIX}${code}`],
    );
    return Number(r.insertId);
  };
  const storedFor = async (valueId: number, key: string) => {
    const rows = await q(
      `SELECT a.value FROM control_list_value_attributes a
       JOIN control_list_attributes d ON d.id = a.attribute_id
       WHERE a.value_id = ? AND d.list_id = ? AND d.attr_key = ?`,
      [valueId, listId, key],
    );
    return rows.length ? rows[0].value : 'NO-ROW';
  };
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
       VALUES (?, ?, ?, 'MTA', 0, 1, NOW())`,
      [categoryId, `${PREFIX}key_${Date.now()}`, `${PREFIX}list`],
    );
    listId = Number(l.insertId);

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
      const roles = req.headers['x-test-roles'];
      req.user = {
        sec_user_id: 1,
        roles: roles
          ? JSON.parse(roles as string)
          : [SecRolesEnum.TECHNICAL_SUPPORT],
      };
      next();
    });
    await app.init();
  });

  afterAll(async () => {
    if (dataSource?.isInitialized) {
      if (listId) {
        // value attributes cascade from values/attributes (FK CASCADE).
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

  // R-KPI-001 AC.3
  describe('role matrix (AC.3)', () => {
    it.each([
      ['SYSTEM_ADMIN', SecRolesEnum.SYSTEM_ADMIN, 200],
      ['TECHNICAL_SUPPORT', SecRolesEnum.TECHNICAL_SUPPORT, 200],
      ['CENTER_ADMIN', SecRolesEnum.CENTER_ADMIN, 403],
      ['ODS_ADMIN', SecRolesEnum.ODS_ADMIN, 403],
      ['CONTRIBUTOR', SecRolesEnum.CONTRIBUTOR, 403],
    ])('GET attributes as %s -> %i', async (_n, role, status) => {
      await http()
        .get(`/lists/${listId}/attributes`)
        .set('x-test-roles', JSON.stringify([role]))
        .expect(status);
    });

    it.each([
      ['CENTER_ADMIN', SecRolesEnum.CENTER_ADMIN],
      ['ODS_ADMIN', SecRolesEnum.ODS_ADMIN],
      ['CONTRIBUTOR', SecRolesEnum.CONTRIBUTOR],
    ])(
      'POST/PATCH/DELETE attributes as %s -> 403 and writes nothing',
      async (_n, role) => {
        const roles = JSON.stringify([role]);
        await http()
          .post(`/lists/${listId}/attributes`)
          .set('x-test-roles', roles)
          .send({ key: 'denied_attr', name: 'x', dataType: 'TEXT' })
          .expect(403);
        await http()
          .patch('/attributes/1')
          .set('x-test-roles', roles)
          .send({})
          .expect(403);
        await http()
          .delete('/attributes/1')
          .set('x-test-roles', roles)
          .expect(403);
        const rows = await q(
          `SELECT id FROM control_list_attributes WHERE list_id = ? AND attr_key = 'denied_attr'`,
          [listId],
        );
        expect(rows).toHaveLength(0);
      },
    );
  });

  describe('declare an attribute (R-KPI-001 scenario Declare an attribute)', () => {
    let v1: number;
    let v2: number;
    let v3: number;
    let decimalsId: number;

    beforeAll(async () => {
      v1 = await insertValue('seed1');
      v2 = await insertValue('seed2');
      v3 = await insertValue('seed3');
    });

    it('201: back-fills the default on EVERY existing value, in the database', async () => {
      const res = await http()
        .post(`/lists/${listId}/attributes`)
        .set('x-test-roles', TS)
        .send({
          key: 'decimals',
          name: 'Decimals',
          dataType: 'NUMBER',
          min: 0,
          max: 4,
          defaultValue: 0,
        })
        .expect(201);
      decimalsId = Number(res.body.data.id);
      expect(res.body.data).toMatchObject({
        key: 'decimals',
        defaultValue: 0,
        isSystem: false,
      });
      for (const id of [v1, v2, v3]) {
        expect(await storedFor(id, 'decimals')).toBe('0');
      }
    });

    it('409 on a second attribute with the same key, and the first is unchanged', async () => {
      await http()
        .post(`/lists/${listId}/attributes`)
        .set('x-test-roles', TS)
        .send({ key: 'decimals', name: 'Again', dataType: 'TEXT' })
        .expect(409);
      const rows = await q(
        `SELECT name, data_type FROM control_list_attributes WHERE id = ?`,
        [decimalsId],
      );
      expect(rows[0]).toMatchObject({ name: 'Decimals', data_type: 'NUMBER' });
    });

    it('400 when is_system is sent, and no row is created', async () => {
      await http()
        .post(`/lists/${listId}/attributes`)
        .set('x-test-roles', TS)
        .send({ key: 'sneaky', name: 'x', dataType: 'TEXT', is_system: true })
        .expect(400);
      const rows = await q(
        `SELECT id FROM control_list_attributes WHERE list_id = ? AND attr_key = 'sneaky'`,
        [listId],
      );
      expect(rows).toHaveLength(0);
    });

    it('400 for a required attribute without default on a list with values', async () => {
      await http()
        .post(`/lists/${listId}/attributes`)
        .set('x-test-roles', TS)
        .send({
          key: 'must_have',
          name: 'x',
          dataType: 'TEXT',
          isRequired: true,
        })
        .expect(400);
    });

    it('deleting a non-system attribute deletes its stored values with it', async () => {
      const res = await http()
        .post(`/lists/${listId}/attributes`)
        .set('x-test-roles', TS)
        .send({
          key: 'temp_attr',
          name: 'Temp',
          dataType: 'NUMBER',
          defaultValue: 5,
        })
        .expect(201);
      const id = Number(res.body.data.id);
      expect(await storedFor(v1, 'temp_attr')).toBe('5');
      await http()
        .delete(`/attributes/${id}`)
        .set('x-test-roles', TS)
        .expect(200);
      expect(await storedFor(v1, 'temp_attr')).toBe('NO-ROW');
      const left = await q(
        `SELECT COUNT(*) AS n FROM control_list_value_attributes WHERE attribute_id = ?`,
        [id],
      );
      expect(Number(left[0].n)).toBe(0);
    });
  });

  describe('system attribute protected (R-KPI-001 AC.2)', () => {
    let sysId: number;
    let valueId: number;

    beforeAll(async () => {
      const r = await q(
        `INSERT INTO control_list_attributes
           (list_id, attr_key, name, data_type, min_value, max_value, is_required, default_value, is_system, display_order, created_at)
         VALUES (?, 'sys_decimals', 'Sys', 'NUMBER', 0, 4, 0, '0', 1, 9, NOW())`,
        [listId],
      );
      sysId = Number(r.insertId);
      valueId = await insertValue('sysval');
      await q(
        `INSERT INTO control_list_value_attributes (value_id, attribute_id, value, created_at) VALUES (?, ?, '3', NOW())`,
        [valueId, sysId],
      );
    });

    const expectUntouched = async () => {
      expect(await storedFor(valueId, 'sys_decimals')).toBe('3');
      const rows = await q(
        `SELECT data_type, attr_key, min_value, max_value FROM control_list_attributes WHERE id = ?`,
        [sysId],
      );
      expect(rows[0]).toMatchObject({
        data_type: 'NUMBER',
        attr_key: 'sys_decimals',
      });
      expect(Number(rows[0].min_value)).toBe(0);
      expect(Number(rows[0].max_value)).toBe(4);
    };

    it('DELETE -> 409 naming it; the attribute and stored value remain', async () => {
      const res = await http()
        .delete(`/attributes/${sysId}`)
        .set('x-test-roles', TS)
        .expect(409);
      expect(JSON.stringify(res.body)).toContain('sys_decimals');
      await expectUntouched();
    });

    it.each([
      ['type', { dataType: 'TEXT' }],
      ['key', { key: 'renamed_key' }],
      ['min', { min: 1 }],
      ['max', { max: 9 }],
    ])('PATCH changing %s -> 409; nothing changes', async (_n, body) => {
      await http()
        .patch(`/attributes/${sysId}`)
        .set('x-test-roles', TS)
        .send(body)
        .expect(409);
      await expectUntouched();
    });

    it('PATCH {isRequired:false} on a required system attribute -> 409; is_required unchanged in the DB', async () => {
      const r = await q(
        `INSERT INTO control_list_attributes
           (list_id, attr_key, name, data_type, is_required, default_value, is_system, display_order, created_at)
         VALUES (?, 'sys_required', 'Req', 'NUMBER', 1, '0', 1, 8, NOW())`,
        [listId],
      );
      const reqId = Number(r.insertId);
      await http()
        .patch(`/attributes/${reqId}`)
        .set('x-test-roles', TS)
        .send({ isRequired: false })
        .expect(409);
      const [row] = await q(
        `SELECT is_required FROM control_list_attributes WHERE id = ?`,
        [reqId],
      );
      expect(Number(row.is_required)).toBe(1);
      await http()
        .patch(`/attributes/${reqId}`)
        .set('x-test-roles', TS)
        .send({ isRequired: true })
        .expect(200);
    });

    it('PATCH name, order and default -> 200', async () => {
      const res = await http()
        .patch(`/attributes/${sysId}`)
        .set('x-test-roles', TS)
        .send({ name: 'Renamed', displayOrder: 2, defaultValue: 1 })
        .expect(200);
      expect(res.body.data).toMatchObject({
        name: 'Renamed',
        displayOrder: 2,
        defaultValue: 1,
      });
    });
  });

  describe('values with metadata (R-KPI-002)', () => {
    let choiceId: number;
    let numId: number;

    beforeAll(async () => {
      // value_type (required CHOICE) and a bounded NUMBER, on a fresh list.
      const l = await q(
        `INSERT INTO control_lists (category_id, list_key, name, code_prefix, is_system, is_active, created_at)
         VALUES (?, ?, ?, 'MTB', 0, 1, NOW())`,
        [categoryId, `${PREFIX}key2_${Date.now()}`, `${PREFIX}list2`],
      );
      listId2 = Number(l.insertId);
      const a = await http()
        .post(`/lists/${listId2}/attributes`)
        .set('x-test-roles', TS)
        .send({
          key: 'value_type',
          name: 'Value type',
          dataType: 'CHOICE',
          choices: ['integer', 'decimal'],
          isRequired: true,
        })
        .expect(201);
      choiceId = Number(a.body.data.id);
      const b = await http()
        .post(`/lists/${listId2}/attributes`)
        .set('x-test-roles', TS)
        .send({
          key: 'decimals',
          name: 'Decimals',
          dataType: 'NUMBER',
          min: 0,
          max: 4,
        })
        .expect(201);
      numId = Number(b.body.data.id);
    });
    let listId2: number;

    afterAll(async () => {
      await q(`DELETE FROM control_list_values WHERE list_id = ?`, [listId2]);
      await q(`DELETE FROM control_list_attributes WHERE list_id = ?`, [
        listId2,
      ]);
      await q(`DELETE FROM control_lists WHERE id = ?`, [listId2]);
    });

    const count = async (code: string) =>
      Number(
        (
          await q(
            `SELECT COUNT(*) AS n FROM control_list_values WHERE list_id = ? AND code = ?`,
            [listId2, code],
          )
        )[0].n,
      );
    const meta = async (valueId: number, attributeId: number) => {
      const r = await q(
        `SELECT value FROM control_list_value_attributes WHERE value_id = ? AND attribute_id = ?`,
        [valueId, attributeId],
      );
      return r.length ? r[0].value : 'NO-ROW';
    };

    it('201 with valid metadata; stored as strings', async () => {
      const res = await http()
        .post(`/lists/${listId2}/values`)
        .set('x-test-roles', TS)
        .send({
          code: `${PREFIX}ok`,
          value: `${PREFIX}ok`,
          metadata: { value_type: 'decimal', decimals: 1 },
        })
        .expect(201);
      const id = Number(res.body.data.id);
      expect(await meta(id, choiceId)).toBe('decimal');
      expect(await meta(id, numId)).toBe('1');
    });

    it.each([
      ['CHOICE outside choices', { value_type: 'hours' }],
      ['undeclared key', { value_type: 'integer', allow_unit_targets: true }],
      ['NUMBER out of bounds', { value_type: 'integer', decimals: 9 }],
      ['missing required attribute', { decimals: 1 }],
    ])('400 for %s and the value is NOT created', async (_n, metadata) => {
      const code = `${PREFIX}bad_${Math.abs(JSON.stringify(metadata).length)}`;
      await http()
        .post(`/lists/${listId2}/values`)
        .set('x-test-roles', TS)
        .send({ code, value: code, metadata })
        .expect(400);
      expect(await count(code)).toBe(0);
    });

    it('PATCH: omitted keeps, null clears a non-required, null on required -> 400', async () => {
      const res = await http()
        .post(`/lists/${listId2}/values`)
        .set('x-test-roles', TS)
        .send({
          code: `${PREFIX}patch`,
          value: `${PREFIX}patch`,
          metadata: { value_type: 'integer', decimals: 2 },
        })
        .expect(201);
      const id = Number(res.body.data.id);
      await http()
        .patch(`/values/${id}`)
        .set('x-test-roles', TS)
        .send({ description: 'd' })
        .expect(200);
      expect(await meta(id, numId)).toBe('2');
      expect(await meta(id, choiceId)).toBe('integer');
      await http()
        .patch(`/values/${id}`)
        .set('x-test-roles', TS)
        .send({ metadata: { decimals: null } })
        .expect(200);
      expect(await meta(id, numId)).toBeNull();
      await http()
        .patch(`/values/${id}`)
        .set('x-test-roles', TS)
        .send({ metadata: { value_type: null } })
        .expect(400);
      expect(await meta(id, choiceId)).toBe('integer');
      await http()
        .patch(`/values/${id}`)
        .set('x-test-roles', TS)
        .send({ metadata: { decimals: 1, value_type: 'bad' } })
        .expect(400);
      expect(await meta(id, numId)).toBeNull();
    });

    // KZ-001: the atomicity is proven on the database. The metadata write is
    // made to hit a REAL foreign-key violation (attribute 0 does not exist).
    it('a failing metadata insert leaves NO value row (create) and no change (update)', async () => {
      const real = metadataService.writeValueMetadata.bind(metadataService);
      const spy = jest
        .spyOn(metadataService, 'writeValueMetadata')
        .mockImplementation((m, valueId, _rows, userId) =>
          real(m, valueId, [{ attributeId: 0, value: 'x' }], userId),
        );
      try {
        const code = `${PREFIX}orphan`;
        const created = await http()
          .post(`/lists/${listId2}/values`)
          .set('x-test-roles', TS)
          .send({ code, value: code, metadata: { value_type: 'integer' } });
        expect(created.status).toBe(500);
        expect(await count(code)).toBe(0);

        const ok = await q(
          `SELECT id FROM control_list_values WHERE list_id = ? AND code = ?`,
          [listId2, `${PREFIX}ok`],
        );
        const okId = Number(ok[0].id);
        const patched = await http()
          .patch(`/values/${okId}`)
          .set('x-test-roles', TS)
          .send({ description: 'must-roll-back' });
        expect(patched.status).toBe(500);
        const [row] = await q(
          `SELECT description FROM control_list_values WHERE id = ?`,
          [okId],
        );
        expect(row.description).not.toBe('must-roll-back');
      } finally {
        spy.mockRestore();
      }
    });
  });
});
