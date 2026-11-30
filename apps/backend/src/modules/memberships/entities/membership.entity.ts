import { Column, Entity, Index, JoinColumn, ManyToOne } from 'typeorm';
import { BaseEntity } from '../../../common/entities/base.entity.js';
import type { Company } from '../../companies/entities/company.entity.js';
import type { User } from '../../users/entities/user.entity.js';

export enum MembershipRole {
  ADMIN = 'ADMIN',
  OPERADOR = 'OPERADOR',
}

/**
 * Links a user to a company with the role they hold THERE. One user can hold
 * memberships in several companies. Deactivation is a soft delete
 * (`isActive = false`) so historical records keep resolving the user.
 */
@Entity('memberships')
@Index(['userId', 'companyId'], { unique: true })
@Index(['companyId'])
export class Membership extends BaseEntity {
  @Column({ type: 'uuid' })
  userId: string;

  @ManyToOne('User', (user: User) => user.memberships, {
    onDelete: 'RESTRICT',
  })
  @JoinColumn({ name: 'userId' })
  user: User;

  @Column({ type: 'uuid' })
  companyId: string;

  @ManyToOne('Company', (company: Company) => company.memberships, {
    onDelete: 'RESTRICT',
  })
  @JoinColumn({ name: 'companyId' })
  company: Company;

  @Column({ type: 'enum', enum: MembershipRole, enumName: 'membership_role' })
  role: MembershipRole;

  // Only meaningful for OPERADOR; admins always see the dashboard.
  @Column({ type: 'boolean', default: false })
  puedeVerDashboard: boolean;

  @Column({ type: 'boolean', default: true })
  isActive: boolean;
}
