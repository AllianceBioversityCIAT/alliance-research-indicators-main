import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Column, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';
import { AuditableEntity } from '../../../shared/global-dto/auditable.entity';
import { KpiChangeAction } from '../institutional-kpis.types';

/**
 * Append-only change log (R-KPI-014; mirrors `org_unit_change_log`). `kpi_id`
 * has NO foreign key so the rows survive a physical delete; `deadline` rows
 * have a NULL `kpi_id`. A `delete` row holds every field as
 * `{old: <value>, new: null}`. `created_by` / `created_at` are the who and
 * when; the log is never updated.
 */
@Entity('institutional_kpi_change_log')
@Index('idx_ikpicl_portfolio_year_kpi', ['portfolio_id', 'year', 'kpi_id'])
export class InstitutionalKpiChangeLog extends AuditableEntity {
  @ApiProperty({ type: Number, name: 'id' })
  @PrimaryGeneratedColumn({ name: 'id', type: 'bigint' })
  id: number;

  @ApiPropertyOptional({ type: Number, name: 'kpi_id' })
  @Column({ name: 'kpi_id', type: 'bigint', nullable: true })
  kpi_id?: number | null;

  @ApiProperty({ type: Number, name: 'portfolio_id' })
  @Column({ name: 'portfolio_id', type: 'bigint' })
  portfolio_id: number;

  @ApiProperty({ type: Number, name: 'year' })
  @Column({ name: 'year', type: 'smallint' })
  year: number;

  @ApiProperty({ type: String, name: 'action' })
  @Column({
    name: 'action',
    type: 'enum',
    enum: [
      'seed',
      'create',
      'update',
      'move',
      'delete',
      'carry_forward',
      'deadline',
      'publish',
      'unpublish',
    ],
  })
  action: KpiChangeAction;

  @ApiProperty({ type: Object, name: 'changes' })
  @Column({ name: 'changes', type: 'json' })
  changes: Record<string, { old: unknown; new: unknown }>;
}
