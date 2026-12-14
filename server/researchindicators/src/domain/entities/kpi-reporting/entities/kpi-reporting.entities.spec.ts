// @akili-spec institutional-performance/kpi-reporting
import { getMetadataArgsStorage } from 'typeorm';
import { AuditableEntity } from '../../../shared/global-dto/auditable.entity';
import { KpiReport } from './kpi-report.entity';
import { KpiReportHistory } from './kpi-report-history.entity';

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
