import { Column, Entity, Index, JoinColumn, ManyToOne } from 'typeorm';
import { BaseEntity } from '../../../common/entities/base.entity.js';
import type { Company } from '../../companies/entities/company.entity.js';

/**
 * A production unit (pond group / finca). `isActive = false` is the soft
 * delete: the row is kept so past cycles and transactions still resolve it.
 */
@Entity('farms')
@Index(['companyId'])
export class Farm extends BaseEntity {
  @Column({ type: 'uuid' })
  companyId: string;

  @ManyToOne('Company', { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'companyId' })
  company: Company;

  @Column({ type: 'varchar', length: 120 })
  name: string;

  @Column({ type: 'varchar', length: 255 })
  location: string;

  @Column({ type: 'boolean', default: true })
  isActive: boolean;
}
