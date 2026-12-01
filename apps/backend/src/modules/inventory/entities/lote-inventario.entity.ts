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
import type { Proveedor } from '../../catalogs/entities/proveedor.entity.js';
import type { Transaction } from '../../transactions/entities/transaction.entity.js';
import type { Insumo } from './insumo.entity.js';

/**
 * One purchase lot — the FIFO costing unit (INSTRUCTIONS.md 4.3/4.4).
 * Created by an ALIMENTO_CONCENTRADO / INSUMOS_QUIMICOS purchase (Stage 7);
 * FIFO consumption draws `cantidadRestante` down, oldest `fechaCompra` first.
 */
@Entity('lotes_inventario')
@Index(['insumoId', 'fechaCompra', 'createdAt'])
@Check(`"cantidadRestante" >= 0 AND "cantidadRestante" <= "cantidadComprada"`)
@Check(`"cantidadComprada" > 0 AND "precioUnitario" >= 0`)
export class LoteInventario {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  insumoId: string;

  @ManyToOne('Insumo', { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'insumoId' })
  insumo: Insumo;

  @Column({ type: 'uuid' })
  proveedorId: string;

  @ManyToOne('Proveedor', { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'proveedorId' })
  proveedor: Proveedor;

  /**
   * The purchase Transaction that created this lot (one lot per purchase).
   * Nullable only for lots that predate the transactions table.
   */
  @Index({ unique: true, where: '"transactionId" IS NOT NULL' })
  @Column({ type: 'uuid', nullable: true })
  transactionId: string | null;

  @ManyToOne('Transaction', { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'transactionId' })
  transaction: Transaction | null;

  @Column({ type: 'numeric', precision: 14, scale: 3 })
  cantidadComprada: string;

  @Column({ type: 'numeric', precision: 14, scale: 3 })
  cantidadRestante: string;

  @Column({ type: 'numeric', precision: 16, scale: 4 })
  precioUnitario: string;

  @Column({ type: 'date' })
  fechaCompra: string;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;
}
