// @akili-spec institutional-performance/kpi-reporting
import { getMetadataArgsStorage } from 'typeorm';
import { AuditableEntity } from '../../../shared/global-dto/auditable.entity';
import { KpiReport } from './kpi-report.entity';
import { KpiReportEvidence } from './kpi-report-evidence.entity';
import { KpiReportHistory } from './kpi-report-history.entity';
import { KpiSharedContribution } from './kpi-shared-contribution.entity';
import { KpiSharedContributionUnit } from './kpi-shared-contribution-unit.entity';

/**
 * Entity metadata of T-02 (design 3.2). Metadata only: the real DDL, the
 * unique key and the RESTRICT foreign keys are exercised on rows by
 * `test/kpi-reporting-schema.integration-spec.ts` (KZ-017: a metadata spec
 * cannot see what the migration actually created).
 */
const storage = getMetadataArgsStorage();
const table = (t: unknown) => storage.tables.find((x) => x.target === t)?.name;
const col = (t: unknown, prop: string) =>
  storage.columns.find((c) => c.target === t && c.propertyName === prop)
    ?.options;
const indices = (t: unknown) =>
  storage.indices
    .filter((i) => i.target === t)
    .map((i) => ({ name: i.name, unique: !!i.unique, columns: i.columns }));
const joins = (t: unknown) =>
  storage.joinColumns
    .filter((j) => j.target === t)
    .map((j) => [j.name, j.foreignKeyConstraintName]);
const onDelete = (t: unknown, prop: string) =>
  (
    storage.relations.find((r) => r.target === t && r.propertyName === prop)
      ?.options as { onDelete?: string }
  )?.onDelete;

describe('KPI report entity metadata (T-02, design 3.2)', () => {
  it('maps the two table names and extends AuditableEntity', () => {
    expect(table(KpiReport)).toBe('institutional_kpi_reports');
    expect(table(KpiReportHistory)).toBe('institutional_kpi_report_history');
    expect(new KpiReport()).toBeInstanceOf(AuditableEntity);
    expect(new KpiReportHistory()).toBeInstanceOf(AuditableEntity);
  });

  it('declares the unique (kpi_year_id, org_unit_id) key of R-RPT-005 AC.1', () => {
    expect(indices(KpiReport)).toEqual(
      expect.arrayContaining([
        {
          name: 'uq_kpi_report_year_unit',
          unique: true,
          columns: ['kpi_year_id', 'org_unit_id'],
        },
      ]),
    );
  });

  it('keeps every user column bigint (P-22)', () => {
    for (const prop of ['last_saved_by', 'submitted_by']) {
      expect(col(KpiReport, prop)?.type).toBe('bigint');
    }
    expect(col(KpiReportHistory, 'sec_user_id')?.type).toBe('bigint');
  });

  it('declares every foreign key RESTRICT and names it', () => {
    expect(onDelete(KpiReport, 'kpi_year')).toBe('RESTRICT');
    expect(onDelete(KpiReport, 'org_unit')).toBe('RESTRICT');
    expect(onDelete(KpiReport, 'last_saved_by_user')).toBe('RESTRICT');
    expect(onDelete(KpiReportHistory, 'report')).toBe('RESTRICT');
    expect(onDelete(KpiReportHistory, 'user')).toBe('RESTRICT');
    expect(joins(KpiReport)).toEqual([
      ['kpi_year_id', 'FK_ikpir_kpi_year_id'],
      ['org_unit_id', 'FK_ikpir_org_unit_id'],
      ['last_saved_by', 'FK_ikpir_last_saved_by'],
    ]);
    expect(joins(KpiReportHistory)).toEqual([
      ['report_id', 'FK_ikpirh_report_id'],
      ['sec_user_id', 'FK_ikpirh_sec_user_id'],
    ]);
  });

  it('uses recorded_at, not created_at, for the history time (A-9) and stores the carnet (B-5)', () => {
    expect(col(KpiReportHistory, 'recorded_at')?.name).toBe('recorded_at');
    expect(col(KpiReportHistory, 'carnet')?.nullable).toBe(true);
    const names = storage.columns
      .filter((c) => c.target === KpiReportHistory)
      .map((c) => c.options.name);
    expect(names.filter((n) => n === 'created_at')).toHaveLength(0);
  });

  it('maps value as decimal(18,4) and the status/action enums', () => {
    expect(col(KpiReport, 'value')).toMatchObject({
      type: 'decimal',
      precision: 18,
      scale: 4,
      nullable: true,
    });
    expect(Object.values(col(KpiReport, 'status')?.enum as object)).toEqual([
      'DRAFT',
      'SUBMITTED',
    ]);
    expect(
      Object.values(col(KpiReportHistory, 'action')?.enum as object),
    ).toEqual(['SAVE_DRAFT', 'SUBMIT', 'REOPEN', 'ADMIN_EDIT']);
  });
});

describe('Shared contribution entity metadata (T-17, design 3.2)', () => {
  it('maps the two table names and extends AuditableEntity', () => {
    expect(table(KpiSharedContribution)).toBe(
      'institutional_kpi_shared_contributions',
    );
    expect(table(KpiSharedContributionUnit)).toBe(
      'institutional_kpi_shared_contribution_units',
    );
    expect(new KpiSharedContribution()).toBeInstanceOf(AuditableEntity);
    expect(new KpiSharedContributionUnit()).toBeInstanceOf(AuditableEntity);
  });

  it('maps value as decimal(18,4) NOT NULL and the description as required text', () => {
    expect(col(KpiSharedContribution, 'value')).toMatchObject({
      type: 'decimal',
      precision: 18,
      scale: 4,
    });
    expect(col(KpiSharedContribution, 'value')?.nullable).toBeUndefined();
    expect(col(KpiSharedContribution, 'description')?.type).toBe('text');
    expect(col(KpiSharedContribution, 'description')?.nullable).toBeUndefined();
  });

  it('keys the unit table on both columns and names every foreign key', () => {
    const primaries = storage.columns
      .filter(
        (c) => c.target === KpiSharedContributionUnit && c.options.primary,
      )
      .map((c) => c.propertyName);
    expect(primaries).toEqual(['shared_contribution_id', 'org_unit_id']);
    expect(joins(KpiSharedContribution)).toEqual([
      ['report_id', 'FK_ikpisc_report_id'],
    ]);
    expect(joins(KpiSharedContributionUnit)).toEqual([
      ['shared_contribution_id', 'FK_ikpiscu_contribution_id'],
      ['org_unit_id', 'FK_ikpiscu_org_unit_id'],
    ]);
  });

  it('cascades report to entry to unit and restricts the unit reference', () => {
    expect(onDelete(KpiSharedContribution, 'report')).toBe('CASCADE');
    expect(onDelete(KpiSharedContributionUnit, 'shared_contribution')).toBe(
      'CASCADE',
    );
    expect(onDelete(KpiSharedContributionUnit, 'org_unit')).toBe('RESTRICT');
  });
});

describe('Evidence entity metadata (T-22, design 3.2)', () => {
  it('maps the table, extends AuditableEntity and ships LINK columns only', () => {
    expect(table(KpiReportEvidence)).toBe('institutional_kpi_report_evidence');
    expect(new KpiReportEvidence()).toBeInstanceOf(AuditableEntity);
    expect(
      Object.values(col(KpiReportEvidence, 'kind')?.enum as object),
    ).toEqual(['LINK']);
    const props = storage.columns
      .filter((c) => c.target === KpiReportEvidence)
      .map((c) => c.propertyName);
    expect(props).toEqual(
      expect.arrayContaining([
        'report_id',
        'kind',
        'url',
        'label',
        'added_by',
        'added_at',
      ]),
    );
    expect(props).not.toContain('drive_item_id');
    expect(props).not.toContain('file_name');
  });

  it('url is NOT NULL varchar(2048), label is nullable varchar(255)', () => {
    expect(col(KpiReportEvidence, 'url')).toMatchObject({
      type: 'varchar',
      length: 2048,
    });
    expect(col(KpiReportEvidence, 'url')?.nullable).toBeUndefined();
    expect(col(KpiReportEvidence, 'label')).toMatchObject({
      length: 255,
      nullable: true,
    });
  });

  it('cascades from the report and names the foreign key', () => {
    expect(onDelete(KpiReportEvidence, 'report')).toBe('CASCADE');
    expect(joins(KpiReportEvidence)).toEqual([
      ['report_id', 'FK_ikpire_report_id'],
    ]);
  });
});
