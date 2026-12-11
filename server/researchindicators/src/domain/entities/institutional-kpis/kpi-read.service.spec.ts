// @akili-spec institutional-performance/institutional-indicators
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { buildCards, KpiReadService } from './kpi-read.service';
import { KpiListRow } from './kpi-read.types';
import { KpiReportCountRegistry } from './kpi-report-count.registry';
import { KpiRulesService } from './kpi-rules.service';

/**
 * K0, K1, K2, K3, K8, K10, K11 over a scripted `DataSource`. What this file
 * cannot reach (KZ-001, KZ-017): the real SQL. The no-N+1 round-trip count,
 * the year isolation and the "deleted KPI stays in the history" property are
 * asserted on real rows in
 * `test/institutional-kpis-read.integration-spec.ts`.
 *
 * Fixture of the 30-row year (counts derived by hand, not by the code):
 *  - indicators 31, 32, 33 get rows i % 3 = 1, 2, 0; indicator 34 has none
 *    (4 indicators in the portfolio, 30 is an area).
 *  - present_to_smt: 1 for i = 1, 2; 0 for 3..20; NULL for 21..30.
 *  - objective set for even i; baseline TBD when i % 3 = 0; target missing
 *    for i > 25; owner and custodian only for i <= 15; one unit each, and
 *    row 30's unit (999) is not in the year's structure.
 *  - missing items: objective 15 + baseline 10 + target 5 + smt 10 +
 *    owner 15 + custodian 15 + unit outside structure 1 = 71, in 25 rows
 *    (the complete rows are 2, 4, 8, 10, 14).
 */

const YEAR = 2026;

interface Fx {
  portfolio?: { id: number; start_year: number; end_year: number } | null;
  yearRows?: Array<Record<string, unknown>>;
  people?: Array<Record<string, unknown>>;
  units?: Array<Record<string, unknown>>;
  elements?: Array<Record<string, unknown>>;
  history?: Array<Record<string, unknown>>;
  objectives?: Array<Record<string, unknown>>;
  staff?: Array<Record<string, unknown>>;
  deadline?: string | null;
  inStructure?: number[];
  counts?: Array<{ year: number; n: number }>;
  nextNumber?: number;
  /** Value the reporting-year resolver yields; default null (unset). */
  reportingYear?: number | null;
  /** Makes the resolver reject (D-KRY-8). */
  resolverError?: Error;
}

const ELEMENTS = [
  {
    id: 29,
    parent_id: null,
    code: '1',
    name: 'Area one',
    is_indicator_level: 0,
  },
  {
    id: 30,
    parent_id: 29,
    code: '1.1',
    name: 'Dimension',
    is_indicator_level: 0,
  },
  {
    id: 31,
    parent_id: 30,
    code: '1.1.1',
    name: 'Ind A',
    is_indicator_level: 1,
  },
  {
    id: 32,
    parent_id: 30,
    code: '1.1.2',
    name: 'Ind B',
    is_indicator_level: 1,
  },
  {
    id: 33,
    parent_id: 30,
    code: '1.1.3',
    name: 'Ind C',
    is_indicator_level: 1,
  },
  {
    id: 34,
    parent_id: 30,
    code: '1.1.4',
    name: 'Ind D',
    is_indicator_level: 1,
  },
];

const yearRow = (i: number, over: Record<string, unknown> = {}) => ({
  id: 100 + i,
  kpi_id: 500 + i,
  portfolio_id: 2,
  year: YEAR,
  indicator_element_id: 31 + (i % 3 === 0 ? 2 : i % 3 === 1 ? 0 : 1),
  objective_id: i % 2 === 0 ? 7 : null,
  statement: `Statement ${i}`,
  calculation_method: null,
  unit_value_id: 2,
  direction_value_id: 8,
  frequency_value_id: 14,
  level_value_id: 15,
  baseline: i % 3 === 0 ? 'TBD' : '10',
  target_value: i > 25 ? null : '12.0000',
  previous_target: null,
  target_mode: 'ORGANIZATION',
  present_to_smt: i <= 2 ? 1 : i <= 20 ? 0 : null,
  joint_reporting: 0,
  status: 'DRAFT',
  data_source: null,
  evidence: null,
  comments: null,
  readiness: null,
  legacy_owner_text: null,
  row_version: 1,
  created_at: new Date('2026-03-01T10:00:00Z'),
  updated_at: new Date('2026-03-02T10:05:00Z'),
  code: `KPI-${String(i).padStart(3, '0')}`,
  number: i,
  objective_code: i % 2 === 0 ? 'IOB-1' : null,
  objective_statement: i % 2 === 0 ? 'Objective one' : null,
  updated_by_name: 'Ana Pérez',
  ...over,
});

const year30 = (): Fx => {
  const nums = Array.from({ length: 30 }, (_, k) => k + 1);
  return {
    yearRows: nums.map((i) => yearRow(i)),
    people: nums
      .filter((i) => i <= 15)
      .flatMap((i) =>
        ['OWNER', 'CUSTODIAN'].map((role) => ({
          kpi_year_id: 100 + i,
          role,
          staff_carnet: 'C1',
          first_name: 'Luz',
          last_name: 'Mora',
          email: 'luz@x.org',
          is_active: 1,
        })),
      ),
    units: nums.map((i) => ({
      kpi_year_id: 100 + i,
      org_unit_id: i === 30 ? 999 : 1,
      unit_target: null,
    })),
    inStructure: [1],
  };
};

const VALUES = [
  { id: 2, code: 'U2', value: 'Count' },
  { id: 8, code: 'D8', value: 'Increase' },
  { id: 14, code: 'F14', value: 'Annual' },
  { id: 15, code: 'L15', value: 'Strategic' },
];
const META = new Map<
  number,
  {
    listKey: string;
    isActive: boolean;
    metadata: Record<string, boolean | number | string | null>;
  }
>([
  [
    2,
    {
      listKey: 'kpi.unit_of_measure',
      isActive: true,
      metadata: { value_type: 'integer' },
    },
  ],
  [8, { listKey: 'kpi.direction', isActive: true, metadata: {} }],
  [14, { listKey: 'kpi.measurement_frequency', isActive: true, metadata: {} }],
  [
    15,
    { listKey: 'kpi.level', isActive: true, metadata: { allows_smt: true } },
  ],
]);

const build = (fx: Fx = {}) => {
  const queries: Array<{ sql: string; params: unknown[] }> = [];
  const portfolio =
    fx.portfolio === undefined
      ? { id: 2, start_year: 2026, end_year: 2028 }
      : fx.portfolio;
  const dataSource = {
    query: jest.fn(async (sql: string, params: unknown[] = []) => {
      queries.push({ sql, params });
      if (/FROM portfolios/.test(sql)) return portfolio ? [portfolio] : [];
      if (/GROUP BY year/.test(sql)) return fx.counts ?? [];
      if (/MAX\(number\)/.test(sql))
        return [{ next_number: fx.nextNumber ?? 1 }];
      if (
        /FROM institutional_kpi_years y\s+JOIN institutional_kpis k/.test(sql)
      )
        return fx.yearRows ?? [];
      if (/FROM institutional_kpi_year_people/.test(sql))
        return fx.people ?? [];
      if (/FROM institutional_kpi_year_units/.test(sql)) return fx.units ?? [];
      if (/FROM framework_elements/.test(sql)) return fx.elements ?? ELEMENTS;
      if (/FROM control_list_values/.test(sql)) return VALUES;
      if (/FROM institutional_objectives/.test(sql))
        return (
          fx.objectives ?? [{ id: 1, code: 'IOB-1', statement: 'Obj one' }]
        );
      if (/FROM alliance_user_staff/.test(sql))
        return (
          fx.staff ?? [
            { carnet: 'C1', first_name: 'Luz', last_name: 'Mora' },
            { carnet: 'C2', first_name: 'Ana', last_name: null },
          ]
        );
      if (/FROM org_units u/.test(sql))
        return [{ id: 999, code: 'ORG-999', name: 'Old unit', acronym: 'OU' }];
      if (/FROM institutional_kpi_change_log/.test(sql))
        return fx.history ?? [];
      if (/FROM institutional_kpi_year_settings/.test(sql))
        return fx.deadline === undefined || fx.deadline === null
          ? []
          : [{ reporting_deadline: fx.deadline }];
      throw new Error(`unscripted SQL: ${sql}`);
    }),
  };
  const controlLists = {
    forValueIds: jest.fn(async (ids: number[]) => {
      const out = new Map<number, unknown>();
      ids.forEach((id) => META.has(id) && out.set(id, META.get(id)));
      return out;
    }),
  };
  const orgStructure = {
    getYearView: jest.fn(async () =>
      (fx.inStructure ?? []).map((id) => ({
        id,
        code: `ORG-${id}`,
        version: {
          name: `Unit ${id}`,
          acronym: `U${id}`,
          levelName: 'Department',
          levelCode: 'L2',
          parentId: null,
        },
      })),
    ),
  };
  const resolver = {
    resolve: jest.fn(async () => {
      if (fx.resolverError) throw fx.resolverError;
      return fx.reportingYear ?? null;
    }),
  };
  const registry = new KpiReportCountRegistry();
  const service = new KpiReadService(
    dataSource as never,
    new KpiRulesService(),
    controlLists as never,
    orgStructure as never,
    registry,
    resolver as never,
  );
  return { service, dataSource, queries, orgStructure, registry, resolver };
};

describe('KpiReadService K1 (list, cards, completeness)', () => {
  it('computes the cards over every row of the year (30 rows)', async () => {
    const { service } = build(year30());

    const list = await service.getYearList(2, YEAR);

    expect(list.rows).toHaveLength(30);
    expect(list.cards).toEqual({
      kpisDefined: {
        count: 30,
        indicatorsWithKpis: 3,
        indicatorsWithoutKpis: 1,
      },
      kpisToSmt: { count: 2, indicatorsWithKpisNoneSelected: 1 },
      requiredDataMissing: { itemCount: 71, kpisAffected: 25 },
    });
    expect(
      list.indicatorSmt.sort((a, b) => a.indicatorId - b.indicatorId),
    ).toEqual([
      { indicatorId: 31, smtCount: 1 },
      { indicatorId: 32, smtCount: 1 },
      { indicatorId: 33, smtCount: 0 },
    ]);
  });

  it('lists the missing items of a row in the order of R-KPI-006, with labels', async () => {
    const fx = year30();
    const { service } = build(fx);

    const { rows } = await service.getYearList(2, YEAR);
    const byCode = (code: string) => rows.find((r) => r.code === code);

    expect(byCode('KPI-003').completeness).toEqual(['objective', 'baseline']);
    expect(byCode('KPI-030').completeness).toEqual([
      'baseline',
      '2026 target',
      'KPI owner',
      'KPI custodian',
      'To present to SMT',
      'Old unit (not in the 2026 structure)',
    ]);
    expect(byCode('KPI-002').completeness).toEqual([]);
  });

  it('counts a unit-target item once, whatever the number of units (T-06 amendment)', async () => {
    const { service } = build({
      yearRows: [
        yearRow(1, {
          target_mode: 'BY_UNIT',
          target_value: '7.0000',
          objective_id: 7,
        }),
      ],
      people: [],
      units: [1, 2, 3].map((id) => ({
        kpi_year_id: 101,
        org_unit_id: id,
        unit_target: id === 1 ? '7.0000' : null,
      })),
      inStructure: [1, 2, 3],
    });

    const { rows } = await service.getYearList(2, YEAR);

    expect(rows[0].completeness).toContain('Target missing for 2 unit(s)');
    expect(
      rows[0].completeness.filter((l) => l.startsWith('Target missing')),
    ).toHaveLength(1);
  });

  it('returns rows sorted by indicator code (natural) then KPI number', async () => {
    const { service } = build({
      elements: [
        ...ELEMENTS,
        {
          id: 35,
          parent_id: 30,
          code: '1.1.10',
          name: 'Ind E',
          is_indicator_level: 1,
        },
      ],
      yearRows: [
        yearRow(3, { indicator_element_id: 35 }),
        yearRow(2, { indicator_element_id: 32 }),
        yearRow(1, { indicator_element_id: 32 }),
      ],
      people: [],
      units: [],
    });

    const { rows } = await service.getYearList(2, YEAR);

    expect(rows.map((r) => r.code)).toEqual(['KPI-001', 'KPI-002', 'KPI-003']);
  });

  it('returns the deadline, and null when none is saved', async () => {
    const withDeadline = build({ ...year30(), deadline: 'Jan 31' });
    const without = build({ ...year30() });

    await expect(
      withDeadline.service.getYearList(2, YEAR),
    ).resolves.toMatchObject({ deadline: 'Jan 31' });
    await expect(without.service.getYearList(2, YEAR)).resolves.toMatchObject({
      deadline: null,
    });
  });

  it('returns an empty year with zero cards and every indicator without KPIs', async () => {
    const { service } = build({ yearRows: [] });

    const list = await service.getYearList(2, 2027);

    expect(list.rows).toEqual([]);
    expect(list.cards.kpisDefined).toEqual({
      count: 0,
      indicatorsWithKpis: 0,
      indicatorsWithoutKpis: 4,
    });
    expect(list.indicatorSmt).toEqual([]);
  });

  it('issues the same number of queries for 3 rows and for 30 (no N+1)', async () => {
    const small = build({
      ...year30(),
      yearRows: year30().yearRows.slice(0, 3),
    });
    const large = build(year30());

    await small.service.getYearList(2, YEAR);
    await large.service.getYearList(2, YEAR);

    expect(small.queries.length).toBe(large.queries.length);
  });

  it('rejects an unknown portfolio (404) and a year outside its range (400)', async () => {
    const missing = build({ portfolio: null });
    const range = build({});

    await expect(missing.service.getYearList(9, YEAR)).rejects.toBeInstanceOf(
      NotFoundException,
    );
    await expect(range.service.getYearList(2, 2031)).rejects.toBeInstanceOf(
      BadRequestException,
    );
    await expect(range.service.getYearList(2, 2025)).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });
});

describe('KpiReadService status (kpi-reporting T-07, R-RPT-001 / R-RPT-003)', () => {
  /** Rows 1-10 are Published, the rest Draft: the shape of the seeded year after a first publication. */
  const withStatus = (): Fx => {
    const fx = year30();
    return {
      ...fx,
      yearRows: fx.yearRows.map((row, k) =>
        k < 10 ? { ...row, status: 'PUBLISHED' } : row,
      ),
    };
  };

  it('K1 rows carry the status as stored', async () => {
    const { service } = build(withStatus());
    const { rows } = await service.getYearList(2, YEAR);
    expect(rows.filter((r) => r.status === 'PUBLISHED')).toHaveLength(10);
    expect(rows.filter((r) => r.status === 'DRAFT')).toHaveLength(20);
    expect(rows.find((r) => r.code === 'KPI-001').status).toBe('PUBLISHED');
    expect(rows.find((r) => r.code === 'KPI-011').status).toBe('DRAFT');
  });

  it('K1 status filter keeps only the rows of that status', async () => {
    const { service } = build(withStatus());
    const published = await service.getYearList(2, YEAR, 'PUBLISHED' as never);
    const draft = await service.getYearList(2, YEAR, 'DRAFT' as never);
    expect(published.rows).toHaveLength(10);
    expect(published.rows.every((r) => r.status === 'PUBLISHED')).toBe(true);
    expect(draft.rows).toHaveLength(20);
    expect(draft.rows.every((r) => r.status === 'DRAFT')).toBe(true);
  });

  it('K1 status filter never changes the cards or the SMT count: they stay those of the whole year (R-KPI-018)', async () => {
    const all = await build(withStatus()).service.getYearList(2, YEAR);
    const filtered = await build(withStatus()).service.getYearList(
      2,
      YEAR,
      'PUBLISHED' as never,
    );
    expect(filtered.rows).toHaveLength(10);
    expect(filtered.cards).toEqual(all.cards);
    expect(filtered.cards.kpisDefined.count).toBe(30);
    expect(filtered.indicatorSmt).toEqual(all.indicatorSmt);
  });

  it('K2 and K11 carry the status; K11 does not filter Drafts (child 6 decides)', async () => {
    const fx = withStatus();
    const one = await build({
      ...fx,
      yearRows: [fx.yearRows[0]],
      people: [],
      units: [],
    }).service.getDetail(101);
    expect(one.status).toBe('PUBLISHED');
    const all = await build(withStatus()).service.readYear(2, YEAR);
    expect(all).toHaveLength(30);
    expect(all.filter((d) => d.status === 'DRAFT')).toHaveLength(20);
  });
});

describe('buildCards', () => {
  const row = (
    id: number,
    indicator: number,
    smt: boolean | null,
    missing: number,
  ): KpiListRow =>
    ({
      indicator: { id: indicator },
      presentToSmt: smt,
      completeness: Array(missing).fill('x'),
    }) as unknown as KpiListRow;

  it('counts indicators without KPIs from the portfolio total, never below zero', () => {
    const rows = [row(1, 1, true, 0), row(2, 2, false, 2)];

    expect(buildCards(rows, 5).kpisDefined.indicatorsWithoutKpis).toBe(3);
    expect(buildCards(rows, 1).kpisDefined.indicatorsWithoutKpis).toBe(0);
  });
});

describe('KpiReadService K2 and K11 (detail, consumer read)', () => {
  it('returns the whole detail of one KPI year, with people, units, values and the seam', async () => {
    const fx = year30();
    const { service, registry } = build({
      ...fx,
      yearRows: [yearRow(2, { previous_target: '5.2500', joint_reporting: 1 })],
      people: fx.people.filter((p) => p.kpi_year_id === 102),
      units: [
        { kpi_year_id: 102, org_unit_id: 1, unit_target: '4.0000' },
        { kpi_year_id: 102, org_unit_id: 999, unit_target: null },
      ],
    });
    registry.register({
      consumerName: 'test',
      countByKpiYearIds: async () => ({
        102: { reports: 3, sharedContributions: 1 },
      }),
    });

    const detail = await service.getDetail(102);

    expect(detail).toMatchObject({
      id: 102,
      kpiId: 502,
      code: 'KPI-002',
      year: 2026,
      portfolioId: 2,
      statement: 'Statement 2',
      previousTarget: 5.25,
      targetValue: 12,
      jointReporting: true,
      rowVersion: 1,
      reports: 3,
      sharedContributions: 1,
      lastUpdated: { by: 'Ana Pérez', at: '2026-03-02T10:05:00.000Z' },
      objective: { id: 7, code: 'IOB-1', statement: 'Objective one' },
      indicator: {
        id: 32,
        code: '1.1.2',
        path: [
          { id: 29, code: '1', name: 'Area one' },
          { id: 30, code: '1.1', name: 'Dimension' },
        ],
      },
      unit: {
        id: 2,
        listKey: 'kpi.unit_of_measure',
        code: 'U2',
        label: 'Count',
        metadata: { value_type: 'integer' },
      },
      level: { id: 15, metadata: { allows_smt: true } },
    });
    expect(detail.owners).toEqual([
      { carnet: 'C1', name: 'Luz Mora', email: 'luz@x.org', isActive: true },
    ]);
    expect(detail.units).toEqual([
      expect.objectContaining({
        orgUnitId: 1,
        name: 'Unit 1',
        inYearStructure: true,
        unitTarget: 4,
      }),
      expect.objectContaining({
        orgUnitId: 999,
        name: 'Old unit',
        inYearStructure: false,
        unitTarget: null,
      }),
    ]);
  });

  it('flags a unit that is in the year structure and maps an inactive person', async () => {
    const { service } = build({
      yearRows: [yearRow(2)],
      people: [
        {
          kpi_year_id: 102,
          role: 'OWNER',
          staff_carnet: 'C9',
          first_name: 'Old',
          last_name: 'Hand',
          email: null,
          is_active: 0,
        },
      ],
      units: [{ kpi_year_id: 102, org_unit_id: 1, unit_target: null }],
      inStructure: [1],
    });

    const detail = await service.getDetail(102);

    expect(detail.units[0]).toMatchObject({
      inYearStructure: true,
      name: 'Unit 1',
      acronym: 'U1',
      code: 'ORG-1',
    });
    expect(detail.owners[0]).toMatchObject({ isActive: false, email: null });
  });

  it('throws 404 for an unknown KPI year', async () => {
    const { service } = build({ yearRows: [] });

    await expect(service.getDetail(1)).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('reads zeros from the seam when no provider is registered', async () => {
    const { service } = build({ yearRows: [yearRow(2)] });

    await expect(service.getDetail(102)).resolves.toMatchObject({
      reports: 0,
      sharedContributions: 0,
    });
  });

  it('returns every KPI year of the year with one seam call, and [] for an empty year', async () => {
    const calls: number[][] = [];
    const full = build(year30());
    full.registry.register({
      consumerName: 'test',
      countByKpiYearIds: async (ids) => {
        calls.push(ids);
        return {};
      },
    });
    const empty = build({ yearRows: [] });

    const all = await full.service.readYear(2, YEAR);
    const none = await empty.service.readYear(2, 2027);

    expect(all).toHaveLength(30);
    expect(calls).toHaveLength(1);
    expect(calls[0]).toHaveLength(30);
    expect(none).toEqual([]);
  });

  it('rejects K11 for an unknown portfolio or a year outside the range', async () => {
    await expect(
      build({ portfolio: null }).service.readYear(9, YEAR),
    ).rejects.toBeInstanceOf(NotFoundException);
    await expect(build({}).service.readYear(2, 2040)).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });
});

describe('KpiReadService K0, K3, K8, K10', () => {
  it('lists every portfolio year with its count, a year with 0 included', async () => {
    const { service } = build({
      counts: [
        { year: 2026, n: 4 },
        { year: 2028, n: 1 },
      ],
    });

    const context = await service.getContext(
      2,
      new Date('2027-05-01T00:00:00Z'),
    );

    expect(context).toEqual({
      currentYear: 2027,
      startYear: 2026,
      endYear: 2028,
      years: [
        { year: 2026, count: 4, phase: null },
        { year: 2027, count: 0, phase: null },
        { year: 2028, count: 1, phase: null },
      ],
      defaultYear: 2027,
      reportingYear: null,
    });
  });

  describe('reporting year (R-KRY-002, R-KRY-003)', () => {
    const portfolio = { id: 2, start_year: 2026, end_year: 2030 };
    // Calendar year pinned to 2026 so the RY 2027 row differs from today's rule.
    const asOf = new Date('2026-06-01T00:00:00Z');

    it('RY 2027: phases are relative to it and it is the default year', async () => {
      const { service } = build({ portfolio, reportingYear: 2027 });

      const context = await service.getContext(2, asOf);

      expect(context.reportingYear).toBe(2027);
      expect(context.years.map((y) => y.phase)).toEqual([
        'past',
        'reporting',
        'planning',
        'planning',
        'planning',
      ]);
      expect(context.defaultYear).toBe(2027);
      expect(context.currentYear).toBe(2026);
    });

    it("RY after the range: every year is past, default follows today's rule", async () => {
      const { service } = build({ portfolio, reportingYear: 2031 });

      const context = await service.getContext(2, asOf);

      expect(context.reportingYear).toBe(2031);
      expect(context.years.map((y) => y.phase)).toEqual(Array(5).fill('past'));
      expect(context.defaultYear).toBe(2026);
    });

    it("RY before the range: every year is planning, default follows today's rule", async () => {
      const { service } = build({ portfolio, reportingYear: 2025 });

      const context = await service.getContext(
        2,
        new Date('2028-02-01T00:00:00Z'),
      );

      expect(context.years.map((y) => y.phase)).toEqual(
        Array(5).fill('planning'),
      );
      expect(context.defaultYear).toBe(2028);
    });

    it('unset RY: null phases and reportingYear, never guessed from the calendar', async () => {
      const { service } = build({ portfolio, reportingYear: null });

      const context = await service.getContext(
        2,
        new Date('2028-02-01T00:00:00Z'),
      );

      expect(context.reportingYear).toBeNull();
      expect(context.years.map((y) => y.phase)).toEqual(Array(5).fill(null));
      expect(context.defaultYear).toBe(2028);
    });

    it('a resolver failure rejects the read (D-KRY-8)', async () => {
      const { service } = build({
        portfolio,
        resolverError: new Error('db down'),
      });

      await expect(service.getContext(2, asOf)).rejects.toThrow('db down');
    });
  });

  it('defaults to the first year when the current year is outside the range', async () => {
    const { service } = build({});

    const context = await service.getContext(
      2,
      new Date('2035-01-01T00:00:00Z'),
    );

    expect(context.defaultYear).toBe(2026);
    expect(context.years.map((y) => y.count)).toEqual([0, 0, 0]);
  });

  it('previews the next code from the portfolio maximum', async () => {
    await expect(
      build({ nextNumber: 18 }).service.getNextCode(2),
    ).resolves.toEqual({ code: 'KPI-018' });
    await expect(
      build({ nextNumber: 1000 }).service.getNextCode(2),
    ).resolves.toEqual({ code: 'KPI-1000' });
    await expect(
      build({ portfolio: null }).service.getNextCode(9),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('maps the history as stored: unknown keys, a delete snapshot, a deadline row without a KPI', async () => {
    const created = new Date('2026-05-02T08:00:00Z');
    const { service, queries } = build({
      history: [
        {
          id: 9,
          kpi_id: null,
          action: 'deadline',
          changes: { reportingDeadline: { old: null, new: 'Jan 31' } },
          created_at: created,
          code: null,
          user_name: 'Ana Pérez',
        },
        {
          id: 8,
          kpi_id: 501,
          action: 'delete',
          changes: JSON.stringify({
            statement: { old: 'Gone', new: null },
            owners: { old: ['C1'], new: null },
          }),
          created_at: created,
          code: 'KPI-001',
          user_name: '',
        },
        {
          id: 7,
          kpi_id: 501,
          action: 'create',
          changes: {
            code: { old: null, new: 'KPI-001' },
            coercions: { old: null, new: ['presentToSmt'] },
          },
          created_at: created,
          code: 'KPI-001',
          user_name: 'Ana Pérez',
        },
      ],
    });

    const entries = await service.getHistory(2, YEAR);

    expect(entries.map((e) => e.id)).toEqual([9, 8, 7]);
    expect(entries[0]).toMatchObject({
      kpiId: null,
      code: null,
      action: 'deadline',
      by: 'Ana Pérez',
      at: '2026-05-02T08:00:00.000Z',
    });
    expect(entries[1].changes).toEqual({
      statement: { old: 'Gone', new: null },
      owners: { old: ['C1'], new: null },
    });
    expect(entries[1].by).toBeNull();
    expect(entries[2].changes).toEqual({
      code: { old: null, new: 'KPI-001' },
      coercions: { old: null, new: ['presentToSmt'] },
    });
    const sql = queries.find((q) => /change_log/.test(q.sql));
    expect(sql.params).toEqual([2, YEAR]);
  });

  describe('display labels (R-KPI-014, QA rework)', () => {
    const at = new Date('2026-05-02T08:00:00Z');
    const entry = (
      id: number,
      action: string,
      changes: Record<string, unknown>,
    ) => ({
      id,
      kpi_id: 501,
      action,
      changes,
      created_at: at,
      code: 'KPI-001',
      user_name: 'Ana Pérez',
    });
    const seedChanges = {
      code: { old: null, new: 'KPI-001' },
      indicatorElementId: { old: null, new: 31 },
      objectiveId: { old: null, new: 1 },
      unitValueId: { old: null, new: 2 },
      directionValueId: { old: null, new: 8 },
      frequencyValueId: { old: null, new: 14 },
      levelValueId: { old: null, new: 15 },
      targetMode: { old: null, new: 'BY_UNIT' },
      owners: { old: null, new: ['C1', 'C2'] },
      units: { old: null, new: [1, 999] },
      unitTargets: {
        old: null,
        new: [
          { orgUnitId: 1, unitTarget: 4 },
          { orgUnitId: 999, unitTarget: 3 },
        ],
      },
    };

    it('resolves every reference type to what the editor shows', async () => {
      const { service } = build({
        history: [entry(1, 'create', seedChanges)],
        inStructure: [1],
      });

      const [first] = await service.getHistory(2, YEAR);

      expect(first.display).toEqual({
        indicatorElementId: { old: null, new: '1.1.1 · Ind A' },
        objectiveId: { old: null, new: 'IOB-1 · Obj one' },
        unitValueId: { old: null, new: 'Count' },
        directionValueId: { old: null, new: 'Increase' },
        frequencyValueId: { old: null, new: 'Annual' },
        levelValueId: { old: null, new: 'Strategic' },
        targetMode: { old: null, new: 'Targets by unit' },
        owners: { old: null, new: 'Luz Mora, Ana' },
        units: { old: null, new: 'U1 · Unit 1, OU · Old unit' },
        unitTargets: { old: null, new: 'U1: 4, OU: 3' },
      });
      // The log itself is untouched.
      expect(first.changes).toEqual(seedChanges);
    });

    it('falls back to "#<id> (removed)" for a row that no longer exists', async () => {
      const { service } = build({
        history: [
          entry(1, 'update', {
            objectiveId: { old: 77, new: 1 },
            owners: { old: ['ZZ'], new: ['C1'] },
            levelValueId: { old: 123, new: 15 },
            indicatorElementId: { old: 9999, new: 31 },
          }),
        ],
        objectives: [{ id: 1, code: 'IOB-1', statement: 'Obj one' }],
      });

      const [first] = await service.getHistory(2, YEAR);

      expect(first.display).toMatchObject({
        objectiveId: { old: '#77 (removed)', new: 'IOB-1 · Obj one' },
        owners: { old: '#ZZ (removed)', new: 'Luz Mora' },
        levelValueId: { old: '#123 (removed)', new: 'Strategic' },
        indicatorElementId: { old: '#9999 (removed)', new: '1.1.1 · Ind A' },
      });
    });

    it('resolves delete snapshots and carry-forward entries too', async () => {
      const { service } = build({
        history: [
          entry(3, 'carry_forward', {
            carriedFromYear: { old: null, new: 2025 },
            unitValueId: { old: null, new: 2 },
          }),
          entry(2, 'delete', {
            unitValueId: { old: 2, new: null },
            units: { old: [1], new: null },
          }),
          entry(1, 'seed', { directionValueId: { old: null, new: 8 } }),
        ],
        inStructure: [1],
      });

      const entries = await service.getHistory(2, YEAR);

      expect(entries[0].display).toEqual({
        unitValueId: { old: null, new: 'Count' },
      });
      expect(entries[1].display).toEqual({
        unitValueId: { old: 'Count', new: null },
        units: { old: 'U1 · Unit 1', new: null },
      });
      expect(entries[2].display).toEqual({
        directionValueId: { old: null, new: 'Increase' },
      });
    });

    it('issues one query per reference type for any number of entries', async () => {
      const many = Array.from({ length: 12 }, (_, i) =>
        entry(i + 1, 'create', seedChanges),
      );
      const small = build({ history: many.slice(0, 2), inStructure: [1] });
      const large = build({ history: many, inStructure: [1] });

      await small.service.getHistory(2, YEAR);
      await large.service.getHistory(2, YEAR);

      expect(large.queries.length).toBe(small.queries.length);
      const count = (re: RegExp) =>
        large.queries.filter((q) => re.test(q.sql)).length;
      expect(count(/FROM framework_elements/)).toBe(1);
      expect(count(/FROM institutional_objectives/)).toBe(1);
      expect(count(/FROM control_list_values/)).toBe(1);
      expect(count(/FROM alliance_user_staff/)).toBe(1);
    });

    it('adds no lookups when the log holds no reference fields (a deadline row)', async () => {
      const { service, queries } = build({
        history: [
          {
            ...entry(1, 'deadline', {
              reportingDeadline: { old: null, new: 'Jan 31' },
            }),
            kpi_id: null,
            code: null,
          },
        ],
      });

      const [first] = await service.getHistory(2, YEAR);

      expect(first.display).toEqual({});
      expect(
        queries.filter((q) =>
          /framework_elements|institutional_objectives|control_list_values|alliance_user_staff|org_units/.test(
            q.sql,
          ),
        ),
      ).toEqual([]);
    });
  });

  it('narrows the history to one KPI when kpiId is given', async () => {
    const { service, queries } = build({ history: [] });

    await service.getHistory(2, YEAR, 501);

    const sql = queries.find((q) => /change_log/.test(q.sql));
    expect(sql.params).toEqual([2, YEAR, 501]);
    expect(sql.sql).toMatch(/cl\.kpi_id = \?/);
  });

  it('validates the portfolio and the year of the history', async () => {
    await expect(
      build({ portfolio: null }).service.getHistory(9, YEAR),
    ).rejects.toBeInstanceOf(NotFoundException);
    await expect(build({}).service.getHistory(2, 1999)).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it('projects the org year view for the unit picker (P-9)', async () => {
    const { service, orgStructure } = build({ inStructure: [1, 2] });

    const units = await service.getUnits(2027);

    expect(orgStructure.getYearView).toHaveBeenCalledWith(2027);
    expect(units).toEqual([
      {
        id: 1,
        code: 'ORG-1',
        name: 'Unit 1',
        acronym: 'U1',
        level: 'Department',
        levelCode: 'L2',
        parentId: null,
      },
      expect.objectContaining({ id: 2, name: 'Unit 2' }),
    ]);
  });

  it('reads the reporting deadline of a portfolio-year', async () => {
    await expect(
      build({ deadline: 'Dec 15' }).service.getReportingDeadline(2, YEAR),
    ).resolves.toBe('Dec 15');
    await expect(
      build({}).service.getReportingDeadline(2, YEAR),
    ).resolves.toBeNull();
  });
});
