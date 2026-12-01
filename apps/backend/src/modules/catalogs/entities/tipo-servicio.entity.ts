import { Column, Entity, Index } from 'typeorm';
import { CatalogEntity } from '../catalog.entity.js';

export enum CategoriaServicio {
  MANO_DE_OBRA = 'MANO_DE_OBRA',
  MANTENIMIENTO = 'MANTENIMIENTO',
}

/**
 * Grouping for labor/maintenance work ("Apretar malla", "Cambio de aceite del
 * motor") so price history compares like with like (INSTRUCTIONS.md 4.7).
 * The same name may exist once per category.
 */
@Entity('tipos_servicio')
// GIN trigram index created by hand in a migration (TypeORM can't express
// gin_trgm_ops); declared here only so schema generation leaves it alone.
@Index('IDX_tipos_servicio_nombre_trgm', { synchronize: false })
@Index(['companyId', 'categoriaPadre', 'nombreNormalizado'], { unique: true })
export class TipoServicio extends CatalogEntity {
  @Column({
    type: 'enum',
    enum: CategoriaServicio,
    enumName: 'categoria_servicio',
  })
  categoriaPadre: CategoriaServicio;
}
