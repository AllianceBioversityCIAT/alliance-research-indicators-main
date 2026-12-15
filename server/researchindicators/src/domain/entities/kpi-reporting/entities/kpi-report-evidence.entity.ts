// @akili-spec institutional-performance/kpi-reporting
import { ApiProperty } from '@nestjs/swagger';
import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { AuditableEntity } from '../../../shared/global-dto/auditable.entity';
import { KpiReport } from './kpi-report.entity';

/** Kind of an evidence item. Only `LINK` exists until file upload (T-21) is reopened. */
export enum KpiEvidenceKind {
  LINK = 'LINK',
}

/**
 * One evidence item of a report (kpi-reporting design 3.2, R-RPT-023). LINK
 * columns only (scope change 2026-12-15). The report FK is CASCADE: items live
 * and die with their report row; the write pipeline replaces them as a set and
 * a detached item's row is deleted.
 */
@Entity('institutional_kpi_report_evidence')
@Index('idx_ikpire_report_id', ['report_id'])
export class KpiReportEvidence extends AuditableEntity {
  @ApiProperty({ type: Number, name: 'id' })
  @PrimaryGeneratedColumn({ name: 'id', type: 'bigint' })
  id: number;

  @ApiProperty({ type: Number, name: 'report_id' })
  @Column({ name: 'report_id', type: 'bigint' })
  report_id: number;

  @ApiProperty({ enum: KpiEvidenceKind, name: 'kind' })
  @Column({
    name: 'kind',
    type: 'enum',
    enum: KpiEvidenceKind,
    default: KpiEvidenceKind.LINK,
  })
  kind: KpiEvidenceKind;

  @ApiProperty({ type: String, name: 'url' })
  @Column({ name: 'url', type: 'varchar', length: 2048 })
  url: string;

  @ApiProperty({ type: String, name: 'label', nullable: true })
  @Column({ name: 'label', type: 'varchar', length: 255, nullable: true })
  label: string | null;

  @ApiProperty({ type: Number, name: 'added_by' })
  @Column({ name: 'added_by', type: 'bigint' })
  added_by: number;

  @ApiProperty({ type: Date, name: 'added_at' })
  @CreateDateColumn({ name: 'added_at', type: 'datetime', precision: 6 })
  added_at: Date;

  @ManyToOne(() => KpiReport, { nullable: false, onDelete: 'CASCADE' })
  @JoinColumn({
    name: 'report_id',
    foreignKeyConstraintName: 'FK_ikpire_report_id',
  })
  report?: KpiReport;
}
