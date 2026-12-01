import { Check, Column, Entity, Index, JoinColumn, ManyToOne } from 'typeorm';
import { BaseEntity } from '../../../common/entities/base.entity.js';
import type { Especie } from '../../catalogs/entities/especie.entity.js';
import type { Proveedor } from '../../catalogs/entities/proveedor.entity.js';
import type { TipoServicio } from '../../catalogs/entities/tipo-servicio.entity.js';
import type { Cycle } from '../../cycles/entities/cycle.entity.js';
import type { Insumo } from '../../inventory/entities/insumo.entity.js';

export enum TransactionType {
  INGRESO = 'INGRESO',
  EGRESO = 'EGRESO',
}

export enum TransactionCategory {
  // EGRESO
  ALEVINOS = 'ALEVINOS',
  ALIMENTO_CONCENTRADO = 'ALIMENTO_CONCENTRADO',
  INSUMOS_QUIMICOS = 'INSUMOS_QUIMICOS',
  MANO_DE_OBRA = 'MANO_DE_OBRA',
  MANTENIMIENTO = 'MANTENIMIENTO',
  SERVICIOS = 'SERVICIOS',
  TRANSPORTE = 'TRANSPORTE',
  OTROS = 'OTROS',
  // INGRESO
  VENTA_PESCADO = 'VENTA_PESCADO',
  VENTA_SUBPRODUCTOS = 'VENTA_SUBPRODUCTOS',
  OTROS_INGRESOS = 'OTROS_INGRESOS',
}

export enum SyncStatus {
  SINCRONIZADA = 'SINCRONIZADA',
  RECHAZADA = 'RECHAZADA',
}

/**
 * A money movement (INSTRUCTIONS.md Section 3/4). Cycle-scoped except
 * ALIMENTO_CONCENTRADO / INSUMOS_QUIMICOS purchases, which go to the
 * company-level inventory (cycleId NULL) — hence the explicit companyId.
 * Soft delete only (deletedAt): history is never erased.
 */
@Entity('transactions')
@Index(['companyId', 'fecha'])
@Index(['cycleId'])
@Index(['insumoId'])
@Index(['especieId'])
@Index(['tipoServicioId'])
@Index(['companyId', 'offlineUuid'], {
  unique: true,
  where: '"offlineUuid" IS NOT NULL',
})
@Check(`"monto" > 0`)
@Check(
  `("categoria" IN ('ALIMENTO_CONCENTRADO', 'INSUMOS_QUIMICOS')) = ("cycleId" IS NULL)`,
)
@Check(`"cantidadPeces" IS NULL OR "cantidadPeces" > 0`)
export class Transaction extends BaseEntity {
  @Column({ type: 'uuid' })
  companyId: string;

  @Column({ type: 'uuid', nullable: true })
  cycleId: string | null;

  @ManyToOne('Cycle', { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'cycleId' })
  cycle: Cycle | null;

  @Column({ type: 'enum', enum: TransactionType, enumName: 'transaction_type' })
  type: TransactionType;

  @Column({
    type: 'enum',
    enum: TransactionCategory,
    enumName: 'transaction_category',
  })
  categoria: TransactionCategory;

  @Column({ type: 'uuid', nullable: true })
  insumoId: string | null;

  @ManyToOne('Insumo', { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'insumoId' })
  insumo: Insumo | null;

  @Column({ type: 'uuid', nullable: true })
  proveedorId: string | null;

  @ManyToOne('Proveedor', { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'proveedorId' })
  proveedor: Proveedor | null;

  @Column({ type: 'uuid', nullable: true })
  especieId: string | null;

  @ManyToOne('Especie', { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'especieId' })
  especie: Especie | null;

  @Column({ type: 'uuid', nullable: true })
  tipoServicioId: string | null;

  @ManyToOne('TipoServicio', { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'tipoServicioId' })
  tipoServicio: TipoServicio | null;

  @Column({ type: 'integer', nullable: true })
  cantidadPeces: number | null;

  @Column({ type: 'numeric', precision: 16, scale: 2 })
  monto: string;

  @Column({ type: 'numeric', precision: 14, scale: 3, nullable: true })
  cantidad: string | null;

  @Column({ type: 'varchar', length: 20, nullable: true })
  unidad: string | null;

  @Column({ type: 'date' })
  fecha: string;

  @Column({ type: 'text', nullable: true })
  descripcion: string | null;

  /** Storage key of the invoice (private bucket), not a URL. */
  @Column({ type: 'varchar', length: 255, nullable: true })
  facturaUrl: string | null;

  @Column({ type: 'uuid' })
  registradoPorUserId: string;

  /** Client-generated idempotency key for offline creation (Stage 9). */
  @Column({ type: 'uuid', nullable: true })
  offlineUuid: string | null;

  /** Null for transactions created online. */
  @Column({
    type: 'enum',
    enum: SyncStatus,
    enumName: 'sync_status',
    nullable: true,
  })
  syncStatus: SyncStatus | null;
}
