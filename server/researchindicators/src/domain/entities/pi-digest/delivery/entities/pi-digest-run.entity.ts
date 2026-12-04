// @akili-spec changes/pi-activity-digest/pi-digest-schedule
import { Column, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';
import { AuditableEntity } from '../../../../shared/global-dto/auditable.entity';

/**
 * One row per claimed slot and environment (design §3.1). The explicit
 * DATETIME columns hold UTC and are written and read by the repository as raw
 * UTC strings, never as `Date` (DD-4); the entity only maps them.
 */
@Entity('pi_digest_runs')
@Index('uq_pi_digest_runs_slot_env', ['slot_at', 'environment'], {
  unique: true,
})
@Index('idx_pi_digest_runs_env_started', ['environment', 'started_at'])
export class PiDigestRun extends AuditableEntity {
  @PrimaryGeneratedColumn({ type: 'bigint', name: 'pi_digest_run_id' })
  pi_digest_run_id!: number;

  @Column({ type: 'datetime', name: 'slot_at', precision: 3, nullable: false })
  slot_at!: Date;

  @Column({ type: 'varchar', name: 'environment', length: 8, nullable: false })
  environment!: string;

  @Column({ type: 'varchar', name: 'frequency', length: 16, nullable: false })
  frequency!: string;

  @Column({ type: 'varchar', name: 'timezone', length: 64, nullable: false })
  timezone!: string;

  @Column({
    type: 'datetime',
    name: 'started_at',
    precision: 3,
    nullable: false,
  })
  started_at!: Date;

  @Column({
    type: 'datetime',
    name: 'finished_at',
    precision: 3,
    nullable: true,
  })
  finished_at?: Date | null;

  @Column({ type: 'varchar', name: 'status', length: 16, nullable: false })
  status!: string;

  @Column({ type: 'text', name: 'error_message', nullable: true })
  error_message?: string | null;

  @Column({ type: 'int', name: 'pi_count', nullable: true })
  pi_count?: number | null;

  @Column({ type: 'int', name: 'sent_count', nullable: true })
  sent_count?: number | null;

  @Column({ type: 'int', name: 'failed_count', nullable: true })
  failed_count?: number | null;
}
