import { Column, Entity, Index } from 'typeorm';
import { CatalogEntity } from '../catalog.entity.js';

/**
 * Supplier of insumos/alevinos and contractor for labor/maintenance (the same
 * catalog is reused, INSTRUCTIONS.md 4.3 and 4.7).
 */
@Entity('proveedores')
// GIN trigram index created by hand in a migration (TypeORM can't express
// gin_trgm_ops); declared here only so schema generation leaves it alone.
@Index('IDX_proveedores_nombre_trgm', { synchronize: false })
@Index(['companyId', 'nombreNormalizado'], { unique: true })
export class Proveedor extends CatalogEntity {
  @Column({ type: 'varchar', length: 120, nullable: true })
  personaContacto: string | null;

  @Column({ type: 'varchar', length: 30, nullable: true })
  telefono: string | null;

  @Column({ type: 'varchar', length: 255, nullable: true })
  direccion: string | null;
}
