import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

export enum AttemptKind {
  LOGIN = 'LOGIN',
  PASSWORD_RESET = 'PASSWORD_RESET',
}

/**
 * Backs Postgres-based rate limiting (no Redis on Render). `kind` lets login
 * and password-reset requests share the table with separate limits.
 */
@Entity('login_attempts')
@Index(['email', 'kind', 'timestamp'])
export class LoginAttempt {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'varchar', length: 254 })
  email: string;

  @Column({
    type: 'enum',
    enum: AttemptKind,
    enumName: 'attempt_kind',
    default: AttemptKind.LOGIN,
  })
  kind: AttemptKind;

  @Column({ type: 'boolean' })
  success: boolean;

  @CreateDateColumn({ type: 'timestamptz' })
  timestamp: Date;
}
