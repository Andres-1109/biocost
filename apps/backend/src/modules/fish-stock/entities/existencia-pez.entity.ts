import { Check, Column, Entity, Index, JoinColumn, ManyToOne } from 'typeorm';
import { BaseEntity } from '../../../common/entities/base.entity.js';
import type { Especie } from '../../catalogs/entities/especie.entity.js';
import type { Cycle } from '../../cycles/entities/cycle.entity.js';

/**
 * Live fish count per cycle + species (INSTRUCTIONS.md 4.6). Increased by an
 * ALEVINOS purchase, decreased by a VENTA_PESCADO sale or a PerdidaPez. The
 * CHECK makes a negative count impossible even if application code slips.
 */
@Entity('existencias_peces')
@Index(['cycleId', 'especieId'], { unique: true })
@Check(`"cantidadActual" >= 0`)
export class ExistenciaPez extends BaseEntity {
  @Column({ type: 'uuid' })
  cycleId: string;

  @ManyToOne('Cycle', { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'cycleId' })
  cycle: Cycle;

  @Column({ type: 'uuid' })
  especieId: string;

  @ManyToOne('Especie', { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'especieId' })
  especie: Especie;

  @Column({ type: 'integer', default: 0 })
  cantidadActual: number;
}
