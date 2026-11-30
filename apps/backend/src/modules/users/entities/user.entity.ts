import { Column, Entity, Index, OneToMany } from 'typeorm';
import { BaseEntity } from '../../../common/entities/base.entity.js';
import type { Membership } from '../../memberships/entities/membership.entity.js';

@Entity('users')
export class User extends BaseEntity {
  @Column({ type: 'varchar', length: 120 })
  name: string;

  // Always stored lowercased/trimmed (see normalizeEmail).
  @Index({ unique: true })
  @Column({ type: 'varchar', length: 254 })
  email: string;

  // Never selected by default, so it can't leak through a generic query.
  @Column({ type: 'varchar', length: 255, select: false })
  passwordHash: string;

  @OneToMany('Membership', (membership: Membership) => membership.user)
  memberships: Membership[];
}
