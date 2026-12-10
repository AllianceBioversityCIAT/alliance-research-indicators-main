// @akili-spec institutional-performance/kpi-reporting
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  Column,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { AuditableEntity } from '../../../shared/global-dto/auditable.entity';
import { InstitutionalKpiYear } from '../../institutional-kpis/entities/institutional-kpi-year.entity';
import { OrgUnit } from '../../organizational-structure/entities/org-unit.entity';
import { SecUserEntity } from '../../users/entities/sec-user.entity';
import { KpiReportStatus } from '../kpi-reporting.types';

/**
 * One report per KPI-year and unit (kpi-reporting design 3.2, R-RPT-005).
 * *Not started* is the absence of a row. `uq_kpi_report_year_unit` is the
 * database backstop for "at most one report" (NFR-RPT-003); every foreign key
 * is RESTRICT. User columns are `bigint` because `sec_users.sec_user_id` is
 * (P-22). `value` comes back from mysql2 as a string.
 */
@Entity('institutional_kpi_reports')
@Index('uq_kpi_report_year_unit', ['kpi_year_id', 'org_unit_id'], {
  unique: true,
})
@Index('idx_ikpir_org_unit', ['org_unit_id'])
@Index('idx_ikpir_last_saved_by', ['last_saved_by'])
export class KpiReport extends AuditableEntity {
  @ApiProperty({ type: Number, name: 'id' })
  @PrimaryGeneratedColumn({ name: 'id', type: 'bigint' })
  id: number;

  @ApiProperty({ type: Number, name: 'kpi_year_id' })
  @Column({ name: 'kpi_year_id', type: 'bigint' })
  kpi_year_id: number;

  @ApiProperty({ type: Number, name: 'org_unit_id' })
  @Column({ name: 'org_unit_id', type: 'bigint' })
  org_unit_id: number;

  @ApiProperty({ enum: KpiReportStatus, name: 'status' })
  @Column({
    name: 'status',
    type: 'enum',
    enum: KpiReportStatus,
    default: KpiReportStatus.DRAFT,
  })
  status: KpiReportStatus;

  @ApiPropertyOptional({ type: String, name: 'value' })
  @Column({
    name: 'value',
    type: 'decimal',
    precision: 18,
    scale: 4,
    nullable: true,
  })
  value?: string | null;

  @ApiPropertyOptional({ type: String, name: 'description' })
  @Column({ name: 'description', type: 'text', nullable: true })
  description?: string | null;

  @ApiProperty({ type: Number, name: 'row_version' })
  @Column({ name: 'row_version', type: 'int', default: 1 })
  row_version: number;

  @ApiProperty({ type: Number, name: 'last_saved_by' })
  @Column({ name: 'last_saved_by', type: 'bigint' })
  last_saved_by: number;

  @ApiProperty({ type: Date, name: 'last_saved_at' })
  @Column({ name: 'last_saved_at', type: 'datetime' })
  last_saved_at: Date;

  @ApiProperty({ type: String, name: 'last_saved_capacity' })
  @Column({ name: 'last_saved_capacity', type: 'varchar', length: 16 })
  last_saved_capacity: string;

  @ApiPropertyOptional({ type: Number, name: 'submitted_by' })
  @Column({ name: 'submitted_by', type: 'bigint', nullable: true })
  submitted_by?: number | null;

  @ApiPropertyOptional({ type: Date, name: 'submitted_at' })
  @Column({ name: 'submitted_at', type: 'datetime', nullable: true })
  submitted_at?: Date | null;

  @ManyToOne(() => InstitutionalKpiYear, {
    nullable: false,
    onDelete: 'RESTRICT',
  })
  @JoinColumn({
    name: 'kpi_year_id',
    foreignKeyConstraintName: 'FK_ikpir_kpi_year_id',
  })
  kpi_year?: InstitutionalKpiYear;

  @ManyToOne(() => OrgUnit, { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({
    name: 'org_unit_id',
    foreignKeyConstraintName: 'FK_ikpir_org_unit_id',
  })
  org_unit?: OrgUnit;

  @ManyToOne(() => SecUserEntity, { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({
    name: 'last_saved_by',
    foreignKeyConstraintName: 'FK_ikpir_last_saved_by',
  })
  last_saved_by_user?: SecUserEntity;
}
