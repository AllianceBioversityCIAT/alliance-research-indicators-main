// @akili-spec institutional-performance/institutional-indicators (T-02, R-KPI-001, R-KPI-002)
import { Test, TestingModule } from '@nestjs/testing';
import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { getRepositoryToken } from '@nestjs/typeorm';
import { Brackets, DataSource } from 'typeorm';
import { ControlListUsageRegistry } from './control-list-usage.registry';
import { ControlListValuePortfolioRepository } from './repositories/control-list-value-portfolio.repository';
import { Portfolio } from '../portfolios/entities/portfolio.entity';
import { ControlListMetadataService } from './control-list-metadata.service';
import { ControlListRepository } from './repositories/control-list.repository';
import { ControlListValueRepository } from './repositories/control-list-value.repository';
import {
  ControlListAttribute,
  ControlListAttributeDataType as T,
} from './entities/control-list-attribute.entity';
import { ControlListValueAttribute } from './entities/control-list-value-attribute.entity';

const attr = (over: Partial<ControlListAttribute>): ControlListAttribute =>
  ({
    id: 1,
    list_id: 7,
    attr_key: 'decimals',
    name: 'Decimals',
    description: null,
    data_type: T.NUMBER,
    choices: null,
    min_value: null,
    max_value: null,
    is_required: false,
    default_value: null,
    is_system: false,
    display_order: 0,
    ...over,
  }) as ControlListAttribute;

// One list, four attributes (one per type). The case table puts the error on
// the SECOND attribute and later ones, so "validate all" differs from
// "validate the first" (task disqualifier).
const LIST_ATTRS = [
  attr({
    id: 1,
    attr_key: 'decimals',
    data_type: T.NUMBER,
    min_value: '0.0000',
    max_value: '4.0000',
    default_value: '0',
    display_order: 1,
  }),
  attr({
    id: 2,
    attr_key: 'value_type',
    data_type: T.CHOICE,
    choices: ['integer', 'decimal', 'percentage'],
    is_required: true,
    display_order: 2,
  }),
  attr({
    id: 3,
    attr_key: 'allows_unit_targets',
    data_type: T.BOOLEAN,
    display_order: 3,
  }),
  attr({ id: 4, attr_key: 'label', data_type: T.TEXT, display_order: 4 }),
];

describe('ControlListMetadataService', () => {
  let service: ControlListMetadataService;

  const attributeRepo = { find: jest.fn(), findOne: jest.fn() };
  const listRepo = { findOne: jest.fn() };
  const qbWhere = jest.fn();
  const qbAndWhere = jest.fn();
  const qbGetMany = jest.fn();
  const queryBuilder = {
    where: qbWhere,
    andWhere: qbAndWhere,
    getMany: qbGetMany,
  };
  const valueRepo = {
    count: jest.fn(),
    createQueryBuilder: jest.fn(() => queryBuilder),
  };
  const getInUseCounts = jest.fn();
  const linkRepo = { find: jest.fn() };
  const portfolioRepo = { find: jest.fn(), findOne: jest.fn() };
  const txAttrRepo = { save: jest.fn(), update: jest.fn(), delete: jest.fn() };
  const txValueAttrRepo = { delete: jest.fn() };
  const manager = {
    query: jest.fn(),
    getRepository: jest.fn((entity: unknown) =>
      entity === ControlListValueAttribute ? txValueAttrRepo : txAttrRepo,
    ),
  };
  const dataSource = {
    transaction: jest.fn(),
    query: jest.fn(),
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    attributeRepo.findOne.mockReset(); // drop leftover mockResolvedValueOnce queues
    dataSource.transaction.mockImplementation(
      async (cb: (m: unknown) => unknown) => cb(manager),
    );
    listRepo.findOne.mockResolvedValue({ id: 7, is_active: true });
    valueRepo.count.mockResolvedValue(0);
    attributeRepo.find.mockResolvedValue(LIST_ATTRS);
    attributeRepo.findOne.mockResolvedValue(null);
    dataSource.query.mockResolvedValue([{ missing: 0 }]);
    qbWhere.mockReturnValue(queryBuilder);
    qbAndWhere.mockReturnValue(queryBuilder);
    qbGetMany.mockResolvedValue([]);
    getInUseCounts.mockResolvedValue(new Map());
    linkRepo.find.mockResolvedValue([]);
    portfolioRepo.find.mockResolvedValue([]);
    portfolioRepo.findOne.mockResolvedValue(null);
    txAttrRepo.save.mockResolvedValue({ id: 99 });

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ControlListMetadataService,
        {
          provide: getRepositoryToken(ControlListAttribute),
          useValue: attributeRepo,
        },
        { provide: ControlListRepository, useValue: listRepo },
        { provide: ControlListValueRepository, useValue: valueRepo },
        { provide: DataSource, useValue: dataSource },
        { provide: ControlListUsageRegistry, useValue: { getInUseCounts } },
        { provide: ControlListValuePortfolioRepository, useValue: linkRepo },
        { provide: getRepositoryToken(Portfolio), useValue: portfolioRepo },
      ],
    }).compile();
    service = module.get(ControlListMetadataService);
  });

  describe('resolveValueMetadata — validation per type (R-KPI-002)', () => {
    const valid = {
      decimals: 2,
      value_type: 'decimal',
      allows_unit_targets: true,
      label: '  Hours  ',
    };

    it('accepts valid metadata for every attribute and coerces to strings', async () => {
      const rows = await service.resolveValueMetadata(7, valid, 'create');
      expect(rows).toEqual([
        { attributeId: 1, value: '2' },
        { attributeId: 2, value: 'decimal' },
        { attributeId: 3, value: 'true' },
        { attributeId: 4, value: 'Hours' },
      ]);
    });

    // [description, patch over a fully valid input, attribute named in the 400]
    it.each([
      [
        'NUMBER given a string (2nd attr valid, 1st wrong)',
        { decimals: '2' },
        'decimals',
      ],
      ['NUMBER below minimum', { decimals: -1 }, 'decimals'],
      ['NUMBER above maximum', { decimals: 5 }, 'decimals'],
      ['NUMBER not finite', { decimals: Infinity }, 'decimals'],
      [
        'CHOICE outside choices (error on 2nd attribute)',
        { value_type: 'hours' },
        'value_type',
      ],
      ['CHOICE given a number', { value_type: 3 }, 'value_type'],
      [
        'BOOLEAN given a string (error on 3rd attribute)',
        { allows_unit_targets: 'yes' },
        'allows_unit_targets',
      ],
      ['TEXT given a number (error on 4th attribute)', { label: 5 }, 'label'],
      ['TEXT over 500 characters', { label: 'x'.repeat(501) }, 'label'],
    ])('rejects %s with 400 naming the attribute', async (_d, patch, name) => {
      const input = { ...valid, ...patch } as never;
      const error = await service
        .resolveValueMetadata(7, input, 'create')
        .catch((e: unknown) => e);
      expect(error).toBeInstanceOf(BadRequestException);
      expect((error as Error).message).toContain(`"${name}"`);
    });

    it('rejects an undeclared key (allow_unit_targets) with 400 naming it', async () => {
      const error = await service
        .resolveValueMetadata(
          7,
          { ...valid, allow_unit_targets: true } as never,
          'create',
        )
        .catch((e: unknown) => e);
      expect(error).toBeInstanceOf(BadRequestException);
      expect((error as Error).message).toContain('"allow_unit_targets"');
    });

    it('rejects a missing required attribute on create', async () => {
      const { value_type: _omit, ...rest } = valid;
      await expect(
        service.resolveValueMetadata(7, rest, 'create'),
      ).rejects.toThrow(/"value_type" is required/);
    });

    it('rejects an explicit null for a required attribute (create and update)', async () => {
      for (const mode of ['create', 'update'] as const) {
        await expect(
          service.resolveValueMetadata(7, { ...valid, value_type: null }, mode),
        ).rejects.toThrow(/"value_type" is required/);
      }
    });

    it('create: an omitted attribute takes its default, else none', async () => {
      const rows = await service.resolveValueMetadata(
        7,
        { value_type: 'integer' },
        'create',
      );
      expect(rows).toEqual([
        { attributeId: 1, value: '0' },
        { attributeId: 2, value: 'integer' },
        { attributeId: 3, value: null },
        { attributeId: 4, value: null },
      ]);
    });

    it('update: omitted attributes keep their value (no row); null clears a non-required one', async () => {
      const rows = await service.resolveValueMetadata(
        7,
        { decimals: null, label: 'x' },
        'update',
      );
      expect(rows).toEqual([
        { attributeId: 1, value: null },
        { attributeId: 4, value: 'x' },
      ]);
      expect(
        await service.resolveValueMetadata(7, undefined, 'update'),
      ).toEqual([]);
    });

    it('a list with no attributes: no metadata is a no-op, any key is undeclared', async () => {
      attributeRepo.find.mockResolvedValue([]);
      expect(
        await service.resolveValueMetadata(7, undefined, 'create'),
      ).toEqual([]);
      await expect(
        service.resolveValueMetadata(7, { a: 1 }, 'create'),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('writeValueMetadata', () => {
    it('upserts every row on the caller manager with the audit user', async () => {
      await service.writeValueMetadata(
        manager as never,
        55,
        [
          { attributeId: 1, value: '2' },
          { attributeId: 2, value: null },
        ],
        9,
      );
      expect(manager.query).toHaveBeenCalledTimes(2);
      expect(manager.query).toHaveBeenNthCalledWith(
        1,
        expect.stringContaining('ON DUPLICATE KEY UPDATE'),
        [55, 1, '2', 9],
      );
    });
  });

  describe('createAttribute (CL2)', () => {
    const base = { key: 'decimals', name: 'Decimals', dataType: T.NUMBER };
    const row = (over = {}) => attr({ id: 99, ...over });

    beforeEach(() => {
      // 1st findOne = duplicate pre-check (none), 2nd = the reload.
      attributeRepo.findOne
        .mockResolvedValueOnce(null)
        .mockResolvedValue(row({ default_value: '0' }));
    });

    it('declares the attribute and back-fills the default on every existing value', async () => {
      valueRepo.count.mockResolvedValue(7);
      const created = await service.createAttribute(
        7,
        { ...base, defaultValue: 0 },
        3,
      );
      expect(txAttrRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({
          list_id: 7,
          attr_key: 'decimals',
          default_value: '0',
          is_system: false,
          created_by: 3,
        }),
      );
      expect(manager.query).toHaveBeenCalledWith(
        expect.stringMatching(
          /INSERT INTO control_list_value_attributes[\s\S]*SELECT/,
        ),
        [99, '0', 3, 99, 7],
      );
      expect(created.defaultValue).toBe(0);
    });

    it('does not back-fill when there is no default or no value', async () => {
      valueRepo.count.mockResolvedValue(7);
      await service.createAttribute(7, base, 3);
      valueRepo.count.mockResolvedValue(0);
      attributeRepo.findOne.mockResolvedValueOnce(null);
      await service.createAttribute(7, { ...base, defaultValue: 0 }, 3);
      expect(manager.query).not.toHaveBeenCalled();
    });

    it('rejects a duplicate key with 409 (pre-check)', async () => {
      attributeRepo.findOne.mockReset();
      attributeRepo.findOne.mockResolvedValue(row());
      await expect(service.createAttribute(7, base, 3)).rejects.toBeInstanceOf(
        ConflictException,
      );
      expect(dataSource.transaction).not.toHaveBeenCalled();
    });

    it('maps a racing duplicate (errno 1062) to 409', async () => {
      txAttrRepo.save.mockRejectedValue({ errno: 1062 });
      await expect(service.createAttribute(7, base, 3)).rejects.toBeInstanceOf(
        ConflictException,
      );
    });

    it('rejects a required attribute without default on a list with values (400)', async () => {
      valueRepo.count.mockResolvedValue(2);
      await expect(
        service.createAttribute(7, { ...base, isRequired: true }, 3),
      ).rejects.toThrow(/required and has no default/);
      expect(dataSource.transaction).not.toHaveBeenCalled();
    });

    it('allows a required attribute without default on an empty list', async () => {
      await expect(
        service.createAttribute(7, { ...base, isRequired: true }, 3),
      ).resolves.toBeDefined();
    });

    it.each([
      ['CHOICE without choices', { dataType: T.CHOICE }],
      ['CHOICE with empty choices', { dataType: T.CHOICE, choices: [] }],
      ['choices on a NUMBER', { choices: ['a'] }],
      ['min on a TEXT', { dataType: T.TEXT, min: 1 }],
      ['max on a BOOLEAN', { dataType: T.BOOLEAN, max: 1 }],
      ['min greater than max', { min: 5, max: 1 }],
      ['default of the wrong type', { defaultValue: 'x' }],
      ['default out of bounds', { min: 0, max: 4, defaultValue: 9 }],
      [
        'default outside the choices',
        { dataType: T.CHOICE, choices: ['a'], defaultValue: 'b' },
      ],
    ])('rejects %s with 400 and writes nothing', async (_d, patch) => {
      await expect(
        service.createAttribute(7, { ...base, ...patch } as never, 3),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(dataSource.transaction).not.toHaveBeenCalled();
    });

    it('404s on an unknown list', async () => {
      listRepo.findOne.mockResolvedValue(null);
      await expect(service.createAttribute(7, base, 3)).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });
  });

  describe('system attribute protection (R-KPI-001 AC.2)', () => {
    const system = attr({
      id: 5,
      attr_key: 'decimals',
      is_system: true,
      min_value: '0.0000',
      max_value: '4.0000',
      default_value: '0',
    });
    const choiceSystem = attr({
      id: 6,
      attr_key: 'value_type',
      data_type: T.CHOICE,
      choices: ['integer', 'decimal'],
      is_system: true,
    });

    it('refuses delete with 409 naming it, and touches no stored value', async () => {
      attributeRepo.findOne.mockResolvedValue(system);
      const error = await service.deleteAttribute(5).catch((e: unknown) => e);
      expect(error).toBeInstanceOf(ConflictException);
      expect(
        JSON.stringify((error as ConflictException).getResponse()),
      ).toContain('decimals');
      expect(dataSource.transaction).not.toHaveBeenCalled();
      expect(txValueAttrRepo.delete).not.toHaveBeenCalled();
    });

    it.each([
      ['key change', { key: 'other_key' }],
      ['type change', { dataType: T.TEXT }],
      ['minimum change', { min: 1 }],
      ['maximum change', { max: 9 }],
      ['clearing the minimum', { min: null }],
    ])('refuses %s with 409 and writes nothing', async (_d, dto) => {
      attributeRepo.findOne.mockResolvedValue(system);
      await expect(
        service.updateAttribute(5, dto as never, 1),
      ).rejects.toBeInstanceOf(ConflictException);
      expect(dataSource.transaction).not.toHaveBeenCalled();
    });

    it('locks the required flag: a different value is 409 and writes nothing; the same value is ok', async () => {
      const requiredSystem = attr({
        id: 7,
        attr_key: 'value_type',
        data_type: T.CHOICE,
        choices: ['integer'],
        is_required: true,
        is_system: true,
      });
      attributeRepo.findOne.mockResolvedValue(requiredSystem);
      const error = await service
        .updateAttribute(7, { isRequired: false }, 1)
        .catch((e: unknown) => e);
      expect(error).toBeInstanceOf(ConflictException);
      expect(
        JSON.stringify((error as ConflictException).getResponse()),
      ).toContain('value_type');
      expect(dataSource.transaction).not.toHaveBeenCalled();
      await expect(
        service.updateAttribute(7, { isRequired: true }, 1),
      ).resolves.toBeDefined();
      expect(txAttrRepo.update).toHaveBeenCalledTimes(1);
    });

    it('refuses removing a choice (add-only) with 409, allows adding one', async () => {
      attributeRepo.findOne.mockResolvedValue(choiceSystem);
      await expect(
        service.updateAttribute(6, { choices: ['integer'] }, 1),
      ).rejects.toBeInstanceOf(ConflictException);
      await expect(
        service.updateAttribute(
          6,
          { choices: ['integer', 'decimal', 'percentage'] },
          1,
        ),
      ).resolves.toBeDefined();
    });

    it('allows name, order and default (and re-sending the same key/type/bounds)', async () => {
      attributeRepo.findOne.mockResolvedValue(system);
      await service.updateAttribute(
        5,
        {
          name: 'Renamed',
          displayOrder: 3,
          defaultValue: 1,
          key: 'decimals',
          dataType: T.NUMBER,
          min: 0,
          max: 4,
        },
        1,
      );
      expect(txAttrRepo.update).toHaveBeenCalledWith(
        5,
        expect.objectContaining({
          name: 'Renamed',
          display_order: 3,
          default_value: '1',
          updated_by: 1,
        }),
      );
    });
  });

  describe('updateAttribute / deleteAttribute — non-system', () => {
    const plain = attr({ id: 8, attr_key: 'label', data_type: T.TEXT });

    it('refuses a key or type change with 400 (immutable)', async () => {
      attributeRepo.findOne.mockResolvedValue(plain);
      await expect(
        service.updateAttribute(8, { key: 'other' }, 1),
      ).rejects.toBeInstanceOf(BadRequestException);
      await expect(
        service.updateAttribute(8, { dataType: T.NUMBER }, 1),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('rejects making it required without default while values lack it (400)', async () => {
      attributeRepo.findOne.mockResolvedValue(plain);
      dataSource.query.mockResolvedValue([{ missing: 3 }]);
      await expect(
        service.updateAttribute(8, { isRequired: true }, 1),
      ).rejects.toThrow(/3 value\(s\)/);
      expect(dataSource.transaction).not.toHaveBeenCalled();
    });

    it('making it required with a default back-fills the missing values', async () => {
      attributeRepo.findOne.mockResolvedValue(plain);
      await service.updateAttribute(
        8,
        { isRequired: true, defaultValue: 'n/a' },
        1,
      );
      expect(manager.query).toHaveBeenCalledWith(
        expect.stringContaining('INSERT INTO control_list_value_attributes'),
        [8, 'n/a', 1, 8, 7],
      );
    });

    it('deletes the attribute together with its stored values, in one transaction', async () => {
      attributeRepo.findOne.mockResolvedValue(plain);
      await expect(service.deleteAttribute(8)).resolves.toEqual({ id: 8 });
      expect(txValueAttrRepo.delete).toHaveBeenCalledWith({ attribute_id: 8 });
      expect(txAttrRepo.delete).toHaveBeenCalledWith(8);
    });

    it('404s on an unknown attribute', async () => {
      attributeRepo.findOne.mockResolvedValue(null);
      await expect(service.deleteAttribute(8)).rejects.toBeInstanceOf(
        NotFoundException,
      );
      await expect(service.updateAttribute(8, {}, 1)).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });
  });

  describe('listAttributes (CL1)', () => {
    it('returns camelCase attributes with typed default/bounds, ordered', async () => {
      const result = await service.listAttributes(7);
      expect(attributeRepo.find).toHaveBeenCalledWith({
        where: { list_id: 7 },
        order: { display_order: 'ASC', id: 'ASC' },
      });
      expect(result[0]).toMatchObject({
        key: 'decimals',
        dataType: 'NUMBER',
        min: 0,
        max: 4,
        defaultValue: 0,
        isSystem: false,
      });
    });
  });

  describe('toTyped', () => {
    it.each([
      [T.BOOLEAN, 'true', true],
      [T.BOOLEAN, 'false', false],
      [T.NUMBER, '2.5', 2.5],
      [T.TEXT, 'abc', 'abc'],
      [T.CHOICE, 'a', 'a'],
      [T.NUMBER, null, null],
    ])('%s %s -> %p', (type, stored, expected) => {
      expect(service.toTyped({ data_type: type }, stored)).toBe(expected);
    });
  });

  describe('forValueIds (design 5.7, R-KPI-003)', () => {
    // Literal rows as MySQL returns them: ids/flags as strings or 0/1, the
    // stored metadata as strings. Expected JSON is written by hand below.
    const row = (over: Record<string, unknown>) => ({
      value_id: '1',
      list_key: 'kpi.unit_of_measure',
      is_active: 1,
      attr_key: null,
      data_type: null,
      stored_value: null,
      ...over,
    });

    it('answers ids from two lists in ONE query, inactive value carries isActive:false', async () => {
      dataSource.query.mockResolvedValue([
        row({
          value_id: '1',
          attr_key: 'decimals',
          data_type: 'NUMBER',
          stored_value: '0',
        }),
        row({
          value_id: '1',
          attr_key: 'allows_unit_targets',
          data_type: 'BOOLEAN',
          stored_value: 'true',
        }),
        row({ value_id: '2', list_key: 'org.level', is_active: 0 }),
      ]);

      const result = await service.forValueIds([1, 2]);

      expect(dataSource.query).toHaveBeenCalledTimes(1);
      expect(dataSource.query.mock.calls[0][1]).toEqual([1, 2]);
      expect([...result.entries()]).toEqual([
        [
          1,
          {
            listKey: 'kpi.unit_of_measure',
            isActive: true,
            metadata: { decimals: 0, allows_unit_targets: true },
          },
        ],
        [2, { listKey: 'org.level', isActive: false, metadata: {} }],
      ]);
    });

    it('returns typed JSON, never the stored strings (true, 0, false, null)', async () => {
      dataSource.query.mockResolvedValue([
        row({ attr_key: 'a', data_type: 'BOOLEAN', stored_value: 'false' }),
        row({ attr_key: 'b', data_type: 'NUMBER', stored_value: '0' }),
        row({ attr_key: 'c', data_type: 'TEXT', stored_value: 'x' }),
        row({ attr_key: 'd', data_type: 'NUMBER', stored_value: null }),
      ]);

      const result = await service.forValueIds([1]);

      expect(result.get(1)?.metadata).toStrictEqual({
        a: false,
        b: 0,
        c: 'x',
        d: null,
      });
    });

    it('runs no query for an empty id list', async () => {
      expect((await service.forValueIds([])).size).toBe(0);
      expect(dataSource.query).not.toHaveBeenCalled();
    });
  });

  describe('getValuesByKey (A13, R-KPI-003, R-CLG-009)', () => {
    const value = (over: Record<string, unknown>) => ({
      id: 1,
      list_id: 3,
      code: 'DIR-01',
      value: 'Increase',
      description: null,
      display_order: 1,
      is_active: true,
      ...over,
    });

    it('throws NotFoundException for an unknown key without building a query', async () => {
      listRepo.findOne.mockResolvedValue(null);

      await expect(service.getValuesByKey('kpi.unknown')).rejects.toThrow(
        NotFoundException,
      );
      expect(listRepo.findOne).toHaveBeenCalledWith({
        where: { list_key: 'kpi.unknown', is_active: true },
      });
      expect(valueRepo.createQueryBuilder).not.toHaveBeenCalled();
    });

    it('orders by display order first, then natural code (UOM-2 before UOM-10)', async () => {
      listRepo.findOne.mockResolvedValue({ id: 3 });
      qbGetMany.mockResolvedValue([
        value({ id: 1, code: 'UOM-10', display_order: 1 }),
        value({ id: 2, code: 'UOM-2', display_order: 1 }),
        value({ id: 3, code: 'UOM-1', display_order: 0 }),
      ]);

      const result = await service.getValuesByKey('kpi.unit_of_measure');

      expect(result.map((v) => v.code)).toEqual(['UOM-1', 'UOM-2', 'UOM-10']);
    });

    // KZ-017: plumbing on a chainable double only; the operator precedence is
    // asserted on real MySQL in test/control-lists-applies-to.integration-spec.ts.
    it('adds the active clause by default and none when activeOnly is false', async () => {
      listRepo.findOne.mockResolvedValue({ id: 3 });

      await service.getValuesByKey('kpi.direction');
      expect(qbWhere).toHaveBeenCalledWith('cv.list_id = :listId', {
        listId: 3,
      });
      expect(qbAndWhere).toHaveBeenCalledWith('cv.is_active = :isActive', {
        isActive: true,
      });

      qbAndWhere.mockClear();
      await service.getValuesByKey('kpi.direction', { activeOnly: false });
      expect(qbAndWhere).not.toHaveBeenCalled();
    });

    it('adds ONE Brackets group for an active portfolioId and 404s an unknown one', async () => {
      listRepo.findOne.mockResolvedValue({ id: 3 });
      portfolioRepo.findOne.mockResolvedValue({ id: 2 });
      await service.getValuesByKey('kpi.direction', { portfolioId: 2 });
      const brackets = qbAndWhere.mock.calls
        .map((call) => call[0])
        .filter((c) => c instanceof Brackets);
      expect(brackets).toHaveLength(1);

      portfolioRepo.findOne.mockResolvedValue(null);
      qbGetMany.mockClear();
      await expect(
        service.getValuesByKey('kpi.direction', { portfolioId: 99 }),
      ).rejects.toMatchObject({
        status: 404,
        message: 'Portfolio 99 not found',
      });
      expect(qbGetMany).not.toHaveBeenCalled();
    });

    it('attaches inUse, appliesTo/appliesToAll and typed metadata to every value', async () => {
      listRepo.findOne.mockResolvedValue({ id: 3 });
      qbGetMany.mockResolvedValue([
        value({ id: 1, code: 'DIR-01', display_order: 0 }),
        value({ id: 3, code: 'DIR-03', display_order: 2 }),
      ]);
      getInUseCounts.mockResolvedValue(new Map([[1, 4]]));
      linkRepo.find.mockResolvedValue([{ value_id: '3', portfolio_id: '2' }]);
      portfolioRepo.find.mockResolvedValue([{ id: 2 }]);
      dataSource.query.mockResolvedValue([
        {
          value_id: '1',
          list_key: 'kpi.direction',
          is_active: 1,
          attr_key: 'decimals',
          data_type: 'NUMBER',
          stored_value: '0',
        },
        {
          value_id: '3',
          list_key: 'kpi.direction',
          is_active: 1,
          attr_key: 'decimals',
          data_type: 'NUMBER',
          stored_value: '2',
        },
      ]);

      const result = await service.getValuesByKey('kpi.direction');

      expect(
        result.map((v) => [
          v.id,
          v.inUse,
          v.appliesTo,
          v.appliesToAll,
          v.metadata,
        ]),
      ).toEqual([
        [1, 4, [], true, { decimals: 0 }],
        [3, 0, [2], false, { decimals: 2 }],
      ]);
    });
  });
});
