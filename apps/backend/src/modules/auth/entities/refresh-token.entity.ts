import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

/**
 * Server-side record of an issued refresh token (one row = one session), so
 * sessions can be revoked. Only a SHA-256 hash of the token is stored.
 */
@Entity('refresh_tokens')
@Index(['userId'])
@Index(['membershipId'])
export class RefreshToken {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  userId: string;

  // The membership this session is scoped to; lets an admin revoke a user's
  // sessions in one company and lets refresh re-check that membership.
  @Column({ type: 'uuid' })
  membershipId: string;

  @Column({ type: 'varchar', length: 64 })
  tokenHash: string;

  @Column({ type: 'timestamptz' })
  expiresAt: Date;

  @Column({ type: 'timestamptz', nullable: true })
  revokedAt: Date | null;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;
}
