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

/**
 * Reporting deadline per portfolio and year (R-KPI-017), free text.
 */
@Entity('institutional_kpi_year_settings')
@Index('uq_ikpis_portfolio_year', ['portfolio_id', 'year'], { unique: true })
export class InstitutionalKpiYearSetting extends AuditableEntity {
  @ApiProperty({ type: Number, name: 'id' })
  @PrimaryGeneratedColumn({ name: 'id', type: 'bigint' })
  id: number;

  @ApiProperty({ type: Number, name: 'portfolio_id' })
  @Column({ name: 'portfolio_id', type: 'bigint' })
  portfolio_id: number;

  @ApiProperty({ type: Number, name: 'year' })
  @Column({ name: 'year', type: 'smallint' })
  year: number;

  @ApiPropertyOptional({ type: String, name: 'reporting_deadline' })
  @Column({
    name: 'reporting_deadline',
    type: 'varchar',
    length: 200,
    nullable: true,
  })
  reporting_deadline?: string | null;

  @ManyToOne(() => Portfolio, { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({
    name: 'portfolio_id',
    foreignKeyConstraintName: 'FK_ikpis_portfolio_id',
  })
  portfolio?: Portfolio;
}
