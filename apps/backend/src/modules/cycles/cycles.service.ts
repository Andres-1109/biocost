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
   * True for a CERRADO cycle whose financial snapshot has not been computed
   * yet. Stage 5 closes without calculating it; Stage 7 fills the totals in.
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
   * HU-12 (stub). ACTIVO → CERRADO is terminal. Sets the status and harvest
   * date only; the financial snapshot (totalIngresos/Egresos, utilidadNeta,
   * margen) stays null until Stage 7 computes it from Transaction and
   * ConsumoInventario.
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
      cycle.status = CycleStatus.CERRADO;
      cycle.fechaCosecha = fechaCosecha;
      const saved = await manager.getRepository(Cycle).save(cycle);
      await this.log(manager, actor, AuditAction.UPDATE, saved, before);
      return toView(saved, owned.farm.name);
    });
  }

  /**
   * For anything that writes against a cycle (consumption, mortality and, in
   * Stage 7, transactions): the cycle must belong to the company and be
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
        `El ciclo «${cycle.name}» ya está cerrado y no admite nuevos registros`,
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
