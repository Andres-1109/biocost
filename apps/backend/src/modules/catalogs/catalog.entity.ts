import { Column } from 'typeorm';
import { BaseEntity } from '../../common/entities/base.entity.js';

/**
 * Shared shape of every company catalog (Proveedor, Especie, TipoServicio,
 * Insumo). `nombreNormalizado` is the dedup key (see normalizeName); each
 * concrete entity declares a unique index on it, scoped to its company.
 * `isActive = false` is the soft delete.
 */
export abstract class CatalogEntity extends BaseEntity {
  @Column({ type: 'uuid' })
  companyId: string;

  @Column({ type: 'varchar', length: 150 })
  nombre: string;

  @Column({ type: 'varchar', length: 150 })
  nombreNormalizado: string;

  @Column({ type: 'boolean', default: true })
  isActive: boolean;
}
