import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  Column,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryColumn,
} from 'typeorm';
import { AuditableEntity } from '../../../shared/global-dto/auditable.entity';
import { ControlListValue } from './control-list-value.entity';
import { ControlListAttribute } from './control-list-attribute.entity';

/**
 * The stored metadata of one value for one attribute (R-KPI-002; design.md
 * section 3.2). Composite primary key (`value_id`, `attribute_id`); both
 * foreign keys CASCADE, declared as relations named to match the migration. The
 * value is a string; `ControlListMetadataService` coerces it by the
 * attribute's data type.
 */
@Entity('control_list_value_attributes')
@Index('idx_clva_attribute', ['attribute_id'])
export class ControlListValueAttribute extends AuditableEntity {
  @ApiProperty({ type: Number, name: 'value_id' })
  @PrimaryColumn({ name: 'value_id', type: 'bigint' })
  value_id: number;

  @ApiProperty({ type: Number, name: 'attribute_id' })
  @PrimaryColumn({ name: 'attribute_id', type: 'bigint' })
  attribute_id: number;

  @ApiPropertyOptional({ type: String, name: 'value' })
  @Column({ name: 'value', type: 'varchar', length: 500, nullable: true })
  value?: string | null;

  @ManyToOne(() => ControlListValue, { nullable: false, onDelete: 'CASCADE' })
  @JoinColumn({
    name: 'value_id',
    foreignKeyConstraintName: 'FK_control_list_value_attributes_value_id',
  })
  controlListValue?: ControlListValue;

  @ManyToOne(() => ControlListAttribute, {
    nullable: false,
    onDelete: 'CASCADE',
  })
  @JoinColumn({
    name: 'attribute_id',
    foreignKeyConstraintName: 'FK_control_list_value_attributes_attribute_id',
  })
  attribute?: ControlListAttribute;
}
