// @akili-spec institutional-performance/kpi-reporting
import { ApiProperty } from '@nestjs/swagger';
import {
  Column,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { AuditableEntity } from '../../../shared/global-dto/auditable.entity';
import { KpiReport } from './kpi-report.entity';

/**
 * One shared contribution entry of a report (kpi-reporting design 3.2,
 * R-RPT-020): a value, a required description and the position it was entered
 * in. The report FK is CASCADE: entries live and die with their report row; the
 * write pipeline replaces them as a set. `value` comes back from mysql2 as a
 * string. The units it names are in `KpiSharedContributionUnit`.
 */
@Entity('institutional_kpi_shared_contributions')
@Index('idx_ikpisc_report_id', ['report_id'])
export class KpiSharedContribution extends AuditableEntity {
  @ApiProperty({ type: Number, name: 'id' })
  @PrimaryGeneratedColumn({ name: 'id', type: 'bigint' })
  id: number;

  @ApiProperty({ type: Number, name: 'report_id' })
  @Column({ name: 'report_id', type: 'bigint' })
  report_id: number;

  @ApiProperty({ type: String, name: 'value' })
  @Column({ name: 'value', type: 'decimal', precision: 18, scale: 4 })
  value: string;

  @ApiProperty({ type: String, name: 'description' })
  @Column({ name: 'description', type: 'text' })
  description: string;

  @ApiProperty({ type: Number, name: 'position' })
  @Column({ name: 'position', type: 'smallint' })
  position: number;

  @ManyToOne(() => KpiReport, { nullable: false, onDelete: 'CASCADE' })
  @JoinColumn({
    name: 'report_id',
    foreignKeyConstraintName: 'FK_ikpisc_report_id',
  })
  report?: KpiReport;
}
