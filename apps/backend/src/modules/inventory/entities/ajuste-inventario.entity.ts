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
import type { Insumo } from './insumo.entity.js';

/**
 * Manual stock correction (HU-21). Moves Inventario.stock only: it never
 * creates or edits lots, consumptions or transactions, so it can't change
 * any financial figure (INSTRUCTIONS.md 4.8).
 */
@Entity('ajustes_inventario')
@Index(['insumoId'])
@Check(`"cantidad" <> 0`)
export class AjusteInventario {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  insumoId: string;

  @ManyToOne('Insumo', { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'insumoId' })
  insumo: Insumo;

  /** Positive adds stock, negative removes it. */
  @Column({ type: 'numeric', precision: 14, scale: 3 })
  cantidad: string;

  @Column({ type: 'varchar', length: 255 })
  motivo: string;

  @Column({ type: 'date' })
  fecha: string;

  @Column({ type: 'uuid' })
  registradoPorUserId: string;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;
}
