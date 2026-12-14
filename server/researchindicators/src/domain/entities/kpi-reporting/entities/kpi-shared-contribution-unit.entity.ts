// @akili-spec institutional-performance/kpi-reporting
import { ApiProperty } from '@nestjs/swagger';
import { Entity, Index, JoinColumn, ManyToOne, PrimaryColumn } from 'typeorm';
import { AuditableEntity } from '../../../shared/global-dto/auditable.entity';
import { OrgUnit } from '../../organizational-structure/entities/org-unit.entity';
import { KpiSharedContribution } from './kpi-shared-contribution.entity';

/**
 * A unit named by a shared contribution entry (design 3.2). Primary key on
 * both columns. The entry FK is CASCADE, the unit FK is RESTRICT. The rule that
 * an entry cannot name the report's own unit lives in the service, not here.
 */
@Entity('institutional_kpi_shared_contribution_units')
@Index('idx_ikpiscu_org_unit', ['org_unit_id'])
export class KpiSharedContributionUnit extends AuditableEntity {
  @ApiProperty({ type: Number, name: 'shared_contribution_id' })
  @PrimaryColumn({ name: 'shared_contribution_id', type: 'bigint' })
  shared_contribution_id: number;

  @ApiProperty({ type: Number, name: 'org_unit_id' })
  @PrimaryColumn({ name: 'org_unit_id', type: 'bigint' })
  org_unit_id: number;

  @ManyToOne(() => KpiSharedContribution, {
    nullable: false,
    onDelete: 'CASCADE',
  })
  @JoinColumn({
    name: 'shared_contribution_id',
    foreignKeyConstraintName: 'FK_ikpiscu_contribution_id',
  })
  shared_contribution?: KpiSharedContribution;

  @ManyToOne(() => OrgUnit, { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({
    name: 'org_unit_id',
    foreignKeyConstraintName: 'FK_ikpiscu_org_unit_id',
  })
  org_unit?: OrgUnit;
}
