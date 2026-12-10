// @akili-spec institutional-performance/institutional-indicators
import { QueryRunner } from 'typeorm';

/**
 * KPI control-list attributes seed
 * (docs/specs/institutional-performance/institutional-indicators, design
 * section 3.4, R-KPI-004, D-KPI-15, P-27).
 *
 * Attaches 9 system attributes and 48 value-attribute rows to the four KPI
 * lists that ALREADY exist (control-lists seed: lists 1-4, values 1-17). It
 * creates, renames and re-keys no list and no value.
 *
 * Lives OUTSIDE `src/db/migrations/**` on purpose (exported functions under
 * `migrations/` are loaded as migrations). Every statement is
 * `INSERT ... SELECT ... WHERE NOT EXISTS`, so a second run inserts 0 rows.
 * Values are resolved by FIXED VALUE ID (1-17) after asserting that each id
 * belongs to its list, never by `code` or label (R-KPI-008). No statement
 * carries a `?` or a `:word` outside quoted literals (the datasource enables
 * `namedPlaceholders`, and these queries pass no parameters).
 */

type DataType = 'BOOLEAN' | 'NUMBER' | 'TEXT' | 'CHOICE';

export interface KpiAttributeSeed {
  listKey: string;
  attrKey: string;
  name: string;
  dataType: DataType;
  choices: string[] | null;
  min: number | null;
  max: number | null;
  required: boolean;
  defaultValue: string | null;
  displayOrder: number;
  /** stored string per value id; `null` stores an empty (unbounded) value */
  values: Readonly<Record<number, string | null>>;
}

/** Fixed ids from the control-lists seed (P-27). */
export const KPI_LISTS: ReadonlyArray<{ id: number; listKey: string }> = [
  { id: 1, listKey: 'kpi.unit_of_measure' },
  { id: 2, listKey: 'kpi.direction' },
  { id: 3, listKey: 'kpi.measurement_frequency' },
  { id: 4, listKey: 'kpi.level' },
];

/** value id -> list key, for the 17 seeded KPI values. */
export const KPI_VALUE_LIST: Readonly<Record<number, string>> = {
  1: 'kpi.unit_of_measure',
  2: 'kpi.unit_of_measure',
  3: 'kpi.unit_of_measure',
  4: 'kpi.unit_of_measure',
  5: 'kpi.unit_of_measure',
  6: 'kpi.unit_of_measure',
  7: 'kpi.unit_of_measure',
  8: 'kpi.direction',
  9: 'kpi.direction',
  10: 'kpi.direction',
  11: 'kpi.measurement_frequency',
  12: 'kpi.measurement_frequency',
  13: 'kpi.measurement_frequency',
  14: 'kpi.measurement_frequency',
  15: 'kpi.level',
  16: 'kpi.level',
  17: 'kpi.level',
};

const UOM = 'kpi.unit_of_measure';

export const KPI_ATTRIBUTES: ReadonlyArray<KpiAttributeSeed> = [
  {
    listKey: UOM,
    attrKey: 'value_type',
    name: 'Value type',
    dataType: 'CHOICE',
    choices: ['percent', 'integer', 'decimal', 'score', 'boolean'],
    min: null,
    max: null,
    required: true,
    defaultValue: null,
    displayOrder: 1,
    values: {
      1: 'percent',
      2: 'integer',
      3: 'integer',
      4: 'score',
      5: 'decimal',
      6: 'decimal',
      7: 'boolean',
    },
  },
  {
    listKey: UOM,
    attrKey: 'min',
    name: 'Minimum',
    dataType: 'NUMBER',
    choices: null,
    min: null,
    max: null,
    required: false,
    defaultValue: null,
    displayOrder: 2,
    values: { 1: '0', 2: '0', 3: '0', 4: '0', 5: '0', 6: '0', 7: null },
  },
  {
    listKey: UOM,
    attrKey: 'max',
    name: 'Maximum',
    dataType: 'NUMBER',
    choices: null,
    min: null,
    max: null,
    required: false,
    defaultValue: null,
    displayOrder: 3,
    values: { 1: '100', 2: null, 3: null, 4: '100', 5: null, 6: null, 7: null },
  },
  {
    listKey: UOM,
    attrKey: 'decimals',
    name: 'Decimals',
    dataType: 'NUMBER',
    choices: null,
    min: 0,
    max: 4,
    required: false,
    defaultValue: '0',
    displayOrder: 4,
    values: { 1: '1', 2: '0', 3: '0', 4: '0', 5: '2', 6: '2', 7: '0' },
  },
  {
    listKey: UOM,
    attrKey: 'allows_unit_targets',
    name: 'Allows unit targets',
    dataType: 'BOOLEAN',
    choices: null,
    min: null,
    max: null,
    required: false,
    defaultValue: 'false',
    displayOrder: 5,
    values: {
      1: 'false',
      2: 'true',
      3: 'true',
      4: 'false',
      5: 'true',
      6: 'false',
      7: 'false',
    },
  },
  {
    listKey: 'kpi.direction',
    attrKey: 'is_range',
    name: 'Is range',
    dataType: 'BOOLEAN',
    choices: null,
    min: null,
    max: null,
    required: false,
    defaultValue: 'false',
    displayOrder: 1,
    values: { 8: 'false', 9: 'false', 10: 'true' },
  },
  {
    listKey: 'kpi.measurement_frequency',
    attrKey: 'periods_per_year',
    name: 'Periods per year',
    dataType: 'NUMBER',
    choices: null,
    min: null,
    max: null,
    required: false,
    defaultValue: null,
    displayOrder: 1,
    values: { 11: '12', 12: '4', 13: '2', 14: '1' },
  },
  {
    listKey: 'kpi.level',
    attrKey: 'allows_smt',
    name: 'Allows SMT',
    dataType: 'BOOLEAN',
    choices: null,
    min: null,
    max: null,
    required: true,
    defaultValue: null,
    displayOrder: 1,
    values: { 15: 'true', 16: 'false', 17: 'false' },
  },
  {
    listKey: 'kpi.level',
    attrKey: 'hint',
    name: 'Hint',
    dataType: 'TEXT',
    choices: null,
    min: null,
    max: null,
    required: false,
    defaultValue: null,
    displayOrder: 2,
    values: {
      15: 'Institutional direction, followed by the SMT.',
      16: 'Unit or programme level, medium term.',
      17: 'Day-to-day processes.',
    },
  },
];

export interface KpiListAttributesSeedResult {
  attributes: number;
  valueRows: number;
}

const affectedRows = (result: unknown): number =>
  Number((result as { affectedRows?: number } | undefined)?.affectedRows ?? 0);

const sqlString = (text: string): string => `'${text.replace(/'/g, "''")}'`;
const sqlNullable = (text: string | null): string =>
  text === null ? 'NULL' : sqlString(text);
const sqlNumber = (n: number | null): string =>
  n === null ? 'NULL' : String(n);

/**
 * Fails, naming the list or the value, unless lists 1-4 exist with the
 * expected ids and each of values 1-17 belongs to its list (design 3.4).
 */
const assertKpiListsAndValues = async (runner: QueryRunner): Promise<void> => {
  const keys = KPI_LISTS.map((list) => sqlString(list.listKey)).join(', ');
  const lists: Array<{ id: number | string; list_key: string }> =
    await runner.query(
      `SELECT \`id\`, \`list_key\` FROM \`control_lists\` WHERE \`list_key\` IN (${keys})`,
    );
  for (const expected of KPI_LISTS) {
    const found = lists.find((row) => row.list_key === expected.listKey);
    if (!found) {
      throw new Error(`KPI list "${expected.listKey}" does not exist`);
    }
    if (Number(found.id) !== expected.id) {
      throw new Error(
        `KPI list "${expected.listKey}" has id ${found.id}, expected ${expected.id}`,
      );
    }
  }
  const valueIds = Object.keys(KPI_VALUE_LIST).join(', ');
  const values: Array<{ id: number | string; list_id: number | string }> =
    await runner.query(
      `SELECT \`id\`, \`list_id\` FROM \`control_list_values\` WHERE \`id\` IN (${valueIds})`,
    );
  for (const [idText, listKey] of Object.entries(KPI_VALUE_LIST)) {
    const valueId = Number(idText);
    const listId = KPI_LISTS.find((list) => list.listKey === listKey)?.id;
    const found = values.find((row) => Number(row.id) === valueId);
    if (!found) {
      throw new Error(`KPI value id ${valueId} (${listKey}) does not exist`);
    }
    if (Number(found.list_id) !== listId) {
      throw new Error(
        `KPI value id ${valueId} belongs to list ${found.list_id}, expected ${listId} (${listKey})`,
      );
    }
  }
};

const insertAttributes = async (
  runner: QueryRunner,
  definitions: ReadonlyArray<KpiAttributeSeed>,
): Promise<KpiListAttributesSeedResult> => {
  let attributes = 0;
  let valueRows = 0;
  for (const attr of definitions) {
    const listId = KPI_LISTS.find((list) => list.listKey === attr.listKey)!.id;
    attributes += affectedRows(
      await runner.query(`
        INSERT INTO \`control_list_attributes\`
          (\`list_id\`, \`attr_key\`, \`name\`, \`description\`, \`data_type\`, \`choices\`,
           \`min_value\`, \`max_value\`, \`is_required\`, \`default_value\`, \`is_system\`,
           \`display_order\`)
        SELECT ${listId}, ${sqlString(attr.attrKey)}, ${sqlString(attr.name)}, NULL,
               ${sqlString(attr.dataType)},
               ${attr.choices ? sqlString(JSON.stringify(attr.choices)) : 'NULL'},
               ${sqlNumber(attr.min)}, ${sqlNumber(attr.max)}, ${attr.required ? 1 : 0},
               ${sqlNullable(attr.defaultValue)}, 1, ${attr.displayOrder}
        FROM DUAL
        WHERE NOT EXISTS (
          SELECT 1 FROM \`control_list_attributes\` a
          WHERE a.\`list_id\` = ${listId} AND a.\`attr_key\` = ${sqlString(attr.attrKey)}
        )
      `),
    );
    for (const [idText, stored] of Object.entries(attr.values)) {
      const valueId = Number(idText);
      valueRows += affectedRows(
        await runner.query(`
          INSERT INTO \`control_list_value_attributes\`
            (\`value_id\`, \`attribute_id\`, \`value\`)
          SELECT ${valueId}, a.\`id\`, ${sqlNullable(stored)}
          FROM \`control_list_attributes\` a
          WHERE a.\`list_id\` = ${listId} AND a.\`attr_key\` = ${sqlString(attr.attrKey)}
            AND NOT EXISTS (
              SELECT 1 FROM \`control_list_value_attributes\` v
              WHERE v.\`value_id\` = ${valueId} AND v.\`attribute_id\` = a.\`id\`
            )
        `),
      );
    }
  }
  return { attributes, valueRows };
};

const deleteAttributes = async (
  runner: QueryRunner,
  definitions: ReadonlyArray<KpiAttributeSeed>,
): Promise<KpiListAttributesSeedResult> => {
  let attributes = 0;
  let valueRows = 0;
  for (const attr of definitions) {
    const listId = KPI_LISTS.find((list) => list.listKey === attr.listKey)!.id;
    const target = `SELECT a.\`id\` FROM \`control_list_attributes\` a
          WHERE a.\`list_id\` = ${listId} AND a.\`attr_key\` = ${sqlString(attr.attrKey)}
            AND a.\`is_system\` = 1`;
    valueRows += affectedRows(
      await runner.query(
        `DELETE FROM \`control_list_value_attributes\` WHERE \`attribute_id\` IN (SELECT id FROM (${target}) t)`,
      ),
    );
    attributes += affectedRows(
      await runner.query(
        `DELETE FROM \`control_list_attributes\` WHERE \`id\` IN (SELECT id FROM (${target}) t)`,
      ),
    );
  }
  return { attributes, valueRows };
};

export const seedKpiListAttributes = async (
  runner: QueryRunner,
): Promise<KpiListAttributesSeedResult> => {
  await assertKpiListsAndValues(runner);
  return insertAttributes(runner, KPI_ATTRIBUTES);
};

/**
 * Removes ONLY what `seedKpiListAttributes` inserts: the 9 system attributes
 * (matched by list + key + `is_system = 1`) and, through them, their value
 * rows. Lists, values and any Admin-declared attribute stay.
 */
export const removeKpiListAttributesSeed = async (
  runner: QueryRunner,
): Promise<KpiListAttributesSeedResult> =>
  deleteAttributes(runner, KPI_ATTRIBUTES);

// @akili-spec institutional-performance/kpi-reporting (T-03, design 3.3, JD-W5)
/**
 * kpi-reporting adds two system attributes through the same insert path:
 * `aggregation` on kpi.unit_of_measure (values 1-7) and `lower_is_better` on
 * kpi.direction (values 8-10). Values resolve by FIXED VALUE ID after the
 * list-membership assertion above, never by code or label (K-005).
 */
export const KPI_REPORTING_ATTRIBUTES: ReadonlyArray<KpiAttributeSeed> = [
  {
    listKey: UOM,
    attrKey: 'aggregation',
    name: 'Aggregation',
    dataType: 'CHOICE',
    choices: ['SUM', 'AVERAGE', 'ALL_YES'],
    min: null,
    max: null,
    required: true,
    defaultValue: 'SUM',
    displayOrder: 6,
    values: {
      1: 'AVERAGE', // Percentage
      2: 'SUM', // Count
      3: 'AVERAGE', // Days
      4: 'AVERAGE', // Score
      5: 'SUM', // USD
      6: 'AVERAGE', // Ratio
      7: 'ALL_YES', // Yes/No
    },
  },
  {
    listKey: 'kpi.direction',
    attrKey: 'lower_is_better',
    name: 'Lower is better',
    dataType: 'BOOLEAN',
    choices: null,
    min: null,
    max: null,
    required: true,
    defaultValue: 'false',
    displayOrder: 2,
    values: { 8: 'false', 9: 'true', 10: 'false' },
  },
];

export const seedKpiReportingAttributes = async (
  runner: QueryRunner,
): Promise<KpiListAttributesSeedResult> => {
  await assertKpiListsAndValues(runner);
  return insertAttributes(runner, KPI_REPORTING_ATTRIBUTES);
};

/** Removes only the two kpi-reporting attributes and their value rows. */
export const removeKpiReportingAttributesSeed = async (
  runner: QueryRunner,
): Promise<KpiListAttributesSeedResult> =>
  deleteAttributes(runner, KPI_REPORTING_ATTRIBUTES);
