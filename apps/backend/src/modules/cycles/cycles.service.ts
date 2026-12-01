import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, ILike, Repository } from 'typeorm';
import type { ActiveMembership } from '../../common/auth/auth.types.js';
import { todayInAppTimeZone } from '../../common/utils/dates.js';
import {
  fromScaled,
  MONEY_SCALE,
  ratio,
  toScaled,
} from '../../common/utils/decimal.js';
import { AuditLogService } from '../audit-log/audit-log.service.js';
import { AuditAction } from '../audit-log/entities/audit-log.entity.js';
import { Farm } from '../farms/entities/farm.entity.js';
import {
  CloseCycleDto,
  CreateCycleDto,
  CycleSortField,
  ListCyclesQuery,
} from './dto/cycle.dto.js';
import { Cycle, CycleStatus } from './entities/cycle.entity.js';

type Actor = ActiveMembership & { userId: string };

export interface CycleView {
  id: string;
  farmId: string;
  farmName: string;
  name: string;
  fechaSiembra: string;
  fechaCosecha: string | null;
  status: CycleStatus;
  totalIngresos: number | null;
  totalEgresos: number | null;
  utilidadNeta: number | null;
  margen: number | null;
  /**
   * True for a CERRADO cycle without a financial snapshot: only cycles
   * closed by the Stage 5 stub, before the real calculation existed.
   */
  financialsPending: boolean;
  createdAt: Date;
}

const ENTITY = 'Cycle';

// Whitelisted sort expressions: user input never reaches the SQL text.
const SORT_COLUMNS: Record<CycleSortField, string> = {
  name: 'c.name',
  farm: 'f.name',
  fechaSiembra: 'c.fechaSiembra',
  fechaCosecha: 'c.fechaCosecha',
  status: 'c.status',
  utilidadNeta: 'c.utilidadNeta',
};

const snapshot = (cycle: Cycle) => ({
  farmId: cycle.farmId,
  name: cycle.name,
  fechaSiembra: cycle.fechaSiembra,
  fechaCosecha: cycle.fechaCosecha,
  status: cycle.status,
});

const escapeLike = (value: string) => value.replace(/[\\%_]/g, '\\$&');

function toView(cycle: Cycle, farmName: string): CycleView {
  return {
    id: cycle.id,
    farmId: cycle.farmId,
    farmName,
    name: cycle.name,
    fechaSiembra: cycle.fechaSiembra,
    fechaCosecha: cycle.fechaCosecha,
    status: cycle.status,
    totalIngresos: cycle.totalIngresos,
    totalEgresos: cycle.totalEgresos,
    utilidadNeta: cycle.utilidadNeta,
    margen: cycle.margen,
    financialsPending:
      cycle.status === CycleStatus.CERRADO && cycle.totalIngresos === null,
    createdAt: cycle.createdAt,
  };
}

/**
 * Cycle lifecycle (HU-11, HU-12 partial, HU-13). A cycle belongs to a company
 * through its farm, so every lookup is filtered by the caller's companyId and
 * another company's cycle id is simply not found (404).
 */
@Injectable()
export class CyclesService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly audit: AuditLogService,
    @InjectRepository(Cycle) private readonly cycles: Repository<Cycle>,
  ) {}

  /** HU-13: comparative list, filterable and sortable. */
  async list(companyId: string, query: ListCyclesQuery): Promise<CycleView[]> {
    const qb = this.cycles
      .createQueryBuilder('c')
      .innerJoinAndSelect('c.farm', 'f')
      .where('f.companyId = :companyId', { companyId });

    if (query.farmId)
      qb.andWhere('c.farmId = :farmId', { farmId: query.farmId });
    if (query.status)
      qb.andWhere('c.status = :status', { status: query.status });
    if (query.from)
      qb.andWhere('c.fechaSiembra >= :from', { from: query.from });
    if (query.to) qb.andWhere('c.fechaSiembra <= :to', { to: query.to });

    const column = SORT_COLUMNS[query.sortBy ?? 'fechaSiembra'];
    const direction = (query.order ?? 'desc') === 'asc' ? 'ASC' : 'DESC';
    // Null totals (active/pending cycles) sink to the bottom either way.
    qb.orderBy(column, direction, 'NULLS LAST')
      // Stable order for ties, so rows don't jump between requests.
      .addOrderBy('c.createdAt', 'DESC')
      .addOrderBy('c.id', 'ASC');

    const rows = await qb.getMany();
    return rows.map((cycle) => toView(cycle, cycle.farm.name));
  }

  async get(companyId: string, id: string): Promise<CycleView> {
    const cycle = await this.findInCompany(
      this.dataSource.manager,
      companyId,
      id,
    );
    return toView(cycle, cycle.farm.name);
  }

  /** HU-11. New cycles always start ACTIVO. */
  async create(actor: Actor, dto: CreateCycleDto): Promise<CycleView> {
    return this.dataSource.transaction(async (manager) => {
      // Lock the farm row: FarmsService.deactivate takes the same lock before
      // checking for active cycles, so a cycle can't slip in during that check.
      const farm = await manager.getRepository(Farm).findOne({
        where: { id: dto.farmId, companyId: actor.companyId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!farm) throw new NotFoundException('Finca no encontrada');
      if (!farm.isActive) {
        throw new ConflictException(
          `La finca «${farm.name}» está desactivada y no admite ciclos nuevos`,
        );
      }

      const clash = await manager.getRepository(Cycle).findOne({
        where: { farmId: farm.id, name: ILike(escapeLike(dto.name)) },
      });
      if (clash) {
        throw new ConflictException(
          `La finca «${farm.name}» ya tiene un ciclo llamado «${clash.name}»`,
        );
      }

      const cycle = await manager.getRepository(Cycle).save({
        farmId: farm.id,
        name: dto.name,
        fechaSiembra: dto.fechaSiembra,
        fechaCosecha: null,
        status: CycleStatus.ACTIVO,
        totalIngresos: null,
        totalEgresos: null,
        utilidadNeta: null,
        margen: null,
      });
      await this.log(manager, actor, AuditAction.CREATE, cycle, null);
      return toView(cycle, farm.name);
    });
  }

  /**
   * HU-12. ACTIVO → CERRADO is terminal. Sets the harvest date and stores
   * the financial snapshot computed by financialSnapshot().
   */
  async close(
    actor: Actor,
    id: string,
    dto: CloseCycleDto,
  ): Promise<CycleView> {
    return this.dataSource.transaction(async (manager) => {
      const owned = await this.findInCompany(manager, actor.companyId, id);

      // Re-read under a row lock so two concurrent closes can't both pass.
      const cycle = await manager.getRepository(Cycle).findOne({
        where: { id: owned.id },
        lock: { mode: 'pessimistic_write' },
      });
      if (!cycle) throw new NotFoundException('Ciclo no encontrado');
      if (cycle.status === CycleStatus.CERRADO) {
        throw new ConflictException('El ciclo ya está cerrado');
      }

      const fechaCosecha = dto.fechaCosecha ?? todayInAppTimeZone();
      if (fechaCosecha < cycle.fechaSiembra) {
        throw new BadRequestException(
          'La fecha de cosecha no puede ser anterior a la fecha de siembra',
        );
      }
      if (fechaCosecha > todayInAppTimeZone()) {
        throw new BadRequestException(
          'La fecha de cosecha no puede estar en el futuro',
        );
      }

      const before = snapshot(cycle);
      const totals = await this.financialSnapshot(manager, cycle.id);
      cycle.status = CycleStatus.CERRADO;
      cycle.fechaCosecha = fechaCosecha;
      cycle.totalIngresos = Number(totals.totalIngresos);
      cycle.totalEgresos = Number(totals.totalEgresos);
      cycle.utilidadNeta = Number(totals.utilidadNeta);
      cycle.margen = totals.margen === null ? null : Number(totals.margen);
      const saved = await manager.getRepository(Cycle).save(cycle);
      await this.audit.log(
        {
          userId: actor.userId,
          companyId: actor.companyId,
          action: AuditAction.UPDATE,
          entityName: ENTITY,
          entityId: saved.id,
          previousValue: before,
          newValue: { ...snapshot(saved), ...totals },
        },
        manager,
      );
      return toView(saved, owned.farm.name);
    });
  }

  /**
   * Closing snapshot (HU-12, INSTRUCTIONS.md 4.1/4.4), exact decimals:
   * - totalIngresos = Σ INGRESO transactions of the cycle
   * - totalEgresos  = Σ EGRESO transactions of the cycle (alevinos, mano de
   *   obra, mantenimiento, servicios, transporte, otros) + Σ FIFO cost of the
   *   insumos the cycle consumed. Insumo PURCHASES are never counted: they
   *   carry no cycleId (enforced by a CHECK), only their consumption does.
   * - utilidadNeta = ingresos − egresos; margen = utilidad / ingresos × 100
   *   (null when there are no ingresos: a margin over zero is undefined).
   * Runs under the close's FOR UPDATE lock, so no write can slip in.
   */
  private async financialSnapshot(manager: EntityManager, cycleId: string) {
    const [money]: { ingresos: string; egresos: string }[] =
      await manager.query(
        `SELECT COALESCE(SUM(monto) FILTER (WHERE type = 'INGRESO'), 0)::text AS ingresos,
              COALESCE(SUM(monto) FILTER (WHERE type = 'EGRESO'), 0)::text AS egresos
         FROM transactions
        WHERE "cycleId" = $1 AND "deletedAt" IS NULL`,
        [cycleId],
      );
    const [consumo]: { costo: string }[] = await manager.query(
      `SELECT COALESCE(SUM("costoCalculado"), 0)::text AS costo
         FROM consumos_inventario WHERE "cycleId" = $1`,
      [cycleId],
    );

    const ingresos = toScaled(money.ingresos, MONEY_SCALE);
    const egresosDirectos = toScaled(money.egresos, MONEY_SCALE);
    const costoConsumo = toScaled(consumo.costo, MONEY_SCALE);
    const egresos = egresosDirectos + costoConsumo;
    const utilidad = ingresos - egresos;

    return {
      totalIngresos: fromScaled(ingresos, MONEY_SCALE),
      totalEgresos: fromScaled(egresos, MONEY_SCALE),
      utilidadNeta: fromScaled(utilidad, MONEY_SCALE),
      margen:
        ingresos === 0n
          ? null
          : fromScaled(ratio(utilidad * 100n, ingresos, 4), 4),
      // Kept in the audit entry to explain how totalEgresos was built.
      egresosDirectos: fromScaled(egresosDirectos, MONEY_SCALE),
      costoConsumoInsumos: fromScaled(costoConsumo, MONEY_SCALE),
    };
  }

  /**
   * For anything that writes against a cycle (consumption, mortality and
   * transactions): the cycle must belong to the company and be
   * ACTIVO (INSTRUCTIONS.md 4.1). Takes a FOR SHARE lock on the cycle row, so
   * a concurrent close (FOR UPDATE) waits for this write or vice versa.
   */
  async lockActiveForWrite(
    manager: EntityManager,
    companyId: string,
    cycleId: string,
  ): Promise<Cycle> {
    const cycle = await manager
      .getRepository(Cycle)
      .createQueryBuilder('c')
      .innerJoinAndSelect('c.farm', 'f')
      .where('c.id = :id AND f.companyId = :companyId', {
        id: cycleId,
        companyId,
      })
      .setLock('pessimistic_read', undefined, ['c'])
      .getOne();
    if (!cycle) throw new NotFoundException('Ciclo no encontrado');
    if (cycle.status !== CycleStatus.ACTIVO) {
      throw new ConflictException(
        `El ciclo «${cycle.name}» ya está cerrado y no admite nuevos registros ni cambios`,
      );
    }
    return cycle;
  }

  /** Any cycle of the company (open or closed), for read endpoints. */
  async getEntityInCompany(companyId: string, cycleId: string): Promise<Cycle> {
    return this.findInCompany(this.dataSource.manager, companyId, cycleId);
  }

  private async findInCompany(
    manager: EntityManager,
    companyId: string,
    id: string,
  ): Promise<Cycle> {
    const cycle = await manager
      .getRepository(Cycle)
      .createQueryBuilder('c')
      .innerJoinAndSelect('c.farm', 'f')
      .where('c.id = :id AND f.companyId = :companyId', { id, companyId })
      .getOne();
    if (!cycle) throw new NotFoundException('Ciclo no encontrado');
    return cycle;
  }

  private log(
    manager: EntityManager,
    actor: Actor,
    action: AuditAction,
    cycle: Cycle,
    previousValue: object | null,
  ) {
    return this.audit.log(
      {
        userId: actor.userId,
        companyId: actor.companyId,
        action,
        entityName: ENTITY,
        entityId: cycle.id,
        previousValue,
        newValue: snapshot(cycle),
      },
      manager,
    );
  }
}
