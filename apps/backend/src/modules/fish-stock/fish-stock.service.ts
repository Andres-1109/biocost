import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource, EntityManager, In } from 'typeorm';
import type { ActiveMembership } from '../../common/auth/auth.types.js';
import { todayInAppTimeZone } from '../../common/utils/dates.js';
import { AuditLogService } from '../audit-log/audit-log.service.js';
import { AuditAction } from '../audit-log/entities/audit-log.entity.js';
import { Especie } from '../catalogs/entities/especie.entity.js';
import { CyclesService } from '../cycles/cycles.service.js';
import { User } from '../users/entities/user.entity.js';
import { CreatePerdidaPezDto } from './dto/perdida-pez.dto.js';
import { ExistenciaPez } from './entities/existencia-pez.entity.js';
import { PerdidaPez } from './entities/perdida-pez.entity.js';

type Actor = ActiveMembership & { userId: string };

export interface FishStockLine {
  especieId: string;
  especieNombre: string;
  cantidadActual: number;
  perdidasTotales: number;
}

export interface PerdidaView {
  id: string;
  especieId: string;
  especieNombre: string;
  cantidad: number;
  motivo: string;
  fecha: string;
  registradoPor: string | null;
  createdAt: Date;
}

/**
 * Live fish count per cycle + species (INSTRUCTIONS.md 4.6). The count can
 * never go negative: decrements are a single conditional UPDATE
 * (`... WHERE cantidadActual >= n`), so concurrent sales/losses can't both
 * pass a stale check, and the table's CHECK constraint backs it up.
 */
@Injectable()
export class FishStockService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly cycles: CyclesService,
    private readonly audit: AuditLogService,
  ) {}

  /** HU-36: current count per species for one cycle (open or closed). */
  async forCycle(companyId: string, cycleId: string) {
    const cycle = await this.cycles.getEntityInCompany(companyId, cycleId);
    const rows = await this.dataSource.getRepository(ExistenciaPez).find({
      where: { cycleId },
      relations: { especie: true },
      order: { especie: { nombre: 'ASC' } },
    });
    const losses: { especieId: string; total: string }[] = await this.dataSource
      .getRepository(PerdidaPez)
      .createQueryBuilder('p')
      .select('p.especieId', 'especieId')
      .addSelect('SUM(p.cantidad)', 'total')
      .where('p.cycleId = :cycleId', { cycleId })
      .groupBy('p.especieId')
      .getRawMany();
    const lossBySpecies = new Map(
      losses.map((l) => [l.especieId, Number(l.total)]),
    );

    const existencias: FishStockLine[] = rows.map((row) => ({
      especieId: row.especieId,
      especieNombre: row.especie.nombre,
      cantidadActual: row.cantidadActual,
      perdidasTotales: lossBySpecies.get(row.especieId) ?? 0,
    }));
    return {
      cycleId: cycle.id,
      cycleName: cycle.name,
      status: cycle.status,
      existencias,
      total: existencias.reduce((sum, line) => sum + line.cantidadActual, 0),
    };
  }

  /**
   * Adds fish to a cycle (ALEVINOS purchase, wired in Stage 7). Atomic upsert
   * inside the caller's transaction. The caller validates cycle and species.
   */
  async increment(
    manager: EntityManager,
    cycleId: string,
    especieId: string,
    cantidad: number,
  ): Promise<number> {
    this.assertPositiveInt(cantidad);
    const [row]: { cantidadActual: number }[] = await manager.query(
      `INSERT INTO existencias_peces ("cycleId", "especieId", "cantidadActual")
       VALUES ($1, $2, $3)
       ON CONFLICT ("cycleId", "especieId")
       DO UPDATE SET "cantidadActual" = existencias_peces."cantidadActual" + EXCLUDED."cantidadActual",
                     "updatedAt" = now()
       RETURNING "cantidadActual"`,
      [cycleId, especieId, cantidad],
    );
    return row.cantidadActual;
  }

  /**
   * Removes fish (sale or loss). Rejects — never clamps — when the cycle
   * doesn't have that many fish of the species (hard check, 4.6).
   */
  async decrement(
    manager: EntityManager,
    cycleId: string,
    especie: Pick<Especie, 'id' | 'nombre'>,
    cantidad: number,
  ): Promise<number> {
    this.assertPositiveInt(cantidad);
    const result: unknown[] = await manager.query(
      `UPDATE existencias_peces
          SET "cantidadActual" = "cantidadActual" - $3, "updatedAt" = now()
        WHERE "cycleId" = $1 AND "especieId" = $2 AND "cantidadActual" >= $3
        RETURNING "cantidadActual"`,
      [cycleId, especie.id, cantidad],
    );
    // The pg driver answers UPDATE ... RETURNING as [rows, rowCount].
    const rows = (Array.isArray(result[0]) ? result[0] : result) as {
      cantidadActual: number;
    }[];
    if (rows.length === 1) return rows[0].cantidadActual;

    const current = await manager
      .getRepository(ExistenciaPez)
      .findOneBy({ cycleId, especieId: especie.id });
    const available = current?.cantidadActual ?? 0;
    throw new ConflictException(
      available === 0
        ? `El ciclo no tiene peces de «${especie.nombre}» registrados; no se pueden descontar ${cantidad}.`
        : `El ciclo solo tiene ${available} peces de «${especie.nombre}»; no se pueden descontar ${cantidad}.`,
    );
  }

  /** HU-37: mortality/loss. Non-financial; audit logged. */
  async recordLoss(
    actor: Actor,
    cycleId: string,
    dto: CreatePerdidaPezDto,
  ): Promise<{ perdida: PerdidaView; cantidadResultante: number }> {
    return this.dataSource.transaction(async (manager) => {
      const cycle = await this.cycles.lockActiveForWrite(
        manager,
        actor.companyId,
        cycleId,
      );
      // An inactive species can still lose fish that are already stocked.
      const especie = await manager.getRepository(Especie).findOneBy({
        id: dto.especieId,
        companyId: actor.companyId,
      });
      if (!especie) throw new NotFoundException('No se encontró la especie');

      const fecha = dto.fecha ?? todayInAppTimeZone();
      if (fecha > todayInAppTimeZone()) {
        throw new BadRequestException('La fecha no puede estar en el futuro');
      }
      if (fecha < cycle.fechaSiembra) {
        throw new BadRequestException(
          'La fecha no puede ser anterior a la siembra del ciclo',
        );
      }

      const cantidadResultante = await this.decrement(
        manager,
        cycle.id,
        especie,
        dto.cantidad,
      );

      const perdida = await manager.getRepository(PerdidaPez).save({
        cycleId: cycle.id,
        especieId: especie.id,
        cantidad: dto.cantidad,
        motivo: dto.motivo,
        fecha,
        registradoPorUserId: actor.userId,
      });

      await this.audit.log(
        {
          userId: actor.userId,
          companyId: actor.companyId,
          action: AuditAction.ADJUST,
          entityName: 'ExistenciaPez',
          entityId: `${cycle.id}:${especie.id}`,
          previousValue: { cantidadActual: cantidadResultante + dto.cantidad },
          newValue: {
            cantidadActual: cantidadResultante,
            perdidaId: perdida.id,
            cantidad: dto.cantidad,
            motivo: dto.motivo,
          },
        },
        manager,
      );

      return {
        perdida: this.toView(perdida, especie.nombre, null),
        cantidadResultante,
      };
    });
  }

  async lossesForCycle(
    companyId: string,
    cycleId: string,
  ): Promise<PerdidaView[]> {
    await this.cycles.getEntityInCompany(companyId, cycleId);
    const rows = await this.dataSource.getRepository(PerdidaPez).find({
      where: { cycleId },
      relations: { especie: true },
      order: { fecha: 'DESC', createdAt: 'DESC' },
    });
    const ids = [...new Set(rows.map((r) => r.registradoPorUserId))];
    const users = ids.length
      ? await this.dataSource
          .getRepository(User)
          .find({ where: { id: In(ids) }, withDeleted: true })
      : [];
    const names = new Map(users.map((u) => [u.id, u.name]));
    return rows.map((row) =>
      this.toView(
        row,
        row.especie.nombre,
        names.get(row.registradoPorUserId) ?? null,
      ),
    );
  }

  private toView(
    row: PerdidaPez,
    especieNombre: string,
    registradoPor: string | null,
  ): PerdidaView {
    return {
      id: row.id,
      especieId: row.especieId,
      especieNombre,
      cantidad: row.cantidad,
      motivo: row.motivo,
      fecha: row.fecha,
      registradoPor,
      createdAt: row.createdAt,
    };
  }

  private assertPositiveInt(cantidad: number) {
    if (!Number.isInteger(cantidad) || cantidad <= 0) {
      throw new BadRequestException(
        'La cantidad de peces debe ser un entero positivo',
      );
    }
  }
}
