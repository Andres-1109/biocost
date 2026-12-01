import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

export enum AuditAction {
  CREATE = 'CREATE',
  UPDATE = 'UPDATE',
  DELETE = 'DELETE',
  ADJUST = 'ADJUST',
}

/**
 * Append-only record of a change. Deliberately does not extend BaseEntity:
 * audit rows are never updated or soft-deleted. `userId` has no FK so the
 * trail survives any change to users/memberships.
 */
@Entity('audit_logs')
@Index(['entityName', 'entityId'])
@Index(['userId'])
@Index(['timestamp'])
@Index(['companyId', 'timestamp'])
export class AuditLog {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  /**
   * Tenant the change belongs to, so an admin only ever reads their own
   * company's trail (HU-32). No FK, like userId: the trail outlives data.
   */
  @Column({ type: 'uuid', nullable: true })
  companyId: string | null;

  // Nullable only for system-initiated changes (e.g. seed scripts).
  @Column({ type: 'uuid', nullable: true })
  userId: string | null;

  @Column({ type: 'enum', enum: AuditAction, enumName: 'audit_action' })
  action: AuditAction;

  @Column({ type: 'varchar', length: 100 })
  entityName: string;

  @Column({ type: 'varchar', length: 100 })
  entityId: string;

  @Column({ type: 'jsonb', nullable: true })
  previousValue: Record<string, unknown> | null;

  @Column({ type: 'jsonb', nullable: true })
  newValue: Record<string, unknown> | null;

  @CreateDateColumn({ type: 'timestamptz' })
  timestamp: Date;
}
