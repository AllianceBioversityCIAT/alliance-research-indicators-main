// @akili-spec institutional-performance/institutional-indicators
import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { LoggerUtil } from '../../shared/utils/logger.util';
import { KPI_VALUES } from './kpi-rules.cases';
import { CreateKpiDto } from './dto/create-kpi.dto';
import { UpdateKpiDto } from './dto/update-kpi.dto';
import { KpiReportCountRegistry } from './kpi-report-count.registry';
import { KpiReportLookup } from './kpi-report-lookup';
import { KpiRulesService } from './kpi-rules.service';
import { SecRolesEnum } from '../../shared/enum/sec_role.enum';
import { KpiWriteService } from './kpi-write.service';
import { InstitutionalKpi } from './entities/institutional-kpi.entity';
import { InstitutionalKpiChangeLog } from './entities/institutional-kpi-change-log.entity';
import { InstitutionalKpiYear } from './entities/institutional-kpi-year.entity';
import { InstitutionalKpiYearSetting } from './entities/institutional-kpi-year-setting.entity';
import { InstitutionalKpiYearPerson } from './entities/institutional-kpi-year-person.entity';
import { InstitutionalKpiYearUnit } from './entities/institutional-kpi-year-unit.entity';

/**
 * Rule paths of K4/K5 over a scripted manager. The database properties
 * (number allocation under the lock, SMT cap under concurrency, no-op version,
 * year isolation) are asserted on real rows in
 * `test/institutional-kpis-write.integration-spec.ts` (KZ-001); this file
 * proves the decisions the service takes.
 */

interface Fixture {
  portfolio?: { id: number; start_year: number; end_year: number } | null;
  indicator?: { portfolio_id: number; is_indicator: number } | null;
  objective?: { portfolio_id: number; year: number } | null;
  yearRow?: Record<string, unknown> | null;
  people?: Array<{ role: string; staff_carnet: string }>;
  units?: Array<{ org_unit_id: number; unit_target: string | null }>;
  activeCarnets?: string[];
  smtCount?: number;
  nextNumber?: number;
  updatedByName?: { first_name: string; last_name: string } | null;
  /** Carry forward: KPI years per year, and IOBs per year (default 0). */
  yearsByYear?: Record<number, number>;
  objectivesByYear?: Record<number, number>;
  /** Reporting deadline: the stored settings row, if any. */
  deadlineRow?: { id: number; reporting_deadline: string | null } | null;
  /** R-KRY-004: the reporting year the resolver returns (default null = unset, no lock). */
  reportingYear?: number | null;
  /** The resolver rejects with this (D-KRY-8). */
  resolverError?: Error;
  /** Roles of the caller (the guard must not read them). */
  roles?: number[];
  /** Org units in the KPI year's structure (the year view); default 1..10. */
  yearView?: number[];
  /** Last-known names of units outside the structure (`FROM org_units u`). */
  unitNames?: Array<{ id: number; code: string; name: string | null }>;
}

const yearRow = (over: Record<string, unknown> = {}) => ({
  id: 70,
  kpi_id: 9,
  portfolio_id: 2,
  year: 2026,
  indicator_element_id: 31,
  objective_id: null,
  statement: 'Stored statement',
  calculation_method: null,
  unit_value_id: 2,
  direction_value_id: 8,
  frequency_value_id: 14,
  level_value_id: 15,
  baseline: '10',
  target_value: '12.0000',
  target_mode: 'ORGANIZATION',
  present_to_smt: 0,
  joint_reporting: 0,
  status: 'DRAFT',
  data_source: null,
  evidence: null,
  comments: null,
  row_version: 3,
  created_by: 5,
  created_at: new Date('2026-03-01T10:00:00Z'),
  updated_by: 5,
  updated_at: new Date('2026-03-02T10:05:00Z'),
  ...over,
});

const build = (fx: Fixture = {}) => {
  const calls: Array<{ sql: string; params: unknown[] }> = [];
  const inserts: Array<{ entity: unknown; values: unknown }> = [];
  const deletes: Array<{ entity: unknown; where: unknown }> = [];
  const updates: Array<{ set: Record<string, unknown> }> = [];
  const settingUpdates: Array<{
    entity: unknown;
    where: unknown;
    set: unknown;
  }> = [];
  const portfolio =
    fx.portfolio === undefined
      ? { id: 2, start_year: 2026, end_year: 2030 }
      : fx.portfolio;
  const indicator =
    fx.indicator === undefined
      ? { portfolio_id: 2, is_indicator: 1 }
      : fx.indicator;
  const objective =
    fx.objective === undefined ? { portfolio_id: 2, year: 2026 } : fx.objective;
  const rows = (sql: string, params: unknown[]): unknown[] => {
    if (/FROM portfolios/.test(sql)) return portfolio ? [portfolio] : [];
    if (/FROM org_units u/.test(sql)) return fx.unitNames ?? [];
    if (/COUNT\(\*\) AS n FROM institutional_kpi_years\s+WHERE/.test(sql)) {
      return [{ n: fx.yearsByYear?.[Number(params[1])] ?? 0 }];
    }
    if (/SELECT id, statement FROM institutional_objectives/.test(sql)) {
      const n = fx.objectivesByYear?.[Number(params[1])] ?? 0;
      return Array.from({ length: n }, (_, i) => ({ id: i + 1 }));
    }
    if (/FROM institutional_kpi_year_settings/.test(sql)) {
      return fx.deadlineRow ? [fx.deadlineRow] : [];
    }
    if (/FROM framework_elements/.test(sql))
      return indicator ? [indicator] : [];
    if (/FROM institutional_objectives/.test(sql))
      return objective ? [objective] : [];
    if (/FROM alliance_user_staff/.test(sql)) {
      return (params as string[])
        .filter((p) => (fx.activeCarnets ?? []).includes(p))
        .map((carnet) => ({ carnet }));
    }
    if (/COUNT\(\*\) AS n/.test(sql)) return [{ n: fx.smtCount ?? 0 }];
    if (/MAX\(number\)/.test(sql))
      return [{ next_number: fx.nextNumber ?? 136 }];
    if (/FROM institutional_kpi_years WHERE id = \? FOR UPDATE/.test(sql)) {
      return fx.yearRow ? [fx.yearRow] : [];
    }
    if (/SELECT code FROM institutional_kpis/.test(sql))
      return [{ code: 'KPI-009' }];
    if (/FROM institutional_kpi_year_people/.test(sql)) return fx.people ?? [];
    if (/FROM institutional_kpi_year_units/.test(sql)) return fx.units ?? [];
    if (/FROM sec_users/.test(sql)) {
      return fx.updatedByName === null
        ? []
        : [fx.updatedByName ?? { first_name: 'Ana', last_name: 'Gil' }];
    }
    return [];
  };
  const manager = {
    query: jest.fn(async (sql: string, params: unknown[] = []) => {
      calls.push({ sql, params });
      return rows(sql, params);
    }),
    insert: jest.fn(async (entity: unknown, values: unknown) => {
      inserts.push({ entity, values });
      const id =
        entity === InstitutionalKpi
          ? 9
          : entity === InstitutionalKpiYear
            ? 70
            : 1;
      return { identifiers: [{ id }] };
    }),
    delete: jest.fn(async (entity: unknown, where: unknown) => {
      deletes.push({ entity, where });
    }),
    update: jest.fn(async (entity: unknown, where: unknown, set: unknown) => {
      settingUpdates.push({ entity, where, set });
      return { affected: 1 };
    }),
    createQueryBuilder: jest.fn(() => {
      const qb = {
        update: () => qb,
        set: (set: Record<string, unknown>) => {
          updates.push({ set });
          return qb;
        },
        where: () => qb,
        execute: async () => ({ affected: 1 }),
      };
      return qb;
    }),
  };
  const dataSource = {
    transaction: jest.fn(async (cb: (m: typeof manager) => unknown) =>
      cb(manager),
    ),
    query: jest.fn(async () => (fx.yearRow ? [{ portfolio_id: 2 }] : [])),
  };
  const controlLists = {
    forValueIds: jest.fn(async (ids: number[]) => {
      const map = new Map<number, unknown>();
      ids.forEach((id) => KPI_VALUES[id] && map.set(id, KPI_VALUES[id]));
      return map;
    }),
  };
  const orgStructure = {
    getYearView: jest.fn(async () =>
      (fx.yearView ?? [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]).map((id) => ({ id })),
    ),
    resolve: jest.fn(async (ids: number[]) =>
      ids.map((id) =>
        id >= 900
          ? { id, missing: true as const }
          : id >= 800
            ? { id, version: null }
            : { id, version: { name: `Unit ${id}` } },
      ),
    ),
  };
  const registry = new KpiReportCountRegistry();
  const lookup = new KpiReportLookup();
  const resolver = {
    resolve: jest.fn(async () => {
      if (fx.resolverError) throw fx.resolverError;
      return fx.reportingYear ?? null;
    }),
  };
  const service = new KpiWriteService(
    dataSource as never,
    { user_id: 77, roles: fx.roles ?? [] } as never,
    new KpiRulesService(),
    controlLists as never,
    orgStructure as never,
    registry,
    resolver as never,
    lookup,
  );
  return {
    service,
    calls,
    inserts,
    deletes,
    updates,
    settingUpdates,
    orgStructure,
    registry,
    lookup,
    resolver,
    dataSource,
    manager,
    logs: () => inserts.filter((i) => i.entity === InstitutionalKpiChangeLog),
    logOf: () =>
      inserts.find((i) => i.entity === InstitutionalKpiChangeLog)?.values as {
        action: string;
        changes: Record<string, { old: unknown; new: unknown }>;
      },
  };
};

const create = (over: Partial<CreateKpiDto> = {}): CreateKpiDto =>
  ({
    portfolioId: 2,
    year: 2026,
    indicatorElementId: 31,
    statement: 'Statement',
    ...over,
  }) as CreateKpiDto;

const update = (over: Partial<UpdateKpiDto> = {}): UpdateKpiDto =>
  ({ rowVersion: 3, ...over }) as UpdateKpiDto;

const errorsOf = async (promise: Promise<unknown>) => {
  const error = (await promise.then(
    () => null,
    (e: unknown) => e,
  )) as BadRequestException | ConflictException | null;
  expect(error).not.toBeNull();
  return {
    error: error as BadRequestException,
    message: (error.getResponse() as { message: Record<string, unknown> })
      .message,
  };
};

describe('KpiWriteService.create (K4)', () => {
  it('R-KPI-005/006: indicator + statement are enough; the server numbers max+1 and logs a create', async () => {
    const h = build({ nextNumber: 136 });
    const result = await h.service.create(create());
    expect(result).toEqual({
      kpiYearId: 70,
      kpiId: 9,
      code: 'KPI-136',
      rowVersion: 1,
      changed: true,
    });
    const kpi = h.inserts.find((i) => i.entity === InstitutionalKpi);
    expect(kpi?.values).toMatchObject({
      portfolio_id: 2,
      number: 136,
      code: 'KPI-136',
      created_by: 77,
    });
    expect(h.logOf().action).toBe('create');
    expect(h.logOf().changes).toMatchObject({
      code: { old: null, new: 'KPI-136' },
      indicatorElementId: { old: null, new: 31 },
      statement: { old: null, new: 'Statement' },
    });
    expect(Object.keys(h.logOf().changes)).not.toContain('jointReporting');
  });

  it('R-KPI-005 AC.1: the lock on portfolios is the first statement of the transaction', async () => {
    const h = build();
    await h.service.create(create());
    expect(h.calls[0].sql).toMatch(/FROM portfolios[\s\S]*FOR UPDATE/);
  });

  it('R-KPI-006 AC.1: a blank statement is 400', async () => {
    const h = build();
    const { message } = await errorsOf(
      h.service.create(create({ statement: '   ' })),
    );
    expect(message.field).toBe('statement');
  });

  it('R-KPI-007 AC.1: an indicator of another portfolio, or not at indicator level, is 400', async () => {
    for (const indicator of [
      { portfolio_id: 3, is_indicator: 1 },
      { portfolio_id: 2, is_indicator: 0 },
      null,
    ]) {
      const h = build({ indicator });
      const { message } = await errorsOf(h.service.create(create()));
      expect(message.field).toBe('indicatorElementId');
    }
  });

  it('R-KPI-007 scenario Objective of another year: 400 naming objectiveId', async () => {
    const h = build({ objective: { portfolio_id: 2, year: 2026 } });
    const { message } = await errorsOf(
      h.service.create(create({ year: 2027, objectiveId: 4 })),
    );
    expect(message.field).toBe('objectiveId');
  });

  it('R-KPI-007: an objective of the same portfolio and year saves', async () => {
    const h = build();
    await expect(
      h.service.create(create({ objectiveId: 4 })),
    ).resolves.toMatchObject({ changed: true });
  });

  it('year outside the portfolio range is 400 naming year; missing portfolio is 404', async () => {
    const { message } = await errorsOf(
      build().service.create(create({ year: 2031 })),
    );
    expect(message.field).toBe('year');
    await expect(
      build({ portfolio: null }).service.create(create()),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('design 5.1 step 3: returns EVERY field error in one 400', async () => {
    const h = build({ indicator: { portfolio_id: 9, is_indicator: 1 } });
    const { message } = await errorsOf(
      h.service.create(
        create({
          unitValueId: 1,
          targetValue: 105,
          levelValueId: 16,
          presentToSmt: true,
        }),
      ),
    );
    const fields = (message.errors as Array<{ field: string }>).map(
      (e) => e.field,
    );
    expect(fields).toEqual(
      expect.arrayContaining(['indicatorElementId', 'target', 'presentToSmt']),
    );
  });

  it('R-KPI-008: a deactivated value cannot be picked on create', async () => {
    const h = build();
    const { message } = await errorsOf(
      h.service.create(create({ unitValueId: 22 })),
    );
    expect(message.field).toBe('unitValueId');
  });

  it('R-KPI-009: the server stores the unit sum and ignores a client target in BY_UNIT', async () => {
    const h = build();
    await h.service.create(
      create({
        unitValueId: 2,
        targetMode: 'BY_UNIT' as never,
        targetValue: 99,
        units: [
          { orgUnitId: 1, unitTarget: 4 },
          { orgUnitId: 2, unitTarget: 3 },
          { orgUnitId: 3, unitTarget: 3 },
          { orgUnitId: 4, unitTarget: 2 },
        ],
      }),
    );
    const year = h.inserts.find((i) => i.entity === InstitutionalKpiYear)
      ?.values as Record<string, unknown>;
    expect(year.target_value).toBe('12.0000');
    expect(year.target_mode).toBe('BY_UNIT');
    const units = h.inserts.find((i) => i.entity === InstitutionalKpiYearUnit)
      ?.values as Array<Record<string, unknown>>;
    expect(
      units.map((u) => [u.org_unit_id, u.unit_target, u.position]),
    ).toEqual([
      [1, '4.0000', 1],
      [2, '3.0000', 2],
      [3, '3.0000', 3],
      [4, '2.0000', 4],
    ]);
  });

  it('R-KPI-009 scenario Percentage: BY_UNIT with a percentage unit is 400', async () => {
    const h = build();
    const { message } = await errorsOf(
      h.service.create(
        create({
          unitValueId: 1,
          targetMode: 'BY_UNIT' as never,
          units: [
            { orgUnitId: 1, unitTarget: 1 },
            { orgUnitId: 2, unitTarget: 1 },
          ],
        }),
      ),
    );
    expect(message.field).toBe('targetMode');
  });

  it('a unit-target sum that overflows decimal(18,4) is 400, never 500', async () => {
    const h = build();
    const big = 99999999999999;
    const { message } = await errorsOf(
      h.service.create(
        create({
          unitValueId: 2,
          targetMode: 'BY_UNIT' as never,
          units: [
            { orgUnitId: 1, unitTarget: big },
            { orgUnitId: 2, unitTarget: big },
          ],
        }),
      ),
    );
    expect(JSON.stringify(message.errors)).toContain('out_of_range');
  });

  it('R-KPI-010: SMT Yes with a level that lacks allows_smt is 400', async () => {
    const h = build();
    const { message } = await errorsOf(
      h.service.create(create({ levelValueId: 16, presentToSmt: true })),
    );
    expect(message.field).toBe('presentToSmt');
  });

  it('R-KPI-010 scenario Third SMT KPI: 2 already -> 409 with the message', async () => {
    const h = build({ smtCount: 2 });
    const { error, message } = await errorsOf(
      h.service.create(create({ levelValueId: 15, presentToSmt: true })),
    );
    expect(error).toBeInstanceOf(ConflictException);
    expect(message.description).toBe(
      'This indicator already has 2 KPIs for the SMT',
    );
  });

  it('R-KPI-010: the SMT count is scoped to indicator, portfolio and year', async () => {
    const h = build({ smtCount: 1 });
    await h.service.create(
      create({ year: 2027, levelValueId: 15, presentToSmt: true }),
    );
    const count = h.calls.find((c) => /COUNT\(\*\) AS n/.test(c.sql));
    expect(count?.sql).toMatch(
      /portfolio_id = \? AND year = \? AND indicator_element_id = \?/,
    );
    expect(count?.params).toEqual([2, 2027, 31, 0]);
  });

  it('R-KPI-010: SMT No or unset never counts the cap', async () => {
    const h = build({ smtCount: 2 });
    await expect(
      h.service.create(create({ levelValueId: 15, presentToSmt: false })),
    ).resolves.toBeDefined();
    expect(h.calls.some((c) => /COUNT\(\*\) AS n/.test(c.sql))).toBe(false);
  });

  it('R-KPI-011: an unknown or inactive new carnet is 400; a duplicate per role is 400', async () => {
    const unknown = build({ activeCarnets: ['A1'] });
    const a = await errorsOf(
      unknown.service.create(create({ owners: ['A1', 'ZZ'] })),
    );
    expect(a.message.field).toBe('owners');
    const dup = build({ activeCarnets: ['A1'] });
    const b = await errorsOf(
      dup.service.create(create({ custodians: ['A1', 'A1'] })),
    );
    expect(b.message.field).toBe('custodians');
  });

  it('R-KPI-011: the same person may be owner and custodian; positions follow the order', async () => {
    const h = build({ activeCarnets: ['A1', 'B2'] });
    await h.service.create(
      create({ owners: ['B2', 'A1'], custodians: ['A1'] }),
    );
    const people = h.inserts
      .filter((i) => i.entity === InstitutionalKpiYearPerson)
      .map((i) => i.values);
    expect(people[0]).toMatchObject([
      { role: 'OWNER', staff_carnet: 'B2', position: 1 },
      { role: 'OWNER', staff_carnet: 'A1', position: 2 },
    ]);
    expect(people[1]).toMatchObject([
      { role: 'CUSTODIAN', staff_carnet: 'A1', position: 1 },
    ]);
  });

  it('R-KPI-012: a new unit missing from the year structure (or unknown) is 400; a duplicate is 400', async () => {
    const gone = build();
    const a = await errorsOf(
      gone.service.create(
        create({ units: [{ orgUnitId: 800 }, { orgUnitId: 900 }] }),
      ),
    );
    expect((a.message.errors as unknown[]).length).toBe(2);
    expect(gone.orgStructure.resolve).toHaveBeenCalledWith([800, 900], 2026);
    const dup = build();
    const b = await errorsOf(
      dup.service.create(
        create({ units: [{ orgUnitId: 1 }, { orgUnitId: 1 }] }),
      ),
    );
    expect(b.message.field).toBe('units');
  });
});

describe('KpiWriteService.update (K5)', () => {
  it('R-KPI-015 AC.1: a stale version is 409 naming the other user and time, and nothing is written', async () => {
    const h = build({ yearRow: yearRow() });
    const { error, message } = await errorsOf(
      h.service.update(70, update({ rowVersion: 2, statement: 'New' })),
    );
    expect(error).toBeInstanceOf(ConflictException);
    expect(message.description).toMatch(
      /^This KPI was changed by Ana Gil at \d\d:\d\d\. Reload to see their changes\.$/,
    );
    expect(message.changedBy).toBe('Ana Gil');
    expect(h.inserts).toEqual([]);
    expect(h.updates).toEqual([]);
  });

  it('R-KPI-015: the version check runs before validation (a stale invalid body is 409, not 400)', async () => {
    const h = build({ yearRow: yearRow() });
    const { error } = await errorsOf(
      h.service.update(70, update({ rowVersion: 1, unitValueId: 999 })),
    );
    expect(error).toBeInstanceOf(ConflictException);
  });

  it('a missing KPI year is 404', async () => {
    await expect(
      build({ yearRow: null }).service.update(70, update()),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('R-KPI-014 AC.1: an update that changes nothing writes nothing and keeps the version', async () => {
    const h = build({ yearRow: yearRow() });
    const result = await h.service.update(
      70,
      update({
        statement: 'Stored statement',
        targetValue: 12,
        baseline: '10',
      }),
    );
    expect(result).toMatchObject({ changed: false, rowVersion: 3 });
    expect(h.updates).toEqual([]);
    expect(h.inserts).toEqual([]);
    expect(h.deletes).toEqual([]);
  });

  it('R-KPI-014 AC.1: one log entry with only the changed fields; version +1 in the same UPDATE', async () => {
    const h = build({ yearRow: yearRow() });
    const result = await h.service.update(
      70,
      update({ statement: 'New', targetValue: 15 }),
    );
    expect(result).toMatchObject({ changed: true, rowVersion: 4 });
    expect(h.logOf().action).toBe('update');
    expect(h.logOf().changes).toEqual({
      statement: { old: 'Stored statement', new: 'New' },
      targetValue: { old: 12, new: 15 },
    });
    expect(h.updates).toHaveLength(1);
    expect(h.updates[0].set).toMatchObject({
      statement: 'New',
      target_value: '15.0000',
      updated_by: 77,
    });
    expect(typeof h.updates[0].set.row_version).toBe('function');
    expect(
      h.inserts.filter((i) => i.entity === InstitutionalKpiChangeLog),
    ).toHaveLength(1);
  });

  it('R-KPI-014 AC.1: an indicator change is logged as a move (this year only)', async () => {
    const h = build({ yearRow: yearRow() });
    await h.service.update(70, update({ indicatorElementId: 32 }));
    expect(h.logOf().action).toBe('move');
    expect(h.logOf().changes.indicatorElementId).toEqual({ old: 31, new: 32 });
  });

  it('R-KPI-007: moving to an indicator of another portfolio is 400', async () => {
    const h = build({
      yearRow: yearRow(),
      indicator: { portfolio_id: 8, is_indicator: 1 },
    });
    const { message } = await errorsOf(
      h.service.update(70, update({ indicatorElementId: 32 })),
    );
    expect(message.field).toBe('indicatorElementId');
  });

  it('null clears an optional field and an omitted one is untouched', async () => {
    const h = build({
      yearRow: yearRow({ baseline: '10', data_source: 'src' }),
    });
    await h.service.update(70, update({ dataSource: null }));
    expect(h.logOf().changes).toEqual({
      dataSource: { old: 'src', new: null },
    });
  });

  it('R-KPI-010 AC.2: a new SMT Yes is capped; excluding this row from the count', async () => {
    const h = build({ yearRow: yearRow({ present_to_smt: 0 }), smtCount: 2 });
    const { error } = await errorsOf(
      h.service.update(70, update({ presentToSmt: true })),
    );
    expect(error).toBeInstanceOf(ConflictException);
    const count = h.calls.find((c) => /COUNT\(\*\) AS n/.test(c.sql));
    expect(count?.params).toEqual([2, 2026, 31, 70]);
  });

  it('R-KPI-010: an unrelated edit of a KPI already on the SMT is not blocked by the cap', async () => {
    const h = build({ yearRow: yearRow({ present_to_smt: 1 }), smtCount: 2 });
    await expect(
      h.service.update(70, update({ comments: 'note' })),
    ).resolves.toMatchObject({ changed: true });
    expect(h.calls.some((c) => /COUNT\(\*\) AS n/.test(c.sql))).toBe(false);
  });

  it('R-KPI-010: moving an SMT KPI to an indicator that is full is 409', async () => {
    const h = build({ yearRow: yearRow({ present_to_smt: 1 }), smtCount: 2 });
    const { error } = await errorsOf(
      h.service.update(70, update({ indicatorElementId: 32 })),
    );
    expect(error).toBeInstanceOf(ConflictException);
  });

  it('design 5.1 step 4: changing the level of an SMT KPI to Tactical coerces SMT to No and records it', async () => {
    const h = build({ yearRow: yearRow({ present_to_smt: 1 }) });
    await h.service.update(70, update({ levelValueId: 16 }));
    expect(h.logOf().changes).toMatchObject({
      levelValueId: { old: 15, new: 16 },
      presentToSmt: { old: true, new: false },
      coercions: { old: null, new: ['presentToSmt'] },
    });
  });

  it('design 5.1 step 4 (amended): a stored invalid SMT is coerced on any save and logged', async () => {
    const h = build({
      yearRow: yearRow({ present_to_smt: 1, level_value_id: 16 }),
    });
    await h.service.update(70, update({ comments: 'x' }));
    expect(h.logOf().changes).toMatchObject({
      comments: { old: null, new: 'x' },
      presentToSmt: { old: true, new: false },
      coercions: { old: null, new: ['presentToSmt'] },
    });
  });

  it('R-KPI-009: removing units down to one switches BY_UNIT to ORGANIZATION keeping the sum', async () => {
    const h = build({
      yearRow: yearRow({ target_mode: 'BY_UNIT', target_value: '7.0000' }),
      units: [
        { org_unit_id: 1, unit_target: '4.0000' },
        { org_unit_id: 2, unit_target: '3.0000' },
      ],
    });
    await h.service.update(
      70,
      update({ units: [{ orgUnitId: 1, unitTarget: 4 }] }),
    );
    expect(h.logOf().changes).toMatchObject({
      targetMode: { old: 'BY_UNIT', new: 'ORGANIZATION' },
      targetValue: { old: 7, new: 4 },
      coercions: { old: null, new: ['targetMode'] },
    });
    expect(h.updates[0].set).toMatchObject({
      target_mode: 'ORGANIZATION',
      target_value: '4.0000',
    });
    expect(h.deletes.some((d) => d.entity === InstitutionalKpiYearUnit)).toBe(
      true,
    );
  });

  it('R-KPI-011: a stored inactive person is kept; only new carnets are checked', async () => {
    const h = build({
      yearRow: yearRow(),
      people: [{ role: 'OWNER', staff_carnet: 'OLD' }],
      activeCarnets: ['NEW'],
    });
    await h.service.update(70, update({ owners: ['OLD', 'NEW'] }));
    expect(h.logOf().changes.owners).toEqual({
      old: ['OLD'],
      new: ['OLD', 'NEW'],
    });
    const lookup = h.calls.find((c) => /FROM alliance_user_staff/.test(c.sql));
    expect(lookup?.params).toEqual(['NEW']);
  });

  it('R-KPI-011: reordering owners is a change and replaces the rows', async () => {
    const h = build({
      yearRow: yearRow(),
      people: [
        { role: 'OWNER', staff_carnet: 'A' },
        { role: 'OWNER', staff_carnet: 'B' },
      ],
    });
    await h.service.update(70, update({ owners: ['B', 'A'] }));
    expect(h.deletes.some((d) => d.entity === InstitutionalKpiYearPerson)).toBe(
      true,
    );
    expect(h.logOf().changes.owners).toEqual({
      old: ['A', 'B'],
      new: ['B', 'A'],
    });
  });

  it('R-KPI-012: a stored unit that left the structure is kept without a lookup; a new one is checked', async () => {
    const h = build({
      yearRow: yearRow(),
      units: [{ org_unit_id: 800, unit_target: null }],
    });
    await h.service.update(
      70,
      update({ units: [{ orgUnitId: 800 }, { orgUnitId: 5 }] }),
    );
    expect(h.orgStructure.resolve).toHaveBeenCalledWith([5], 2026);
    expect(h.logOf().changes.units).toEqual({ old: [800], new: [800, 5] });
  });

  it('R-KPI-012 AC.2: joint reporting off is 409 while the seam reports shared contributions; allowed at 0', async () => {
    const blocked = build({ yearRow: yearRow({ joint_reporting: 1 }) });
    blocked.registry.register({
      consumerName: 'test',
      countByKpiYearIds: async () => ({
        70: { reports: 0, sharedContributions: 3 },
      }),
    });
    const { error, message } = await errorsOf(
      blocked.service.update(70, update({ jointReporting: false })),
    );
    expect(error).toBeInstanceOf(ConflictException);
    expect(message.description).toBe(
      'This KPI has 3 shared contributions in 2026. Remove them in Report KPIs first.',
    );
    expect(blocked.updates).toEqual([]);

    const free = build({ yearRow: yearRow({ joint_reporting: 1 }) });
    await expect(
      free.service.update(70, update({ jointReporting: false })),
    ).resolves.toMatchObject({ changed: true });
  });

  it('R-KPI-012: turning joint reporting ON never consults the seam', async () => {
    const h = build({ yearRow: yearRow({ joint_reporting: 0 }) });
    const spy = jest.spyOn(h.registry, 'countByKpiYearIds');
    await h.service.update(70, update({ jointReporting: true }));
    expect(spy).not.toHaveBeenCalled();
  });

  it('R-KPI-008: a stored deactivated unit of measure still saves other fields', async () => {
    const h = build({
      yearRow: yearRow({ unit_value_id: 22, target_value: '3.0000' }),
    });
    await expect(
      h.service.update(70, update({ comments: 'ok' })),
    ).resolves.toMatchObject({ changed: true });
  });
});

describe('KpiWriteService.delete (K6, R-KPI-013)', () => {
  const inserted = (h: ReturnType<typeof build>) => h.inserts.length;

  it('locks the portfolio first, writes the snapshot BEFORE the delete and removes only the year row', async () => {
    const h = build({ yearRow: yearRow({ row_version: 3 }) });
    await expect(h.service.delete(70, 3)).resolves.toEqual({
      kpiYearId: 70,
      kpiId: 9,
      code: 'KPI-009',
      year: 2026,
    });
    expect(h.calls[0].sql).toMatch(/FROM portfolios[\s\S]*FOR UPDATE/);
    expect(h.logOf().action).toBe('delete');
    expect(h.deletes).toEqual([
      { entity: InstitutionalKpiYear, where: { id: 70 } },
    ]);
    const logAt = h.manager.insert.mock.invocationCallOrder[0];
    const deleteAt = h.manager.delete.mock.invocationCallOrder[0];
    expect(logAt).toBeLessThan(deleteAt);
  });

  it('the snapshot lists every field as old/new:null, empty ones included', async () => {
    const h = build({
      yearRow: yearRow({
        previous_target: '5.2500',
        readiness: 'Ready',
        legacy_owner_text: 'Old owner',
      }),
      people: [{ role: 'OWNER', staff_carnet: '01906' }],
      units: [{ org_unit_id: 4, unit_target: '2.0000' }],
    });
    await h.service.delete(70, 3);
    const changes = h.logOf().changes;
    expect(Object.keys(changes).sort()).toEqual(
      [
        'code',
        'indicatorElementId',
        'objectiveId',
        'statement',
        'calculationMethod',
        'unitValueId',
        'directionValueId',
        'frequencyValueId',
        'levelValueId',
        'baseline',
        'targetValue',
        'previousTarget',
        'targetMode',
        'presentToSmt',
        'jointReporting',
        'dataSource',
        'evidence',
        'comments',
        'readiness',
        'legacyOwnerText',
        'rowVersion',
        'owners',
        'custodians',
        'units',
        'unitTargets',
      ].sort(),
    );
    expect(changes.owners).toEqual({ old: ['01906'], new: null });
    expect(changes.unitTargets).toEqual({
      old: [{ orgUnitId: 4, unitTarget: 2 }],
      new: null,
    });
    expect(changes.previousTarget).toEqual({ old: 5.25, new: null });
    expect(changes.objectiveId).toEqual({ old: null, new: null });
  });

  it('R-KPI-015: a stale version is 409 and nothing is logged or deleted; an unknown year is 404', async () => {
    const h = build({ yearRow: yearRow({ row_version: 4 }) });
    const { error } = await errorsOf(h.service.delete(70, 3));
    expect(error).toBeInstanceOf(ConflictException);
    expect(inserted(h)).toBe(0);
    expect(h.deletes).toHaveLength(0);
    await expect(build().service.delete(70, 1)).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('R-KPI-013 AC.2: reports > 0 from the seam is 409 with the message; nothing is logged or deleted', async () => {
    const h = build({ yearRow: yearRow() });
    h.registry.register({
      consumerName: 'test',
      countByKpiYearIds: async () => ({
        70: { reports: 2, sharedContributions: 0 },
      }),
    });
    const { error, message } = await errorsOf(h.service.delete(70, 3));
    expect(error).toBeInstanceOf(ConflictException);
    expect(message.description).toBe(
      'Reports exist. Delete is not possible for this year.',
    );
    expect(inserted(h)).toBe(0);
    expect(h.deletes).toHaveLength(0);
  });
});

describe('KpiWriteService.carryForward (K7, R-KPI-016)', () => {
  beforeAll(() => {
    jest
      .spyOn(LoggerUtil.prototype, '_log')
      .mockImplementation(() => undefined);
  });
  afterAll(() => jest.restoreAllMocks());

  const writes = (h: ReturnType<typeof build>) =>
    h.calls.filter((c) => /^\s*INSERT/i.test(c.sql)).length + h.inserts.length;

  it('locks the portfolio first; the last year of the portfolio is 400 and writes nothing', async () => {
    const h = build({ portfolio: { id: 2, start_year: 2026, end_year: 2030 } });
    const { error, message } = await errorsOf(h.service.carryForward(2, 2030));
    expect(error).toBeInstanceOf(BadRequestException);
    expect(message.field).toBe('fromYear');
    expect(h.calls[0].sql).toMatch(/FROM portfolios[\s\S]*FOR UPDATE/);
    expect(writes(h)).toBe(0);
  });

  it('a year outside the portfolio is 400; a year without KPIs is 400', async () => {
    const outside = await errorsOf(build().service.carryForward(2, 2020));
    expect(outside.error).toBeInstanceOf(BadRequestException);
    expect(outside.message.field).toBe('fromYear');
    const h = build({
      yearsByYear: { 2026: 0 },
      objectivesByYear: { 2027: 3 },
    });
    const { error } = await errorsOf(h.service.carryForward(2, 2026));
    expect(error).toBeInstanceOf(BadRequestException);
    expect(writes(h)).toBe(0);
  });

  it('R-KPI-016 scenario Next year objectives missing: 409 with the exact message, zero writes', async () => {
    const h = build({
      yearsByYear: { 2026: 67 },
      objectivesByYear: { 2027: 0 },
    });
    const { error, message } = await errorsOf(h.service.carryForward(2, 2026));
    expect(error).toBeInstanceOf(ConflictException);
    expect(message.description).toBe(
      'Add the 2027 Institutional Objectives first (ODS Admin › Institutional Objectives).',
    );
    expect(writes(h)).toBe(0);
  });

  it('R-KPI-016 AC.1: a target year that already has a KPI year is 409, zero writes; objectives are checked first', async () => {
    const h = build({
      yearsByYear: { 2026: 67, 2027: 1 },
      objectivesByYear: { 2027: 5 },
    });
    const { error } = await errorsOf(h.service.carryForward(2, 2026));
    expect(error).toBeInstanceOf(ConflictException);
    expect(writes(h)).toBe(0);
    const both = build({
      yearsByYear: { 2026: 67, 2027: 1 },
      objectivesByYear: { 2027: 0 },
    });
    const { message } = await errorsOf(both.service.carryForward(2, 2026));
    expect(message.description).toMatch(/Institutional Objectives first/);
  });

  it('the copy is set-based SQL: targets blank, previous target from the source text, objective by code', async () => {
    const h = build({
      yearsByYear: { 2026: 3, 2027: 0 },
      objectivesByYear: { 2027: 2 },
    });
    await expect(h.service.carryForward(2, 2026)).resolves.toMatchObject({
      fromYear: 2026,
      toYear: 2027,
    });
    const copy = h.calls.find((c) =>
      /INSERT INTO institutional_kpi_years/.test(c.sql),
    );
    expect(copy?.sql).toMatch(/NULL, s\.target_value, s\.target_mode/);
    expect(copy?.sql).toMatch(/tobj\.code = sobj\.code/);
    expect(copy?.params).toEqual([2027, 77, 2027, 2, 2026]);
    // The next year's objectives are counted under a shared lock (child 3 deletes IOBs).
    const iobCount = h.calls.find((c) =>
      /FROM institutional_objectives/.test(c.sql),
    );
    expect(iobCount?.sql).toMatch(/FOR SHARE\s*$/);
  });
});

describe('KpiWriteService.setReportingDeadline (R-KPI-017)', () => {
  it('more than 200 characters is 400 before any lock; exactly 200 saves', async () => {
    const h = build();
    const { error, message } = await errorsOf(
      h.service.setReportingDeadline(2, 2026, 'x'.repeat(201)),
    );
    expect(error).toBeInstanceOf(BadRequestException);
    expect(message.field).toBe('reportingDeadline');
    expect(h.calls).toHaveLength(0);
    await expect(
      h.service.setReportingDeadline(2, 2026, 'x'.repeat(200)),
    ).resolves.toMatchObject({ changed: true });
  });

  it('a new text inserts the settings row and one deadline entry without a KPI', async () => {
    const h = build();
    await h.service.setReportingDeadline(2, 2026, '  end of Feb  ');
    expect(h.calls[0].sql).toMatch(/FROM portfolios[\s\S]*FOR UPDATE/);
    const row = h.inserts.find((i) => i.entity === InstitutionalKpiYearSetting);
    expect(row?.values).toMatchObject({
      portfolio_id: 2,
      year: 2026,
      reporting_deadline: 'end of Feb',
    });
    expect(h.logOf()).toMatchObject({
      kpi_id: null,
      action: 'deadline',
      changes: { reportingDeadline: { old: null, new: 'end of Feb' } },
    });
  });

  it('the same text writes nothing; a blank text clears the stored one and logs old/new', async () => {
    const same = build({ deadlineRow: { id: 5, reporting_deadline: 'kept' } });
    await expect(
      same.service.setReportingDeadline(2, 2026, 'kept'),
    ).resolves.toMatchObject({ changed: false });
    expect(same.inserts).toHaveLength(0);
    expect(same.settingUpdates).toHaveLength(0);

    const clear = build({ deadlineRow: { id: 5, reporting_deadline: 'kept' } });
    await expect(
      clear.service.setReportingDeadline(2, 2026, '   '),
    ).resolves.toMatchObject({ changed: true, reportingDeadline: null });
    expect(clear.settingUpdates[0]).toMatchObject({
      where: { id: 5 },
      set: { reporting_deadline: null, updated_by: 77 },
    });
    expect(clear.logOf().changes).toEqual({
      reportingDeadline: { old: 'kept', new: null },
    });
  });

  it('a year outside the portfolio is 400 and nothing is written', async () => {
    const h = build();
    await expect(
      h.service.setReportingDeadline(2, 2040, 'late'),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(h.inserts).toHaveLength(0);
  });
});

// @akili-spec changes/kpi-reporting-year
// ---------------------------------------------------------------------------
// kpi-reporting T-07: publish (K12), back to draft (K13), a Published KPI year
// stays complete (K5) and unit removal consults the report-lookup port.
// ---------------------------------------------------------------------------

/** A KPI year with every completeness item present (objective, owner, custodian, one unit in structure). */
const completeFixture = (
  over: Fixture = {},
  row: Record<string, unknown> = {},
) => ({
  yearRow: yearRow({ objective_id: 4, ...row }),
  people: [
    { role: 'OWNER', staff_carnet: 'C-1' },
    { role: 'CUSTODIAN', staff_carnet: 'C-2' },
  ],
  units: [{ org_unit_id: 3, unit_target: null }],
  ...over,
});

/** Count seam keyed on the KPI-year id: `reports` only for the ids in `byId`, zero for any other. */
const countsKeyedOnId =
  (byId: Record<number, number>) => async (ids: number[]) =>
    Object.fromEntries(
      ids.map((id) => [id, { reports: byId[id] ?? 0, sharedContributions: 0 }]),
    );

const nothingPersisted = (h: ReturnType<typeof build>) => {
  expect(h.updates).toEqual([]);
  expect(h.inserts).toEqual([]);
  expect(h.deletes).toEqual([]);
};

describe('KpiWriteService.publish (K12, R-RPT-001)', () => {
  it('scenario Publish a complete KPI: status becomes PUBLISHED, version +1 in the same UPDATE, one publish log entry', async () => {
    const h = build(completeFixture());
    const result = await h.service.publish(70, 3);
    expect(result).toEqual({
      kpiYearId: 70,
      kpiId: 9,
      code: 'KPI-009',
      rowVersion: 4,
      changed: true,
    });
    expect(h.updates).toHaveLength(1);
    expect(h.updates[0].set).toMatchObject({
      status: 'PUBLISHED',
      updated_by: 77,
    });
    expect(typeof h.updates[0].set.row_version).toBe('function');
    expect(h.logs()).toHaveLength(1);
    expect(h.logOf()).toEqual(
      expect.objectContaining({
        action: 'publish',
        changes: { status: { old: 'DRAFT', new: 'PUBLISHED' } },
      }),
    );
  });

  it('lock order is portfolio first, then the KPI-year row (never the reverse)', async () => {
    const h = build(completeFixture());
    await h.service.publish(70, 3);
    const locks = h.calls.filter((c) => /FOR UPDATE/.test(c.sql));
    expect(locks[0].sql).toMatch(/FROM portfolios/);
    expect(locks[1].sql).toMatch(/FROM institutional_kpi_years WHERE id = \?/);
  });

  it('scenario Publish: refused with 409 listing the items when any is missing, even though the request carries nothing else', async () => {
    const h = build({
      yearRow: yearRow({ objective_id: null, baseline: null }),
      people: [],
      units: [],
    });
    const { error, message } = await errorsOf(h.service.publish(70, 3));
    expect(error).toBeInstanceOf(ConflictException);
    expect(message.missing).toEqual([
      'objective',
      'baseline',
      'KPI owner',
      'KPI custodian',
      'contributing unit',
    ]);
    expect(message.description).toBe(
      'KPI-009 cannot be published for 2026: it is missing objective, baseline, KPI owner, KPI custodian, contributing unit.',
    );
    nothingPersisted(h);
  });

  it('a contributing unit outside the year structure is listed by its last known name and blocks publication', async () => {
    const h = build(
      completeFixture({
        units: [{ org_unit_id: 4, unit_target: null }],
        yearView: [1, 2, 3],
        unitNames: [{ id: 4, code: 'U4', name: 'Old unit' }],
      }),
    );
    const { message } = await errorsOf(h.service.publish(70, 3));
    expect(message.missing).toEqual(['Old unit (not in the 2026 structure)']);
    nothingPersisted(h);
  });

  it('a stale version is 409 naming the other user, before any completeness check', async () => {
    const h = build({ yearRow: yearRow({ objective_id: null }) });
    const { message } = await errorsOf(h.service.publish(70, 2));
    expect(message.field).toBe('rowVersion');
    nothingPersisted(h);
  });

  it('an already published KPI year is 409; an unknown one is 404', async () => {
    const h = build(completeFixture({}, { status: 'PUBLISHED' }));
    const { error, message } = await errorsOf(h.service.publish(70, 3));
    expect(error).toBeInstanceOf(ConflictException);
    expect(message.rule).toBe('already_published');
    nothingPersisted(h);
    await expect(
      build({ yearRow: null }).service.publish(70, 3),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('a year before the reporting year cannot be published (R-KRY-004)', async () => {
    const h = build(completeFixture({ reportingYear: 2027 }));
    const { message } = await errorsOf(h.service.publish(70, 3));
    expect(message.rule).toBe('year_read_only');
    nothingPersisted(h);
  });
});

describe('KpiWriteService.unpublish (K13, R-RPT-001)', () => {
  const published = (row: Record<string, unknown> = {}) =>
    completeFixture({}, { status: 'PUBLISHED', ...row });

  it('with no report: status becomes DRAFT, version +1, one unpublish log entry', async () => {
    const h = build(published());
    h.registry.register({
      consumerName: 'test',
      countByKpiYearIds: countsKeyedOnId({ 70: 0 }),
    });
    const result = await h.service.unpublish(70, 3);
    expect(result).toMatchObject({ rowVersion: 4, changed: true });
    expect(h.updates[0].set).toMatchObject({ status: 'DRAFT', updated_by: 77 });
    expect(h.logOf()).toEqual(
      expect.objectContaining({
        action: 'unpublish',
        changes: { status: { old: 'PUBLISHED', new: 'DRAFT' } },
      }),
    );
  });

  it('scenario Unpublish with reports: one report is 409 "1 report exists…", and the status and every row stay', async () => {
    const h = build(published());
    h.registry.register({
      consumerName: 'test',
      countByKpiYearIds: countsKeyedOnId({ 70: 1 }),
    });
    const { error, message } = await errorsOf(h.service.unpublish(70, 3));
    expect(error).toBeInstanceOf(ConflictException);
    expect(message.description).toBe(
      '1 report exists for this KPI in 2026. Back to draft is only possible when no unit has a Draft or Submitted report.',
    );
    expect(message.reports).toBe(1);
    nothingPersisted(h);
  });

  it('several reports are named by count', async () => {
    const h = build(published());
    h.registry.register({
      consumerName: 'test',
      countByKpiYearIds: countsKeyedOnId({ 70: 3 }),
    });
    const { message } = await errorsOf(h.service.unpublish(70, 3));
    expect(message.description).toMatch(
      /^3 reports exist for this KPI in 2026\./,
    );
  });

  it('the stub counts the target id only: another KPI year with a report does not block this one, and this one still does', async () => {
    const counts = countsKeyedOnId({ 70: 1 });
    const other = build(published({ id: 71 }));
    other.registry.register({
      consumerName: 'test',
      countByKpiYearIds: counts,
    });
    await expect(other.service.unpublish(71, 3)).resolves.toMatchObject({
      kpiYearId: 71,
      changed: true,
    });
    const target = build(published());
    target.registry.register({
      consumerName: 'test',
      countByKpiYearIds: counts,
    });
    await expect(target.service.unpublish(70, 3)).rejects.toBeInstanceOf(
      ConflictException,
    );
  });

  it('asks the seam for exactly this KPI year', async () => {
    const h = build(published());
    const seen: number[][] = [];
    h.registry.register({
      consumerName: 'test',
      countByKpiYearIds: async (ids) => {
        seen.push(ids);
        return countsKeyedOnId({})(ids);
      },
    });
    await h.service.unpublish(70, 3);
    expect(seen).toEqual([[70]]);
  });

  it('with no provider registered the seam reads zeros and it succeeds', async () => {
    const h = build(published());
    await expect(h.service.unpublish(70, 3)).resolves.toMatchObject({
      changed: true,
    });
  });

  it('a draft KPI year is 409 "not published"; a stale version is 409; an unknown one is 404', async () => {
    const draft = build(completeFixture());
    const { message } = await errorsOf(draft.service.unpublish(70, 3));
    expect(message.rule).toBe('not_published');
    nothingPersisted(draft);
    const stale = build(published());
    const { message: stale409 } = await errorsOf(
      stale.service.unpublish(70, 2),
    );
    expect(stale409.field).toBe('rowVersion');
    await expect(
      build({ yearRow: null }).service.unpublish(70, 3),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('lock order is portfolio first, then the KPI-year row', async () => {
    const h = build(published());
    await h.service.unpublish(70, 3);
    const locks = h.calls.filter((c) => /FOR UPDATE/.test(c.sql));
    expect(locks[0].sql).toMatch(/FROM portfolios/);
    expect(locks[1].sql).toMatch(/FROM institutional_kpi_years WHERE id = \?/);
  });
});

describe('KpiWriteService.update (K5) on a Published KPI year (R-RPT-001 AC.3)', () => {
  it('an edit that leaves it incomplete is 409 listing the items, and nothing is saved', async () => {
    const h = build(completeFixture({}, { status: 'PUBLISHED' }));
    const { error, message } = await errorsOf(
      h.service.update(70, update({ baseline: null })),
    );
    expect(error).toBeInstanceOf(ConflictException);
    expect(message.missing).toEqual(['baseline']);
    expect(message.rule).toBe('published_incomplete');
    nothingPersisted(h);
  });

  it('an edit that keeps it complete saves and the KPI year stays Published (the status is never written)', async () => {
    const h = build(completeFixture({}, { status: 'PUBLISHED' }));
    await expect(
      h.service.update(70, update({ baseline: '20' })),
    ).resolves.toMatchObject({ changed: true });
    expect(h.updates[0].set).not.toHaveProperty('status');
  });

  it('the same edit on a Draft KPI year saves: only Published ones must stay complete', async () => {
    const h = build(completeFixture());
    await expect(
      h.service.update(70, update({ baseline: null })),
    ).resolves.toMatchObject({ changed: true });
  });

  it('a request that changes nothing is not refused', async () => {
    const h = build(completeFixture({}, { status: 'PUBLISHED' }));
    await expect(h.service.update(70, update())).resolves.toMatchObject({
      changed: false,
    });
  });

  it('judges the NEW state: an edit that completes an incomplete Published KPI year passes', async () => {
    const h = build(
      completeFixture({}, { status: 'PUBLISHED', objective_id: null }),
    );
    await expect(
      h.service.update(70, update({ objectiveId: 4 })),
    ).resolves.toMatchObject({ changed: true });
  });
});

describe('KpiWriteService.update (K5) unit removal and the report lookup (R-RPT-016)', () => {
  const twoUnits = (over: Fixture = {}, row: Record<string, unknown> = {}) =>
    completeFixture(
      {
        units: [
          { org_unit_id: 3, unit_target: null },
          { org_unit_id: 4, unit_target: null },
        ],
        ...over,
      },
      row,
    );
  /** Keyed on the KPI-year id AND the unit: a report exists only for unit 4 of KPI year 70. */
  const reportOf = (status: 'DRAFT' | 'SUBMITTED') => ({
    consumerName: 'test',
    findByKpiYearUnits: async (kpiYearId: number, orgUnitIds: number[]) =>
      kpiYearId === 70 && orgUnitIds.includes(4)
        ? [{ orgUnitId: 4, status }]
        : [],
  });

  it.each([
    ['DRAFT', 'Draft'],
    ['SUBMITTED', 'Submitted'],
  ] as const)(
    'removing a unit with a %s report is 409 naming the unit and the status; nothing is saved',
    async (status, label) => {
      const h = build(twoUnits());
      h.lookup.register(reportOf(status));
      const { error, message } = await errorsOf(
        h.service.update(70, update({ units: [{ orgUnitId: 3 }] })),
      );
      expect(error).toBeInstanceOf(ConflictException);
      expect(message.description).toBe(
        `Unit 4 has a ${label} report for this KPI in 2026. A unit with a report cannot be removed from the KPI.`,
      );
      expect(message.units).toEqual([{ orgUnitId: 4, name: 'Unit 4', status }]);
      nothingPersisted(h);
    },
  );

  it('asks the lookup about exactly the removed units of this KPI year', async () => {
    const h = build(twoUnits());
    const seen: Array<[number, number[]]> = [];
    h.lookup.register({
      consumerName: 'test',
      findByKpiYearUnits: async (id, units) => {
        seen.push([id, units]);
        return [];
      },
    });
    await h.service.update(70, update({ units: [{ orgUnitId: 3 }] }));
    expect(seen).toEqual([[70, [4]]]);
  });

  it('a removed unit with no report (Not started) is removable', async () => {
    const h = build(twoUnits());
    h.lookup.register(reportOf('DRAFT'));
    // unit 3 is removed: the stub holds a report only for unit 4
    await expect(
      h.service.update(70, update({ units: [{ orgUnitId: 4 }] })),
    ).resolves.toMatchObject({ changed: true });
  });

  it('with no provider registered the lookup is empty and the removal saves', async () => {
    const h = build(twoUnits());
    await expect(
      h.service.update(70, update({ units: [{ orgUnitId: 3 }] })),
    ).resolves.toMatchObject({ changed: true });
  });

  it('adding a unit or leaving the units alone never consults the lookup', async () => {
    const h = build(twoUnits());
    const spy = jest.fn(async () => []);
    h.lookup.register({ consumerName: 'test', findByKpiYearUnits: spy });
    await h.service.update(
      70,
      update({ units: [{ orgUnitId: 3 }, { orgUnitId: 4 }, { orgUnitId: 5 }] }),
    );
    await h.service.update(70, update({ comments: 'note' }));
    expect(spy).not.toHaveBeenCalled();
  });

  it('applies whatever the status: a Draft KPI year with a report on a removed unit is refused too', async () => {
    const h = build(twoUnits({}, { status: 'DRAFT' }));
    h.lookup.register(reportOf('DRAFT'));
    await expect(
      h.service.update(70, update({ units: [{ orgUnitId: 3 }] })),
    ).rejects.toBeInstanceOf(ConflictException);
  });
});

describe('KpiWriteService year lock (R-KRY-004)', () => {
  const RY = 2027;
  const readOnly = async (
    promise: Promise<unknown>,
    year: number,
    ry: number,
  ) => {
    const { error, message } = await errorsOf(promise);
    expect(error).toBeInstanceOf(ConflictException);
    expect(message).toEqual({
      description: `${year} is read-only: years before the reporting year (${ry}) cannot be changed.`,
      rule: 'year_read_only',
      year,
      reportingYear: ry,
    });
  };
  const nothingWritten = (h: ReturnType<typeof build>) => {
    expect(h.inserts).toEqual([]);
    expect(h.updates).toEqual([]);
    expect(h.deletes).toEqual([]);
    expect(h.settingUpdates).toEqual([]);
    expect(h.calls.filter((c) => /^\s*INSERT/i.test(c.sql))).toEqual([]);
  };
  const carry = {
    yearsByYear: { 2026: 3, 2027: 0, 2028: 0 } as Record<number, number>,
    objectivesByYear: { 2027: 2, 2028: 2 } as Record<number, number>,
  };

  describe('create (dto.year)', () => {
    it('2026 at RY 2027 is 409 and nothing is written', async () => {
      const h = build({ reportingYear: RY });
      await readOnly(h.service.create(create({ year: 2026 })), 2026, RY);
      nothingWritten(h);
    });
    it.each([2027, 2028])('%i at RY 2027 passes', async (year) => {
      const h = build({ reportingYear: RY });
      await expect(h.service.create(create({ year }))).resolves.toMatchObject({
        changed: true,
      });
    });
    it('RY unset passes for 2026', async () => {
      const h = build({ reportingYear: null });
      await expect(h.service.create(create())).resolves.toMatchObject({
        changed: true,
      });
    });
  });

  describe('update (stored year, before the version check)', () => {
    it('a 2026 row at RY 2027 is 409, nothing changed, no change-log', async () => {
      const h = build({ reportingYear: RY, yearRow: yearRow({ year: 2026 }) });
      await readOnly(
        h.service.update(70, update({ statement: 'New' })),
        2026,
        RY,
      );
      nothingWritten(h);
    });
    it('a STALE version in 2026 reports year_read_only, not a version conflict (D-KRY-3)', async () => {
      const h = build({ reportingYear: RY, yearRow: yearRow({ year: 2026 }) });
      await readOnly(
        h.service.update(70, update({ rowVersion: 1, statement: 'New' })),
        2026,
        RY,
      );
      nothingWritten(h);
    });
    it.each([2027, 2028])('a %i row at RY 2027 passes', async (year) => {
      const h = build({ reportingYear: RY, yearRow: yearRow({ year }) });
      await expect(
        h.service.update(70, update({ statement: 'New' })),
      ).resolves.toMatchObject({ changed: true });
    });
    it('RY unset passes for a 2026 row', async () => {
      const h = build({
        reportingYear: null,
        yearRow: yearRow({ year: 2026 }),
      });
      await expect(
        h.service.update(70, update({ statement: 'New' })),
      ).resolves.toMatchObject({ changed: true });
    });
    it('a missing row stays 404 (the row must exist to know its year)', async () => {
      await expect(
        build({ reportingYear: RY, yearRow: null }).service.update(
          70,
          update(),
        ),
      ).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('delete (stored year, before the version check)', () => {
    it('a 2026 row at RY 2027 is 409 and nothing is deleted or logged', async () => {
      const h = build({ reportingYear: RY, yearRow: yearRow({ year: 2026 }) });
      await readOnly(h.service.delete(70, 3), 2026, RY);
      nothingWritten(h);
    });
    it('a STALE version in 2026 reports year_read_only, not a version conflict', async () => {
      const h = build({ reportingYear: RY, yearRow: yearRow({ year: 2026 }) });
      await readOnly(h.service.delete(70, 1), 2026, RY);
      nothingWritten(h);
    });
    it.each([2027, 2028])('a %i row at RY 2027 passes', async (year) => {
      const h = build({ reportingYear: RY, yearRow: yearRow({ year }) });
      await expect(h.service.delete(70, 3)).resolves.toMatchObject({ year });
    });
    it('RY unset passes for a 2026 row', async () => {
      const h = build({
        reportingYear: null,
        yearRow: yearRow({ year: 2026 }),
      });
      await expect(h.service.delete(70, 3)).resolves.toMatchObject({
        year: 2026,
      });
    });
  });

  describe('carryForward (target fromYear + 1, D-KRY-4)', () => {
    it('from 2026 at RY 2027 passes: the source year is read, never locked', async () => {
      const h = build({ reportingYear: RY, ...carry });
      await expect(h.service.carryForward(2, 2026)).resolves.toMatchObject({
        fromYear: 2026,
        toYear: 2027,
      });
    });
    it('from 2026 at RY 2028 is 409 for 2027 and the no-KPIs / IOB / empty-target checks are never reached', async () => {
      const h = build({ reportingYear: 2028, ...carry });
      await readOnly(h.service.carryForward(2, 2026), 2027, 2028);
      expect(
        h.calls.filter(
          (c) =>
            /FROM institutional_objectives/.test(c.sql) ||
            /FROM institutional_kpi_years/.test(c.sql),
        ),
      ).toEqual([]);
      nothingWritten(h);
    });
    it('from 2027 at RY 2027 (target 2028) passes; RY unset passes', async () => {
      await expect(
        build({ reportingYear: RY, ...carry }).service.carryForward(2, 2027),
      ).rejects.toBeInstanceOf(BadRequestException); // 2027 has 0 KPIs: guard passed, existing check reached
      const h = build({ reportingYear: null, ...carry });
      await expect(h.service.carryForward(2, 2026)).resolves.toMatchObject({
        toYear: 2027,
      });
    });
  });

  describe('setReportingDeadline (year)', () => {
    it('2026 at RY 2027 is 409 and nothing is written', async () => {
      const h = build({ reportingYear: RY });
      await readOnly(h.service.setReportingDeadline(2, 2026, 'late'), 2026, RY);
      nothingWritten(h);
    });
    it.each([2027, 2028])('%i at RY 2027 passes', async (year) => {
      const h = build({ reportingYear: RY });
      await expect(
        h.service.setReportingDeadline(2, year, 'ok'),
      ).resolves.toMatchObject({ changed: true });
    });
    it('RY unset passes for 2026', async () => {
      const h = build({ reportingYear: null });
      await expect(
        h.service.setReportingDeadline(2, 2026, 'ok'),
      ).resolves.toMatchObject({ changed: true });
    });
    it('a too-long text in 2026 is still 400 (the length check runs before the guard)', async () => {
      const h = build({ reportingYear: RY });
      await expect(
        h.service.setReportingDeadline(2, 2026, 'x'.repeat(201)),
      ).rejects.toBeInstanceOf(BadRequestException);
    });
  });

  describe('resolver failure (D-KRY-8) and role blindness', () => {
    const boom = new Error('db down');
    const paths: Array<
      [string, (h: ReturnType<typeof build>) => Promise<unknown>]
    > = [
      ['create', (h) => h.service.create(create({ year: 2027 }))],
      ['update', (h) => h.service.update(70, update({ statement: 'New' }))],
      ['delete', (h) => h.service.delete(70, 3)],
      ['carryForward', (h) => h.service.carryForward(2, 2026)],
      [
        'setReportingDeadline',
        (h) => h.service.setReportingDeadline(2, 2027, 'ok'),
      ],
    ];
    it.each(paths)(
      '%s rejects with the resolver error and persists nothing',
      async (_n, run) => {
        const h = build({
          resolverError: boom,
          yearRow: yearRow({ year: 2027 }),
          ...carry,
        });
        await expect(run(h)).rejects.toBe(boom);
        nothingWritten(h);
      },
    );
    const roleBlind: Array<
      [string, (h: ReturnType<typeof build>) => Promise<unknown>, number]
    > = [
      ['create', (h) => h.service.create(create({ year: 2026 })), 2026],
      [
        'update',
        (h) => h.service.update(70, update({ statement: 'New' })),
        2026,
      ],
      ['delete', (h) => h.service.delete(70, 3), 2026],
      ['carryForward', (h) => h.service.carryForward(2, 2025), 2026],
      [
        'setReportingDeadline',
        (h) => h.service.setReportingDeadline(2, 2026, 'late'),
        2026,
      ],
    ];
    it.each(roleBlind)(
      '%s: a System Admin gets the same 409',
      async (_n, run, year) => {
        const h = build({
          reportingYear: RY,
          roles: [SecRolesEnum.SYSTEM_ADMIN],
          portfolio: { id: 2, start_year: 2025, end_year: 2030 },
          yearRow: yearRow({ year: 2026 }),
          yearsByYear: { 2025: 3 },
          objectivesByYear: { 2026: 2 },
        });
        await readOnly(run(h), year, RY);
        nothingWritten(h);
      },
    );
  });
});
