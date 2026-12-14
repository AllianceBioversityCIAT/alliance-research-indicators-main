import { getMetadataArgsStorage } from 'typeorm';
import { KpiYearStatus } from '../institutional-kpis.types';
import { InstitutionalKpi } from './institutional-kpi.entity';
import { InstitutionalKpiChangeLog } from './institutional-kpi-change-log.entity';
import { InstitutionalKpiYear } from './institutional-kpi-year.entity';
import { InstitutionalKpiYearPerson } from './institutional-kpi-year-person.entity';
import { InstitutionalKpiYearSetting } from './institutional-kpi-year-setting.entity';
import { InstitutionalKpiYearUnit } from './institutional-kpi-year-unit.entity';

const storage = getMetadataArgsStorage();
const table = (t: unknown) => storage.tables.find((x) => x.target === t)?.name;
const col = (t: unknown, name: string) =>
  storage.columns.find((c) => c.target === t && c.propertyName === name)
    ?.options;
const indices = (t: unknown) =>
  storage.indices
    .filter((i) => i.target === t)
    .map((i) => ({ name: i.name, unique: !!i.unique, columns: i.columns }));
const index = (t: unknown, name: string) =>
  indices(t).find((i) => i.name === name);
const joins = (t: unknown) =>
  storage.joinColumns
    .filter((j) => j.target === t)
    .map((j) => j.foreignKeyConstraintName);
const onDelete = (t: unknown, prop: string) =>
  (
    storage.relations.find((r) => r.target === t && r.propertyName === prop)
      ?.options as { onDelete?: string }
  )?.onDelete;

describe('Institutional KPI entity metadata (design 3.1)', () => {
  it('maps the six table names', () => {
    expect([
      table(InstitutionalKpi),
      table(InstitutionalKpiYear),
      table(InstitutionalKpiYearPerson),
      table(InstitutionalKpiYearUnit),
      table(InstitutionalKpiChangeLog),
      table(InstitutionalKpiYearSetting),
    ]).toEqual([
      'institutional_kpis',
      'institutional_kpi_years',
      'institutional_kpi_year_people',
      'institutional_kpi_year_units',
      'institutional_kpi_change_log',
      'institutional_kpi_year_settings',
    ]);
  });

  it('declares the unique and secondary indexes of the migration', () => {
    expect(indices(InstitutionalKpi)).toEqual(
      expect.arrayContaining([
        {
          name: 'uq_ikpi_portfolio_number',
          unique: true,
          columns: ['portfolio_id', 'number'],
        },
        {
          name: 'uq_ikpi_portfolio_code',
          unique: true,
          columns: ['portfolio_id', 'code'],
        },
      ]),
    );
    expect(indices(InstitutionalKpiYear).map((i) => i.name)).toEqual(
      expect.arrayContaining([
        'uq_ikpiy_kpi_year',
        'idx_ikpiy_portfolio_year',
        'idx_ikpiy_indicator_year',
        'idx_ikpiy_portfolio_year_status',
      ]),
    );
    expect(
      index(InstitutionalKpiYearPerson, 'uq_ikpip_year_role_carnet'),
    ).toMatchObject({
      name: 'uq_ikpip_year_role_carnet',
      unique: true,
      columns: ['kpi_year_id', 'role', 'staff_carnet'],
    });
    expect(index(InstitutionalKpiYearUnit, 'uq_ikpiu_year_unit')).toMatchObject(
      {
        name: 'uq_ikpiu_year_unit',
        unique: true,
      },
    );
    expect(indices(InstitutionalKpiChangeLog)).toEqual([
      {
        name: 'idx_ikpicl_portfolio_year_kpi',
        unique: false,
        columns: ['portfolio_id', 'year', 'kpi_id'],
      },
    ]);
    expect(
      index(InstitutionalKpiYearSetting, 'uq_ikpis_portfolio_year'),
    ).toMatchObject({
      name: 'uq_ikpis_portfolio_year',
      unique: true,
    });
  });

  it('maps the KPI-year column types and defaults', () => {
    expect(col(InstitutionalKpiYear, 'statement')).toMatchObject({
      type: 'varchar',
      length: 500,
    });
    for (const n of ['target_value', 'previous_target']) {
      expect(col(InstitutionalKpiYear, n)).toMatchObject({
        type: 'decimal',
        precision: 18,
        scale: 4,
        nullable: true,
      });
    }
    expect(col(InstitutionalKpiYear, 'target_mode')).toMatchObject({
      type: 'enum',
      default: 'ORGANIZATION',
    });
    expect(col(InstitutionalKpiYear, 'present_to_smt')).toMatchObject({
      nullable: true,
    });
    expect(col(InstitutionalKpiYear, 'joint_reporting')).toMatchObject({
      default: false,
    });
    expect(col(InstitutionalKpiYear, 'status')).toMatchObject({
      type: 'enum',
      enum: KpiYearStatus,
      default: 'DRAFT',
    });
    expect(Object.values(KpiYearStatus)).toEqual(['DRAFT', 'PUBLISHED']);
    expect(
      index(InstitutionalKpiYear, 'idx_ikpiy_portfolio_year_status'),
    ).toMatchObject({
      unique: false,
      columns: ['portfolio_id', 'year', 'status'],
    });
    expect(
      (col(InstitutionalKpiChangeLog, 'action') as { enum: string[] }).enum,
    ).toEqual(expect.arrayContaining(['publish', 'unpublish']));
    expect(col(InstitutionalKpiYear, 'row_version')).toMatchObject({
      type: 'int',
      default: 1,
    });
    expect(col(InstitutionalKpiYearUnit, 'unit_target')).toMatchObject({
      type: 'decimal',
      precision: 18,
      scale: 4,
      nullable: true,
    });
  });

  it('CASCADEs only the two child collections of a KPI year', () => {
    expect(onDelete(InstitutionalKpiYearPerson, 'kpi_year')).toBe('CASCADE');
    expect(onDelete(InstitutionalKpiYearUnit, 'kpi_year')).toBe('CASCADE');
    expect(onDelete(InstitutionalKpiYearPerson, 'staff')).toBe('RESTRICT');
    expect(onDelete(InstitutionalKpiYearUnit, 'org_unit')).toBe('RESTRICT');
    expect(onDelete(InstitutionalKpiYear, 'kpi')).toBe('RESTRICT');
    expect(onDelete(InstitutionalKpiYear, 'unit_value')).toBe('RESTRICT');
  });

  it('names the foreign keys as the migration does', () => {
    expect(joins(InstitutionalKpiYear).sort()).toEqual(
      [
        'FK_ikpiy_kpi_id',
        'FK_ikpiy_portfolio_id',
        'FK_ikpiy_indicator_element_id',
        'FK_ikpiy_objective_id',
        'FK_ikpiy_unit_value_id',
        'FK_ikpiy_direction_value_id',
        'FK_ikpiy_frequency_value_id',
        'FK_ikpiy_level_value_id',
      ].sort(),
    );
    expect(joins(InstitutionalKpiYearPerson).sort()).toEqual([
      'FK_ikpip_kpi_year_id',
      'FK_ikpip_staff_carnet',
    ]);
  });

  it('keeps the change log free of foreign keys (rows survive a delete)', () => {
    expect(joins(InstitutionalKpiChangeLog)).toEqual([]);
    expect(col(InstitutionalKpiChangeLog, 'kpi_id')).toMatchObject({
      nullable: true,
    });
    expect(col(InstitutionalKpiChangeLog, 'changes')).toMatchObject({
      type: 'json',
    });
  });
});
