import { Entity, Index } from 'typeorm';
import { CatalogEntity } from '../catalog.entity.js';

/** Fish species catalog (e.g. "Mojarra roja"), for alevinos and fish stock. */
@Entity('especies')
// GIN trigram index created by hand in a migration (TypeORM can't express
// gin_trgm_ops); declared here only so schema generation leaves it alone.
@Index('IDX_especies_nombre_trgm', { synchronize: false })
@Index(['companyId', 'nombreNormalizado'], { unique: true })
export class Especie extends CatalogEntity {}
