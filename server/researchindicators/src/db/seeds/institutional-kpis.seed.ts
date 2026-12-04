// @akili-spec institutional-performance/institutional-indicators
import { QueryRunner } from 'typeorm';
import { LoggerUtil } from '../../domain/shared/utils/logger.util';
import { KPI_LISTS, KPI_VALUE_LIST } from './kpi-list-attributes.seed';
import {
  InstitutionalKpiSeedRow,
  KPI_SEED_DEADLINE,
  KPI_SEED_PORTFOLIO_ID,
  KPI_SEED_YEAR,
  SEED_KPIS,
} from './seed-data/institutional-kpis.data';

/**
 * Institutional KPI seed (R-KPI-022, design section 3.4 and 11, owner
 * decisions in execution.md T-12).
 *
 * Lives outside `src/db/migrations` because the TypeORM loader treats every
 * exported function there as a migration. `1795100000005-seedKpisAsOf20261203`
 * calls these functions on a query runner that already owns a transaction.
 *
 * References are resolved before anything is written, so one unresolved
 * indicator, objective, value id or org unit throws naming the KPI and the
 * caller's transaction rolls everything back. Indicators are resolved by
 * CODE within the portfolio's framework (never by name), objectives by code
 * and year, control-list values by FIXED value id (checked against the list
 * the field belongs to), org units by permanent id. The seed is idempotent
 * by KPI code (`uq_ikpi_portfolio_code`): a KPI whose code exists is left
 * untouched. The reporting deadline row is inserted only when the portfolio
 * and year have none. No statement carries a `?` or a `:word` outside bound
 * parameters (the datasource enables `namedPlaceholders`).
 */

const affectedRows = (result: unknown): number =>
  Number((result as { affectedRows?: number } | undefined)?.affectedRows ?? 0);

const insertId = (result: unknown): number =>
  Number((result as { insertId?: number | string } | undefined)?.insertId);

const boundList = (values: readonly unknown[]): string =>
  values.map(() => '?').join(', ');

const numberOf = (code: string): number => Number(code.slice('KPI-'.length));

const VALUE_FIELDS: ReadonlyArray<{
  field:
    | 'unitValueId'
    | 'directionValueId'
    | 'frequencyValueId'
    | 'levelValueId';
  listKey: string;
}> = [
  { field: 'unitValueId', listKey: 'kpi.unit_of_measure' },
  { field: 'directionValueId', listKey: 'kpi.direction' },
  { field: 'frequencyValueId', listKey: 'kpi.measurement_frequency' },
  { field: 'levelValueId', listKey: 'kpi.level' },
];

interface Refs {
  elementIds: Map<string, number>;
  objectiveIds: Map<string, number>;
  orgUnitIds: Set<number>;
  valueListIds: Map<number, number>;
}

const loadRefs = async (
  runner: QueryRunner,
  rows: readonly InstitutionalKpiSeedRow[],
): Promise<Refs> => {
  const elements: Array<{ id: number | string; code: string }> =
    await runner.query(
      `SELECT \`id\`, \`code\` FROM \`framework_elements\` WHERE \`portfolio_id\` = ? AND \`deleted_at\` IS NULL`,
      [KPI_SEED_PORTFOLIO_ID],
    );
  const objectives: Array<{ id: number | string; code: string }> =
    await runner.query(
      `SELECT \`id\`, \`code\` FROM \`institutional_objectives\` WHERE \`portfolio_id\` = ? AND \`year\` = ? AND \`deleted_at\` IS NULL`,
      [KPI_SEED_PORTFOLIO_ID, KPI_SEED_YEAR],
    );
  const valueIds = Object.keys(KPI_VALUE_LIST).join(', ');
  const values: Array<{ id: number | string; list_id: number | string }> =
    await runner.query(
      `SELECT \`id\`, \`list_id\` FROM \`control_list_values\` WHERE \`id\` IN (${valueIds})`,
    );
  const wantedUnits = [...new Set(rows.flatMap((row) => row.orgUnitIds))];
  const orgs: Array<{ id: number | string }> = wantedUnits.length
    ? await runner.query(
        `SELECT \`id\` FROM \`org_units\` WHERE \`id\` IN (${wantedUnits.map(Number).join(', ')})`,
      )
    : [];
  return {
    elementIds: new Map(elements.map((e) => [e.code, Number(e.id)])),
    objectiveIds: new Map(objectives.map((o) => [o.code, Number(o.id)])),
    orgUnitIds: new Set(orgs.map((o) => Number(o.id))),
    valueListIds: new Map(values.map((v) => [Number(v.id), Number(v.list_id)])),
  };
};

/** Throws naming the first KPI with an unresolved reference. */
const assertResolvable = (
  rows: readonly InstitutionalKpiSeedRow[],
  refs: Refs,
): void => {
  for (const row of rows) {
    if (!refs.elementIds.has(row.indicatorCode)) {
      throw new Error(
        `KPI seed ${row.code}: indicator ${row.indicatorCode} does not exist in portfolio ${KPI_SEED_PORTFOLIO_ID}`,
      );
    }
    if (
      row.objectiveCode !== null &&
      !refs.objectiveIds.has(row.objectiveCode)
    ) {
      throw new Error(
        `KPI seed ${row.code}: objective ${row.objectiveCode} does not exist for ${KPI_SEED_YEAR}`,
      );
    }
    for (const { field, listKey } of VALUE_FIELDS) {
      const valueId = row[field];
      if (valueId === null) continue;
      const expectedList = KPI_LISTS.find((l) => l.listKey === listKey)?.id;
      if (
        KPI_VALUE_LIST[valueId] !== listKey ||
        refs.valueListIds.get(valueId) !== expectedList
      ) {
        throw new Error(
          `KPI seed ${row.code}: value id ${valueId} is not a value of ${listKey}`,
        );
      }
    }
    for (const orgUnitId of row.orgUnitIds) {
      if (!refs.orgUnitIds.has(orgUnitId)) {
        throw new Error(
          `KPI seed ${row.code}: org unit ${orgUnitId} does not exist`,
        );
      }
    }
  }
};

const flag = (value: boolean | null): number | null =>
  value === null ? null : value ? 1 : 0;

const insertKpi = async (
  runner: QueryRunner,
  row: InstitutionalKpiSeedRow,
  refs: Refs,
): Promise<void> => {
  const kpi = await runner.query(
    `INSERT INTO \`institutional_kpis\` (\`portfolio_id\`, \`number\`, \`code\`) VALUES (?, ?, ?)`,
    [KPI_SEED_PORTFOLIO_ID, numberOf(row.code), row.code],
  );
  const kpiId = insertId(kpi);
  const year = await runner.query(
    `INSERT INTO \`institutional_kpi_years\`
       (\`kpi_id\`, \`portfolio_id\`, \`year\`, \`indicator_element_id\`, \`objective_id\`,
        \`statement\`, \`calculation_method\`, \`unit_value_id\`, \`direction_value_id\`,
        \`frequency_value_id\`, \`level_value_id\`, \`baseline\`, \`target_value\`,
        \`target_mode\`, \`present_to_smt\`, \`joint_reporting\`, \`data_source\`,
        \`evidence\`, \`comments\`, \`readiness\`, \`legacy_owner_text\`)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      kpiId,
      KPI_SEED_PORTFOLIO_ID,
      KPI_SEED_YEAR,
      refs.elementIds.get(row.indicatorCode),
      row.objectiveCode === null
        ? null
        : refs.objectiveIds.get(row.objectiveCode),
      row.statement,
      row.calculationMethod,
      row.unitValueId,
      row.directionValueId,
      row.frequencyValueId,
      row.levelValueId,
      row.baseline,
      row.targetValue,
      row.targetMode,
      flag(row.presentToSmt),
      flag(row.jointReporting),
      row.dataSource,
      row.evidence,
      row.comments,
      row.readiness,
      row.legacyOwnerText,
    ],
  );
  const yearId = insertId(year);
  let position = 1;
  for (const orgUnitId of row.orgUnitIds) {
    await runner.query(
      `INSERT INTO \`institutional_kpi_year_units\` (\`kpi_year_id\`, \`org_unit_id\`, \`position\`) VALUES (?, ?, ?)`,
      [yearId, orgUnitId, position],
    );
    position += 1;
  }
  await runner.query(
    `INSERT INTO \`institutional_kpi_change_log\` (\`kpi_id\`, \`portfolio_id\`, \`year\`, \`action\`, \`changes\`) VALUES (?, ?, ?, 'seed', ?)`,
    [
      kpiId,
      KPI_SEED_PORTFOLIO_ID,
      KPI_SEED_YEAR,
      JSON.stringify({
        code: { old: null, new: row.code },
        statement: { old: null, new: row.statement },
      }),
    ],
  );
};

/** Returns the number of KPIs inserted. A second call returns 0. */
export const seedInstitutionalKpis = async (
  runner: QueryRunner,
  rows: readonly InstitutionalKpiSeedRow[] = SEED_KPIS,
): Promise<number> => {
  const logger = new LoggerUtil({ name: 'seedInstitutionalKpis' });
  const refs = await loadRefs(runner, rows);
  assertResolvable(rows, refs);

  const existing: Array<{ code: string }> = await runner.query(
    `SELECT \`code\` FROM \`institutional_kpis\` WHERE \`portfolio_id\` = ?`,
    [KPI_SEED_PORTFOLIO_ID],
  );
  const present = new Set(existing.map((e) => e.code));
  let inserted = 0;
  for (const row of rows) {
    if (present.has(row.code)) continue;
    await insertKpi(runner, row, refs);
    inserted += 1;
  }

  const deadline = affectedRows(
    await runner.query(
      `INSERT INTO \`institutional_kpi_year_settings\` (\`portfolio_id\`, \`year\`, \`reporting_deadline\`)
       SELECT ?, ?, ?
       FROM DUAL
       WHERE NOT EXISTS (
         SELECT 1 FROM \`institutional_kpi_year_settings\` AS existing
         WHERE existing.\`portfolio_id\` = ? AND existing.\`year\` = ?
       )`,
      [
        KPI_SEED_PORTFOLIO_ID,
        KPI_SEED_YEAR,
        KPI_SEED_DEADLINE,
        KPI_SEED_PORTFOLIO_ID,
        KPI_SEED_YEAR,
      ],
    ),
  );
  logger._log(
    `institutional KPIs: ${inserted} inserted, ${rows.length - inserted} already present, deadline row ${deadline ? 'inserted' : 'kept'}`,
  );
  return inserted;
};

/**
 * Deletes only the KPIs this seed created, identified by ORIGIN: a `seed`
 * change-log row of portfolio 2 and year 2026 for a KPI whose code is in the
 * data. A KPI that already existed under one of those codes (so `up` skipped
 * it) has no such row and is left untouched, with its year, people, units and
 * history. The ids are captured first; the change log is deleted last. A
 * seeded KPI that gained a year row of another year makes the KPI delete fail
 * on its foreign key and the transaction roll back. The deadline is deleted
 * only while it still holds the seeded text.
 */
export const removeInstitutionalKpisSeed = async (
  runner: QueryRunner,
  rows: readonly InstitutionalKpiSeedRow[] = SEED_KPIS,
): Promise<void> => {
  const codes = rows.map((row) => row.code);
  const seeded: Array<{ kpi_id: number | string }> = await runner.query(
    `SELECT DISTINCT log.\`kpi_id\` AS kpi_id
       FROM \`institutional_kpi_change_log\` AS log
       JOIN \`institutional_kpis\` AS kpi ON kpi.\`id\` = log.\`kpi_id\`
      WHERE log.\`action\` = 'seed' AND log.\`portfolio_id\` = ? AND log.\`year\` = ?
        AND kpi.\`portfolio_id\` = ? AND kpi.\`code\` IN (${boundList(codes)})`,
    [KPI_SEED_PORTFOLIO_ID, KPI_SEED_YEAR, KPI_SEED_PORTFOLIO_ID, ...codes],
  );
  const ids = seeded.map((row) => Number(row.kpi_id));
  if (ids.length > 0) {
    await runner.query(
      `DELETE FROM \`institutional_kpi_years\` WHERE \`year\` = ? AND \`kpi_id\` IN (${boundList(ids)})`,
      [KPI_SEED_YEAR, ...ids],
    );
    await runner.query(
      `DELETE FROM \`institutional_kpis\` WHERE \`id\` IN (${boundList(ids)})`,
      ids,
    );
    await runner.query(
      `DELETE FROM \`institutional_kpi_change_log\` WHERE \`kpi_id\` IN (${boundList(ids)})`,
      ids,
    );
  }
  await runner.query(
    `DELETE FROM \`institutional_kpi_year_settings\` WHERE \`portfolio_id\` = ? AND \`year\` = ? AND \`reporting_deadline\` = ?`,
    [KPI_SEED_PORTFOLIO_ID, KPI_SEED_YEAR, KPI_SEED_DEADLINE],
  );
};
