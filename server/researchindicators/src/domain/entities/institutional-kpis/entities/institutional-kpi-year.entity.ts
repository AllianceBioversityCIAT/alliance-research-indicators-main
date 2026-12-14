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
import { Portfolio } from '../../portfolios/entities/portfolio.entity';
import { ControlListValue } from '../../control-lists/entities/control-list-value.entity';
import { FrameworkElement } from '../../strategy-framework/entities/framework-element.entity';
import { InstitutionalObjective } from '../../strategy-framework/entities/institutional-objective.entity';
import { KpiTargetMode, KpiYearStatus } from '../institutional-kpis.types';
import { InstitutionalKpi } from './institutional-kpi.entity';

/**
 * One KPI's row for one portfolio and year (design section 3.1, 3.3). Removed
 * physically on delete (R-KPI-013). Decimal columns come back from mysql2 as
 * strings. `portfolio_id` must equal the KPI's; the write service checks it.
 */
@Entity('institutional_kpi_years')
@Index('uq_ikpiy_kpi_year', ['kpi_id', 'year'], { unique: true })
@Index('idx_ikpiy_portfolio_year', ['portfolio_id', 'year'])
@Index('idx_ikpiy_indicator_year', ['indicator_element_id', 'year'])
@Index('idx_ikpiy_portfolio_year_status', ['portfolio_id', 'year', 'status'])
export class InstitutionalKpiYear extends AuditableEntity {
  @ApiProperty({ type: Number, name: 'id' })
  @PrimaryGeneratedColumn({ name: 'id', type: 'bigint' })
  id: number;

  @ApiProperty({ type: Number, name: 'kpi_id' })
  @Column({ name: 'kpi_id', type: 'bigint' })
  kpi_id: number;

  @ApiProperty({ type: Number, name: 'portfolio_id' })
  @Column({ name: 'portfolio_id', type: 'bigint' })
  portfolio_id: number;

  @ApiProperty({ type: Number, name: 'year' })
  @Column({ name: 'year', type: 'smallint' })
  year: number;

  @ApiProperty({ type: Number, name: 'indicator_element_id' })
  @Column({ name: 'indicator_element_id', type: 'bigint' })
  indicator_element_id: number;

  @ApiPropertyOptional({ type: Number, name: 'objective_id' })
  @Column({ name: 'objective_id', type: 'bigint', nullable: true })
  objective_id?: number | null;

  @ApiProperty({ type: String, name: 'statement' })
  @Column({ name: 'statement', type: 'varchar', length: 500 })
  statement: string;

  @ApiPropertyOptional({ type: String, name: 'calculation_method' })
  @Column({ name: 'calculation_method', type: 'text', nullable: true })
  calculation_method?: string | null;

  @ApiPropertyOptional({ type: Number, name: 'unit_value_id' })
  @Column({ name: 'unit_value_id', type: 'bigint', nullable: true })
  unit_value_id?: number | null;

  @ApiPropertyOptional({ type: Number, name: 'direction_value_id' })
  @Column({ name: 'direction_value_id', type: 'bigint', nullable: true })
  direction_value_id?: number | null;

  @ApiPropertyOptional({ type: Number, name: 'frequency_value_id' })
  @Column({ name: 'frequency_value_id', type: 'bigint', nullable: true })
  frequency_value_id?: number | null;

  @ApiPropertyOptional({ type: Number, name: 'level_value_id' })
  @Column({ name: 'level_value_id', type: 'bigint', nullable: true })
  level_value_id?: number | null;

  @ApiPropertyOptional({ type: String, name: 'baseline' })
  @Column({ name: 'baseline', type: 'varchar', length: 100, nullable: true })
  baseline?: string | null;

  @ApiPropertyOptional({ type: String, name: 'target_value' })
  @Column({
    name: 'target_value',
    type: 'decimal',
    precision: 18,
    scale: 4,
    nullable: true,
  })
  target_value?: string | null;

  @ApiPropertyOptional({ type: String, name: 'previous_target' })
  @Column({
    name: 'previous_target',
    type: 'decimal',
    precision: 18,
    scale: 4,
    nullable: true,
  })
  previous_target?: string | null;

  @ApiProperty({ enum: KpiTargetMode, name: 'target_mode' })
  @Column({
    name: 'target_mode',
    type: 'enum',
    enum: KpiTargetMode,
    default: KpiTargetMode.ORGANIZATION,
  })
  target_mode: KpiTargetMode;

  @ApiPropertyOptional({ type: Boolean, name: 'present_to_smt' })
  @Column({ name: 'present_to_smt', type: 'boolean', nullable: true })
  present_to_smt?: boolean | null;

  @ApiProperty({ type: Boolean, name: 'joint_reporting' })
  @Column({ name: 'joint_reporting', type: 'boolean', default: false })
  joint_reporting: boolean;

  @ApiPropertyOptional({ type: String, name: 'data_source' })
  @Column({ name: 'data_source', type: 'varchar', length: 500, nullable: true })
  data_source?: string | null;

  @ApiPropertyOptional({ type: String, name: 'evidence' })
  @Column({ name: 'evidence', type: 'varchar', length: 500, nullable: true })
  evidence?: string | null;

  @ApiPropertyOptional({ type: String, name: 'comments' })
  @Column({ name: 'comments', type: 'text', nullable: true })
  comments?: string | null;

  @ApiPropertyOptional({ type: String, name: 'readiness' })
  @Column({ name: 'readiness', type: 'varchar', length: 500, nullable: true })
  readiness?: string | null;

  @ApiPropertyOptional({ type: String, name: 'legacy_owner_text' })
  @Column({
    name: 'legacy_owner_text',
    type: 'varchar',
    length: 500,
    nullable: true,
  })
  legacy_owner_text?: string | null;

  @ApiProperty({ enum: KpiYearStatus, name: 'status' })
  @Column({
    name: 'status',
    type: 'enum',
    enum: KpiYearStatus,
    default: KpiYearStatus.DRAFT,
  })
  status: KpiYearStatus;

  @ApiProperty({ type: Number, name: 'row_version' })
  @Column({ name: 'row_version', type: 'int', default: 1 })
  row_version: number;

  @ManyToOne(() => InstitutionalKpi, { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'kpi_id', foreignKeyConstraintName: 'FK_ikpiy_kpi_id' })
  kpi?: InstitutionalKpi;

  @ManyToOne(() => Portfolio, { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({
    name: 'portfolio_id',
    foreignKeyConstraintName: 'FK_ikpiy_portfolio_id',
  })
  portfolio?: Portfolio;

  @ManyToOne(() => FrameworkElement, { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({
    name: 'indicator_element_id',
    foreignKeyConstraintName: 'FK_ikpiy_indicator_element_id',
  })
  indicator_element?: FrameworkElement;

  @ManyToOne(() => InstitutionalObjective, {
    nullable: true,
    onDelete: 'RESTRICT',
  })
  @JoinColumn({
    name: 'objective_id',
    foreignKeyConstraintName: 'FK_ikpiy_objective_id',
  })
  objective?: InstitutionalObjective;

  @ManyToOne(() => ControlListValue, { nullable: true, onDelete: 'RESTRICT' })
  @JoinColumn({
    name: 'unit_value_id',
    foreignKeyConstraintName: 'FK_ikpiy_unit_value_id',
  })
  unit_value?: ControlListValue;

  @ManyToOne(() => ControlListValue, { nullable: true, onDelete: 'RESTRICT' })
  @JoinColumn({
    name: 'direction_value_id',
    foreignKeyConstraintName: 'FK_ikpiy_direction_value_id',
  })
  direction_value?: ControlListValue;

  @ManyToOne(() => ControlListValue, { nullable: true, onDelete: 'RESTRICT' })
  @JoinColumn({
    name: 'frequency_value_id',
    foreignKeyConstraintName: 'FK_ikpiy_frequency_value_id',
  })
  frequency_value?: ControlListValue;

  @ManyToOne(() => ControlListValue, { nullable: true, onDelete: 'RESTRICT' })
  @JoinColumn({
    name: 'level_value_id',
    foreignKeyConstraintName: 'FK_ikpiy_level_value_id',
  })
  level_value?: ControlListValue;
}
