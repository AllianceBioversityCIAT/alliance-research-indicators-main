// @akili-spec institutional-performance/institutional-indicators
import { QueryRunner } from 'typeorm';
import {
  KPI_ATTRIBUTES,
  KPI_LISTS,
  KPI_VALUE_LIST,
  removeKpiListAttributesSeed,
  seedKpiListAttributes,
} from './kpi-list-attributes.seed';

/**
 * Unit spec for the KPI list attributes seed (R-KPI-004 AC.1, design 3.4).
 *
 * The expected values are written HERE as a table keyed by value id, so a
 * row-to-value shift in the seed data turns it red. The fixture differs per
 * value on purpose (Percentage 0-100 vs Count >= 0): a fixture where every
 * value of a list carried the same metadata could not detect a shift.
 *
 * CANNOT PROVE (KZ-017): a mock runner reports the `affectedRows` it was
 * handed and cannot show MySQL inserted them, nor that a second run on real
 * tables changes 0 rows. That is the integration suite.
 */

// id -> [value_type, min, max, decimals, allows_unit_targets]
const UOM_EXPECTED: Record<
  number,
  [string, string | null, string | null, string, string]
> = {
  1: ['percent', '0', '100', '1', 'false'],
  2: ['integer', '0', null, '0', 'true'],
  3: ['integer', '0', null, '0', 'true'],
  4: ['score', '0', '100', '0', 'false'],
  5: ['decimal', '0', null, '2', 'true'],
  6: ['decimal', '0', null, '2', 'false'],
  7: ['boolean', null, null, '0', 'false'],
};
const UOM_KEYS = [
  'value_type',
  'min',
  'max',
  'decimals',
  'allows_unit_targets',
];

const stored = (attrKey: string, valueId: number): string | null | undefined =>
  KPI_ATTRIBUTES.find((a) => a.attrKey === attrKey)?.values[valueId];

describe('KPI list attributes seed data', () => {
  it('declares 9 system attributes and 48 value rows', () => {
    expect(KPI_ATTRIBUTES).toHaveLength(9);
    const rows = KPI_ATTRIBUTES.reduce(
      (sum, a) => sum + Object.keys(a.values).length,
      0,
    );
    expect(rows).toBe(48);
    expect(Object.keys(KPI_VALUE_LIST)).toHaveLength(17);
  });

  it.each(Object.entries(UOM_EXPECTED))(
    'unit of measure value %s carries its tabled metadata',
    (idText, expected) => {
      const id = Number(idText);
      UOM_KEYS.forEach((key, i) => {
        expect([key, stored(key, id)]).toEqual([key, expected[i]]);
      });
    },
  );

  it('tables direction, frequency and level values by id', () => {
    expect([8, 9, 10].map((id) => stored('is_range', id))).toEqual([
      'false',
      'false',
      'true',
    ]);
    expect(
      [11, 12, 13, 14].map((id) => stored('periods_per_year', id)),
    ).toEqual(['12', '4', '2', '1']);
    expect([15, 16, 17].map((id) => stored('allows_smt', id))).toEqual([
      'true',
      'false',
      'false',
    ]);
    expect([15, 16, 17].map((id) => stored('hint', id))).toEqual([
      'Institutional direction, followed by the SMT.',
      'Unit or programme level, medium term.',
      'Day-to-day processes.',
    ]);
  });

  it('requires value_type and allows_smt only, and bounds decimals to 0-4', () => {
    expect(
      KPI_ATTRIBUTES.filter((a) => a.required).map((a) => a.attrKey),
    ).toEqual(['value_type', 'allows_smt']);
    const decimals = KPI_ATTRIBUTES.find((a) => a.attrKey === 'decimals')!;
    expect([decimals.min, decimals.max]).toEqual([0, 4]);
  });

  it('keeps every value id inside the list that owns it', () => {
    for (const attr of KPI_ATTRIBUTES) {
      for (const id of Object.keys(attr.values)) {
        expect(KPI_VALUE_LIST[Number(id)]).toBe(attr.listKey);
      }
    }
  });
});

const lists = () => KPI_LISTS.map((l) => ({ id: l.id, list_key: l.listKey }));
const values = (override: Record<number, number> = {}) =>
  Object.entries(KPI_VALUE_LIST).map(([id, key]) => ({
    id: Number(id),
    list_id:
      override[Number(id)] ?? KPI_LISTS.find((l) => l.listKey === key)!.id,
  }));

const mockRunner = (
  listRows: unknown[],
  valueRows: unknown[],
  affected = 1,
): { runner: QueryRunner; statements: string[] } => {
  const statements: string[] = [];
  const query = jest.fn(async (sql: string) => {
    statements.push(sql);
    if (/FROM `control_lists`/.test(sql)) return listRows;
    if (/SELECT `id`, `list_id` FROM `control_list_values`/.test(sql))
      return valueRows;
    return { affectedRows: affected };
  });
  return { runner: { query } as unknown as QueryRunner, statements };
};

describe('seedKpiListAttributes', () => {
  it('inserts 9 attributes and 48 value rows, then 0 when everything exists', async () => {
    const first = mockRunner(lists(), values(), 1);
    await expect(seedKpiListAttributes(first.runner)).resolves.toEqual({
      attributes: 9,
      valueRows: 48,
    });
    const again = mockRunner(lists(), values(), 0);
    await expect(seedKpiListAttributes(again.runner)).resolves.toEqual({
      attributes: 0,
      valueRows: 0,
    });
  });

  it('guards every insert with WHERE NOT EXISTS and resolves values by id', async () => {
    const { runner, statements } = mockRunner(lists(), values());
    await seedKpiListAttributes(runner);
    const inserts = statements.filter((s) => /^\s*INSERT/.test(s));
    expect(inserts).toHaveLength(9 + 48);
    for (const sql of inserts) {
      expect(sql).toMatch(/WHERE NOT EXISTS|AND NOT EXISTS/);
      expect(sql).not.toMatch(/`code`/);
    }
  });

  it('carries no ? or :word outside quoted literals', async () => {
    const { runner, statements } = mockRunner(lists(), values());
    await seedKpiListAttributes(runner);
    await removeKpiListAttributesSeed(runner);
    for (const sql of statements) {
      const outside = sql.replace(/'(?:[^']|'')*'/g, "''");
      expect(outside).not.toMatch(/\?|:[A-Za-z_]/);
    }
  });

  it('fails naming the value when it sits in another list', async () => {
    const { runner } = mockRunner(lists(), values({ 3: 2 }));
    await expect(seedKpiListAttributes(runner)).rejects.toThrow(
      /value id 3 belongs to list 2, expected 1/,
    );
  });

  it('fails naming the list when it is missing', async () => {
    const { runner } = mockRunner(lists().slice(0, 3), values());
    await expect(seedKpiListAttributes(runner)).rejects.toThrow(
      /"kpi\.level" does not exist/,
    );
  });
});

describe('removeKpiListAttributesSeed', () => {
  it('deletes only system attributes of the seeded lists and keys', async () => {
    const { runner, statements } = mockRunner([], []);
    await removeKpiListAttributesSeed(runner);
    expect(statements).toHaveLength(18);
    for (const sql of statements) {
      expect(sql).toMatch(/is_system` = 1/);
      expect(sql).not.toMatch(/control_lists`|control_list_values`/);
    }
  });
});
