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
import { Portfolio } from '../../portfolios/entities/portfolio.entity';

/**
 * Permanent KPI identity (design section 3.1, R-KPI-005). The number and the
 * code are unique per portfolio and are never reused: identity rows are never
 * deleted, only the per-year rows are.
 */
@Entity('institutional_kpis')
@Index('uq_ikpi_portfolio_number', ['portfolio_id', 'number'], { unique: true })
@Index('uq_ikpi_portfolio_code', ['portfolio_id', 'code'], { unique: true })
export class InstitutionalKpi extends AuditableEntity {
  @ApiProperty({ type: Number, name: 'id' })
  @PrimaryGeneratedColumn({ name: 'id', type: 'bigint' })
  id: number;

  @ApiProperty({ type: Number, name: 'portfolio_id' })
  @Column({ name: 'portfolio_id', type: 'bigint' })
  portfolio_id: number;

  @ApiProperty({ type: Number, name: 'number' })
  @Column({ name: 'number', type: 'int' })
  number: number;

  @ApiProperty({ type: String, name: 'code' })
  @Column({ name: 'code', type: 'varchar', length: 12 })
  code: string;

  @ManyToOne(() => Portfolio, { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({
    name: 'portfolio_id',
    foreignKeyConstraintName: 'FK_ikpi_portfolio_id',
  })
  portfolio?: Portfolio;
}
