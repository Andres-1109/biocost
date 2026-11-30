import { Column, Entity, OneToMany } from 'typeorm';
import { BaseEntity } from '../../../common/entities/base.entity.js';
import { encryptedTransformer } from '../../../common/encryption/encrypted.transformer.js';
import type { Membership } from '../../memberships/entities/membership.entity.js';

@Entity('companies')
export class Company extends BaseEntity {
  @Column({ type: 'varchar', length: 150 })
  name: string;

  // AES-256-GCM at rest (INSTRUCTIONS.md Section 5); text because the
  // ciphertext is longer than the plain NIT.
  @Column({ type: 'text', nullable: true, transformer: encryptedTransformer })
  nit: string | null;

  @Column({ type: 'varchar', length: 255, nullable: true })
  address: string | null;

  @Column({ type: 'varchar', length: 30, nullable: true })
  phone: string | null;

  // Storage key of the logo (private bucket), not a public URL.
  @Column({ type: 'varchar', length: 255, nullable: true })
  logoUrl: string | null;

  @OneToMany('Membership', (membership: Membership) => membership.company)
  memberships: Membership[];
}
