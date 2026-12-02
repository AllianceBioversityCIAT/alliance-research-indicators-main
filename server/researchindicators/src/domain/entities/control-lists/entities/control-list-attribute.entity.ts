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
import { ControlList } from './control-list.entity';

export enum ControlListAttributeDataType {
  BOOLEAN = 'BOOLEAN',
  NUMBER = 'NUMBER',
  TEXT = 'TEXT',
  CHOICE = 'CHOICE',
}

/**
 * One typed attribute a list declares for its values (R-KPI-001; design.md
 * section 3.2). `attr_key` is unique within the list (`uq_cla_list_key`) and
 * immutable after create. Stored values live in `control_list_value_attributes`
 * as strings; `ControlListMetadataService` coerces them. The foreign key
 * to `control_lists` (CASCADE) is declared as a relation, named to match the
 * migration.
 */
@Entity('control_list_attributes')
@Index('uq_cla_list_key', ['list_id', 'attr_key'], { unique: true })
export class ControlListAttribute extends AuditableEntity {
  @ApiProperty({ type: Number, name: 'id' })
  @PrimaryGeneratedColumn({ name: 'id', type: 'bigint' })
  id: number;

  @ApiProperty({ type: Number, name: 'list_id' })
  @Column({ name: 'list_id', type: 'bigint' })
  list_id: number;

  @ApiProperty({ type: String, name: 'attr_key' })
  @Column({ name: 'attr_key', type: 'varchar', length: 50 })
  attr_key: string;

  @ApiProperty({ type: String, name: 'name' })
  @Column({ name: 'name', type: 'varchar', length: 150 })
  name: string;

  @ApiPropertyOptional({ type: String, name: 'description' })
  @Column({ name: 'description', type: 'varchar', length: 500, nullable: true })
  description?: string;

  @ApiProperty({ enum: ControlListAttributeDataType, name: 'data_type' })
  @Column({
    name: 'data_type',
    type: 'enum',
    enum: ControlListAttributeDataType,
  })
  data_type: ControlListAttributeDataType;

  @ApiPropertyOptional({ type: [String], name: 'choices' })
  @Column({ name: 'choices', type: 'json', nullable: true })
  choices?: string[] | null;

  // NUMBER only (JD-7). decimal comes back from mysql2 as a string.
  @ApiPropertyOptional({ type: String, name: 'min_value' })
  @Column({
    name: 'min_value',
    type: 'decimal',
    precision: 18,
    scale: 4,
    nullable: true,
  })
  min_value?: string | null;

  @ApiPropertyOptional({ type: String, name: 'max_value' })
  @Column({
    name: 'max_value',
    type: 'decimal',
    precision: 18,
    scale: 4,
    nullable: true,
  })
  max_value?: string | null;

  @ApiProperty({ type: Boolean, name: 'is_required' })
  @Column({ name: 'is_required', type: 'boolean', default: false })
  is_required: boolean;

  @ApiPropertyOptional({ type: String, name: 'default_value' })
  @Column({
    name: 'default_value',
    type: 'varchar',
    length: 500,
    nullable: true,
  })
  default_value?: string | null;

  // Only seed migrations set it; the API never does.
  @ApiProperty({ type: Boolean, name: 'is_system' })
  @Column({ name: 'is_system', type: 'boolean', default: false })
  is_system: boolean;

  @ApiProperty({ type: Number, name: 'display_order' })
  @Column({ name: 'display_order', type: 'int', default: 0 })
  display_order: number;

  @ManyToOne(() => ControlList, { nullable: false, onDelete: 'CASCADE' })
  @JoinColumn({
    name: 'list_id',
    foreignKeyConstraintName: 'FK_control_list_attributes_list_id',
  })
  list?: ControlList;
}
