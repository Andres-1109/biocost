import { Column, Entity, Index, JoinColumn, ManyToOne } from 'typeorm';
import type { ValueTransformer } from 'typeorm';
import { BaseEntity } from '../../../common/entities/base.entity.js';
import type { Farm } from '../../farms/entities/farm.entity.js';

export enum CycleStatus {
  ACTIVO = 'ACTIVO',
  CERRADO = 'CERRADO',
}

// numeric columns come back from pg as strings; expose numbers (or null).
const numeric: ValueTransformer = {
  to: (value: number | null | undefined) => value,
  from: (value: string | null) => (value === null ? null : Number(value)),
};

/**
 * One production cycle (siembra → cosecha) of a farm. Several can be ACTIVO at
 * once (one per pond); they all draw from the company-level insumo inventory.
 *
 * The cycle has no companyId of its own: its company is its farm's company,
 * so every query joins the farm and filters by the caller's companyId.
 */
@Entity('cycles')
@Index(['farmId', 'status'])
@Index(['fechaSiembra'])
export class Cycle extends BaseEntity {
  @Column({ type: 'uuid' })
  farmId: string;

  @ManyToOne('Farm', { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'farmId' })
  farm: Farm;

  @Column({ type: 'varchar', length: 120 })
  name: string;

  // Calendar dates (no time/zone): returned as 'YYYY-MM-DD' strings.
  @Column({ type: 'date' })
  fechaSiembra: string;

  @Column({ type: 'date', nullable: true })
  fechaCosecha: string | null;

  @Column({
    type: 'enum',
    enum: CycleStatus,
    enumName: 'cycle_status',
    default: CycleStatus.ACTIVO,
  })
  status: CycleStatus;

  // Snapshot written when the cycle closes. Null until Stage 7 implements the
  // real calculation (a Stage 5 close leaves them null = "pending").
  @Column({
    type: 'numeric',
    precision: 16,
    scale: 2,
    nullable: true,
    transformer: numeric,
  })
  totalIngresos: number | null;

  @Column({
    type: 'numeric',
    precision: 16,
    scale: 2,
    nullable: true,
    transformer: numeric,
  })
  totalEgresos: number | null;

  @Column({
    type: 'numeric',
    precision: 16,
    scale: 2,
    nullable: true,
    transformer: numeric,
  })
  utilidadNeta: number | null;

  // Profit margin as a percentage of ingresos.
  @Column({
    type: 'numeric',
    precision: 10,
    scale: 4,
    nullable: true,
    transformer: numeric,
  })
  margen: number | null;
}
