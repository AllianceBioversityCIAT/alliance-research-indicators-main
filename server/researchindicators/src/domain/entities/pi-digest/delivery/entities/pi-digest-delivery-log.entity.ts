// @akili-spec changes/pi-activity-digest/pi-digest-schedule
import {
  Column,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { AuditableEntity } from '../../../../shared/global-dto/auditable.entity';
import { PiDigestRun } from './pi-digest-run.entity';

/**
 * Append-only delivery log (design §3.2). DATETIME columns hold UTC and are
 * written and read as raw UTC strings by the repository (DD-4).
 */
@Entity('pi_digest_delivery_log')
@Index('idx_pi_digest_delivery_log_env_carnet', [
  'environment',
  'carnet',
  'status',
  'period_end',
])
@Index('idx_pi_digest_delivery_log_run', ['pi_digest_run_id'])
export class PiDigestDeliveryLog extends AuditableEntity {
  @PrimaryGeneratedColumn({
    type: 'bigint',
    name: 'pi_digest_delivery_log_id',
  })
  pi_digest_delivery_log_id!: number;

  @Column({ type: 'bigint', name: 'pi_digest_run_id', nullable: false })
  pi_digest_run_id!: number;

  @ManyToOne(() => PiDigestRun, { nullable: false })
  @JoinColumn({
    name: 'pi_digest_run_id',
    foreignKeyConstraintName: 'FK_pi_digest_delivery_log_run',
  })
  run?: PiDigestRun;

  @Column({ type: 'varchar', name: 'environment', length: 8, nullable: false })
  environment!: string;

  @Column({ type: 'varchar', name: 'carnet', length: 64, nullable: false })
  carnet!: string;

  @Column({ type: 'bigint', name: 'sec_user_id', nullable: true })
  sec_user_id?: number | null;

  @Column({
    type: 'datetime',
    name: 'period_start',
    precision: 3,
    nullable: false,
  })
  period_start!: Date;

  @Column({
    type: 'datetime',
    name: 'period_end',
    precision: 3,
    nullable: false,
  })
  period_end!: Date;

  @Column({ type: 'datetime', name: 'sent_at', precision: 3, nullable: false })
  sent_at!: Date;

  @Column({ type: 'varchar', name: 'subject', length: 512, nullable: true })
  subject?: string | null;

  @Column({ type: 'json', name: 'to_emails', nullable: false })
  to_emails!: string[];

  @Column({ type: 'json', name: 'cc_emails', nullable: false })
  cc_emails!: string[];

  @Column({ type: 'json', name: 'intended_to_emails', nullable: false })
  intended_to_emails!: string[];

  @Column({ type: 'json', name: 'intended_cc_emails', nullable: false })
  intended_cc_emails!: string[];

  @Column({ type: 'varchar', name: 'status', length: 16, nullable: false })
  status!: string;

  @Column({ type: 'text', name: 'error_message', nullable: true })
  error_message?: string | null;

  @Column({ type: 'json', name: 'content_snapshot', nullable: true })
  content_snapshot?: Record<string, unknown> | null;
}
