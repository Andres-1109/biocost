import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import type { Cycle } from '../../cycles/entities/cycle.entity.js';
import type { Insumo } from './insumo.entity.js';

/** One line of the FIFO breakdown (amounts as exact decimal strings). */
export interface LoteDraw {
  /** Lot drawn from; for a shortfall line, the lot whose price was used. */
  loteId: string | null;
  cantidad: string;
  precioUnitario: string;
  costo: string;
  /** True for quantity not covered by any lot (INSTRUCTIONS.md 4.4). */
  faltante?: boolean;
}

/**
 * Insumo used by a cycle, costed FIFO (INSTRUCTIONS.md 4.4). Non-financial at
 * creation time (no money moves), but `costoCalculado` is what the cycle's
 * totalEgresos adds up when it closes (Stage 7).
 */
@Entity('consumos_inventario')
@Index(['cycleId'])
@Index(['insumoId'])
@Index(['offlineUuid'], { unique: true, where: '"offlineUuid" IS NOT NULL' })
@Check(`"cantidad" > 0 AND "costoCalculado" >= 0`)
export class ConsumoInventario {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  cycleId: string;

  @ManyToOne('Cycle', { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'cycleId' })
  cycle: Cycle;

  @Column({ type: 'uuid' })
  insumoId: string;

  @ManyToOne('Insumo', { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'insumoId' })
  insumo: Insumo;

  @Column({ type: 'numeric', precision: 14, scale: 3 })
  cantidad: string;

  @Column({ type: 'numeric', precision: 16, scale: 2 })
  costoCalculado: string;

  @Column({ type: 'jsonb' })
  loteBreakdown: LoteDraw[];

  @Column({ type: 'uuid' })
  registradoPorUserId: string;

  @Column({ type: 'date' })
  fecha: string;

  /** Client idempotency key (offline queue, HU-30); null when not sent. */
  @Column({ type: 'uuid', nullable: true })
  offlineUuid: string | null;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;
}
