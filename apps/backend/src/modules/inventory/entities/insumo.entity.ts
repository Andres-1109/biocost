import { Column, Entity, Index } from 'typeorm';
import { CatalogEntity } from '../../catalogs/catalog.entity.js';

export enum CategoriaInsumo {
  ALIMENTO = 'ALIMENTO',
  QUIMICO = 'QUIMICO',
}

/** Units offered for insumos; one canonical spelling each. */
export const UNIDADES_MEDIDA = [
  'kg',
  'g',
  'lb',
  'bulto',
  'l',
  'ml',
  'galon',
  'unidad',
] as const;
export type UnidadMedida = (typeof UNIDADES_MEDIDA)[number];

/**
 * Feed or chemical bought into company-level stock (INSTRUCTIONS.md 4.3).
 * Numeric columns are kept as strings (exact pg numeric) and converted with
 * the decimal helpers.
 */
@Entity('insumos')
// GIN trigram index created by hand in a migration (TypeORM can't express
// gin_trgm_ops); declared here only so schema generation leaves it alone.
@Index('IDX_insumos_nombre_trgm', { synchronize: false })
@Index(['companyId', 'nombreNormalizado'], { unique: true })
export class Insumo extends CatalogEntity {
  @Column({ type: 'enum', enum: CategoriaInsumo, enumName: 'categoria_insumo' })
  categoriaPadre: CategoriaInsumo;

  @Column({ type: 'varchar', length: 20 })
  unidadMedidaDefault: UnidadMedida;

  /** Low-stock threshold (HU-23), in the insumo's unit. */
  @Column({ type: 'numeric', precision: 14, scale: 3, nullable: true })
  umbralAlerta: string | null;
}
