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
import { OrgUnit } from '../../organizational-structure/entities/org-unit.entity';
import { InstitutionalKpiYear } from './institutional-kpi-year.entity';

/**
 * One organizational unit attached to a KPI year, with its optional target
 * (design section 3.1). The KPI-year foreign key is CASCADE; the unit foreign
 * key is RESTRICT. `unit_target` comes back from mysql2 as a string.
 */
@Entity('institutional_kpi_year_units')
@Index('uq_ikpiu_year_unit', ['kpi_year_id', 'org_unit_id'], { unique: true })
@Index('idx_ikpiu_org_unit', ['org_unit_id'])
export class InstitutionalKpiYearUnit extends AuditableEntity {
  @ApiProperty({ type: Number, name: 'id' })
  @PrimaryGeneratedColumn({ name: 'id', type: 'bigint' })
  id: number;

  @ApiProperty({ type: Number, name: 'kpi_year_id' })
  @Column({ name: 'kpi_year_id', type: 'bigint' })
  kpi_year_id: number;

  @ApiProperty({ type: Number, name: 'org_unit_id' })
  @Column({ name: 'org_unit_id', type: 'bigint' })
  org_unit_id: number;

  @ApiPropertyOptional({ type: String, name: 'unit_target' })
  @Column({
    name: 'unit_target',
    type: 'decimal',
    precision: 18,
    scale: 4,
    nullable: true,
  })
  unit_target?: string | null;

  @ApiProperty({ type: Number, name: 'position' })
  @Column({ name: 'position', type: 'int' })
  position: number;

  @ManyToOne(() => InstitutionalKpiYear, {
    nullable: false,
    onDelete: 'CASCADE',
  })
  @JoinColumn({
    name: 'kpi_year_id',
    foreignKeyConstraintName: 'FK_ikpiu_kpi_year_id',
  })
  kpi_year?: InstitutionalKpiYear;

  @ManyToOne(() => OrgUnit, { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({
    name: 'org_unit_id',
    foreignKeyConstraintName: 'FK_ikpiu_org_unit_id',
  })
  org_unit?: OrgUnit;
}
