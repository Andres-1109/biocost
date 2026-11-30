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
import type { Especie } from '../../catalogs/entities/especie.entity.js';
import type { Cycle } from '../../cycles/entities/cycle.entity.js';

/** Mortality/loss (HU-37): non-financial, decrements ExistenciaPez. */
@Entity('perdidas_peces')
@Index(['cycleId'])
@Check(`"cantidad" > 0`)
export class PerdidaPez {
  @PrimaryGeneratedColumn('uuid')
  id: string;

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

  @Column({ type: 'integer' })
  cantidad: number;

  @Column({ type: 'varchar', length: 255 })
  motivo: string;

  @Column({ type: 'date' })
  fecha: string;

  @Column({ type: 'uuid' })
  registradoPorUserId: string;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;
}
