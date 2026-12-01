import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import type { Cycle } from '../../cycles/entities/cycle.entity.js';
import type { User } from '../../users/entities/user.entity.js';
import { TransactionCategory } from './transaction.entity.js';

/**
 * Server-side trace of a transaction created offline that the server refused
 * when the queue synced it (HU-30, INSTRUCTIONS.md Section 6): e.g. its cycle
 * was closed meanwhile. Lets the admin see a real-world sale/expense that
 * never made it into the system even if the operator's device is lost.
 *
 * A trace, not a transaction: it lives outside `transactions`, so no
 * financial total (ingresos/egresos/utilidad, cycle snapshot, dashboard)
 * can ever include it. Append-only, like the audit log.
 */
@Entity('offline_rejections')
@Index(['companyId', 'offlineUuid'], { unique: true })
@Index(['companyId', 'rejectedAt'])
export class OfflineRejection {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  companyId: string;

  @Column({ type: 'uuid' })
  offlineUuid: string;

  /** Who created it offline. */
  @Column({ type: 'uuid' })
  userId: string;

  @ManyToOne('User', { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'userId' })
  user: User;

  @Column({ type: 'uuid', nullable: true })
  cycleId: string | null;

  @ManyToOne('Cycle', { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'cycleId' })
  cycle: Cycle | null;

  @Column({
    type: 'enum',
    enum: TransactionCategory,
    enumName: 'transaction_category',
  })
  categoria: TransactionCategory;

  @Column({ type: 'numeric', precision: 16, scale: 2 })
  monto: string;

  /** The date the operator gave the transaction. */
  @Column({ type: 'date' })
  fecha: string;

  @Column({ type: 'text' })
  reason: string;

  @Column({ type: 'integer' })
  statusCode: number;

  /** Everything else that was attempted, for the admin to re-enter it. */
  @Column({ type: 'jsonb' })
  payload: Record<string, string | number | null>;

  @CreateDateColumn({ type: 'timestamptz' })
  rejectedAt: Date;
}
