import {
  Column,
  Entity,
  JoinColumn,
  OneToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import type { Insumo } from './insumo.entity.js';

/**
 * Current stock of one insumo: purchases (lots) add, FIFO consumption and
 * manual adjustments move it. May go negative after consumption (soft
 * warning, INSTRUCTIONS.md 4.4), never through a manual adjustment.
 * The row is also the per-insumo mutex: every stock change locks it first.
 */
@Entity('inventarios')
export class Inventario {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid', unique: true })
  insumoId: string;

  @OneToOne('Insumo', { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'insumoId' })
  insumo: Insumo;

  @Column({ type: 'numeric', precision: 14, scale: 3, default: 0 })
  stock: string;

  @UpdateDateColumn({ type: 'timestamptz' })
  lastUpdated: Date;
}
