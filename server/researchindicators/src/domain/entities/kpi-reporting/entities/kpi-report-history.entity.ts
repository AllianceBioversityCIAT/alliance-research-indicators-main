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
import { SecUserEntity } from '../../users/entities/sec-user.entity';
import { KpiReportAction } from '../kpi-reporting.types';
import { KpiReport } from './kpi-report.entity';

/**
 * Append-only report history (R-RPT-009; same pattern as `org_unit_change_log`).
 * Person name and carnet are snapshotted so the history reads correctly after
 * the user leaves (B-5). The time column is `recorded_at`, NOT `created_at`,
 * which `AuditableEntity` already maps (A-9). `changes` is `{ field: { old,
 * new } }`. The report FK is RESTRICT: reports are never deleted while history
 * exists.
 */
@Entity('institutional_kpi_report_history')
@Index('idx_ikpirh_report_id', ['report_id'])
@Index('idx_ikpirh_sec_user_id', ['sec_user_id'])
export class KpiReportHistory extends AuditableEntity {
  @ApiProperty({ type: Number, name: 'id' })
  @PrimaryGeneratedColumn({ name: 'id', type: 'bigint' })
  id: number;

  @ApiProperty({ type: Number, name: 'report_id' })
  @Column({ name: 'report_id', type: 'bigint' })
  report_id: number;

  @ApiProperty({ enum: KpiReportAction, name: 'action' })
  @Column({ name: 'action', type: 'enum', enum: KpiReportAction })
  action: KpiReportAction;

  @ApiProperty({ type: Number, name: 'sec_user_id' })
  @Column({ name: 'sec_user_id', type: 'bigint' })
  sec_user_id: number;

  @ApiProperty({ type: String, name: 'user_name' })
  @Column({ name: 'user_name', type: 'varchar', length: 255 })
  user_name: string;

  @ApiPropertyOptional({ type: String, name: 'carnet' })
  @Column({ name: 'carnet', type: 'varchar', length: 10, nullable: true })
  carnet?: string | null;

  @ApiProperty({ type: String, name: 'capacity' })
  @Column({ name: 'capacity', type: 'varchar', length: 64 })
  capacity: string;

  @ApiProperty({ type: Object, name: 'changes' })
  @Column({ name: 'changes', type: 'json' })
  changes: Record<string, { old: unknown; new: unknown }>;

  @ApiProperty({ type: Date, name: 'recorded_at' })
  @Column({
    name: 'recorded_at',
    type: 'datetime',
    precision: 3,
    default: () => 'CURRENT_TIMESTAMP(3)',
  })
  recorded_at: Date;

  @ManyToOne(() => KpiReport, { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({
    name: 'report_id',
    foreignKeyConstraintName: 'FK_ikpirh_report_id',
  })
  report?: KpiReport;

  @ManyToOne(() => SecUserEntity, { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({
    name: 'sec_user_id',
    foreignKeyConstraintName: 'FK_ikpirh_sec_user_id',
  })
  user?: SecUserEntity;
}
