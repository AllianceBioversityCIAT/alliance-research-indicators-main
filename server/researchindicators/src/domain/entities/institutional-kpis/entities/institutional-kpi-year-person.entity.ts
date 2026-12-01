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
import { AllianceUserStaff } from '../../alliance-user-staff/entities/alliance-user-staff.entity';
import { KpiPersonRole } from '../institutional-kpis.types';
import { InstitutionalKpiYear } from './institutional-kpi-year.entity';

/**
 * One owner or custodian of a KPI year (design section 3.1, R-KPI-005). Only
 * the staff carnet is stored. The KPI-year foreign key is CASCADE; the staff
 * foreign key is RESTRICT.
 */
@Entity('institutional_kpi_year_people')
@Index('uq_ikpip_year_role_carnet', ['kpi_year_id', 'role', 'staff_carnet'], {
  unique: true,
})
@Index('idx_ikpip_staff', ['staff_carnet'])
export class InstitutionalKpiYearPerson extends AuditableEntity {
  @ApiProperty({ type: Number, name: 'id' })
  @PrimaryGeneratedColumn({ name: 'id', type: 'bigint' })
  id: number;

  @ApiProperty({ type: Number, name: 'kpi_year_id' })
  @Column({ name: 'kpi_year_id', type: 'bigint' })
  kpi_year_id: number;

  @ApiProperty({ enum: KpiPersonRole, name: 'role' })
  @Column({ name: 'role', type: 'enum', enum: KpiPersonRole })
  role: KpiPersonRole;

  @ApiProperty({ type: String, name: 'staff_carnet' })
  @Column({ name: 'staff_carnet', type: 'varchar', length: 10 })
  staff_carnet: string;

  @ApiProperty({ type: Number, name: 'position' })
  @Column({ name: 'position', type: 'int' })
  position: number;

  @ManyToOne(() => InstitutionalKpiYear, {
    nullable: false,
    onDelete: 'CASCADE',
  })
  @JoinColumn({
    name: 'kpi_year_id',
    foreignKeyConstraintName: 'FK_ikpip_kpi_year_id',
  })
  kpi_year?: InstitutionalKpiYear;

  @ManyToOne(() => AllianceUserStaff, { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({
    name: 'staff_carnet',
    referencedColumnName: 'carnet',
    foreignKeyConstraintName: 'FK_ikpip_staff_carnet',
  })
  staff?: AllianceUserStaff;
}
