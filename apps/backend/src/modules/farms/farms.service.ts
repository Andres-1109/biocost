import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, ILike, Repository } from 'typeorm';
import type { ActiveMembership } from '../../common/auth/auth.types.js';
import { AuditLogService } from '../audit-log/audit-log.service.js';
import { AuditAction } from '../audit-log/entities/audit-log.entity.js';
import { ActiveCycleChecker } from './active-cycle-checker.js';
import { CreateFarmDto, UpdateFarmDto } from './dto/farm.dto.js';
import { Farm } from './entities/farm.entity.js';

type Actor = ActiveMembership & { userId: string };

const ENTITY = 'Farm';

const snapshot = (farm: Farm) => ({
  name: farm.name,
  location: farm.location,
  isActive: farm.isActive,
});

/** Escapes LIKE wildcards so a name like "100%" matches literally. */
const escapeLike = (value: string) => value.replace(/[\\%_]/g, '\\$&');

/**
 * Farm CRUD (HU-10). Every query is filtered by the caller's companyId, so a
 * farm id from another company is simply not found (404).
 */
@Injectable()
export class FarmsService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly audit: AuditLogService,
    private readonly activeCycles: ActiveCycleChecker,
    @InjectRepository(Farm) private readonly farms: Repository<Farm>,
  ) {}

  list(companyId: string, includeInactive = false): Promise<Farm[]> {
    return this.farms.find({
      where: { companyId, ...(includeInactive ? {} : { isActive: true }) },
      order: { isActive: 'DESC', name: 'ASC' },
    });
  }

  async get(companyId: string, id: string): Promise<Farm> {
    const farm = await this.farms.findOneBy({ id, companyId });
    if (!farm) throw new NotFoundException('Finca no encontrada');
    return farm;
  }

  async create(actor: Actor, dto: CreateFarmDto): Promise<Farm> {
    return this.dataSource.transaction(async (manager) => {
      await this.assertNameFree(manager, actor.companyId, dto.name);
      const farm = await manager.getRepository(Farm).save({
        companyId: actor.companyId,
        name: dto.name,
        location: dto.location,
        isActive: true,
      });
      await this.log(manager, actor, AuditAction.CREATE, farm, null);
      return farm;
    });
  }

  async update(actor: Actor, id: string, dto: UpdateFarmDto): Promise<Farm> {
    return this.dataSource.transaction(async (manager) => {
      const repository = manager.getRepository(Farm);
      const farm = await repository.findOneBy({
        id,
        companyId: actor.companyId,
      });
      if (!farm) throw new NotFoundException('Finca no encontrada');
      if (!farm.isActive) {
        throw new ConflictException(
          'La finca está desactivada y no se puede editar',
        );
      }

      const before = snapshot(farm);
      if (dto.name !== undefined && dto.name !== farm.name) {
        await this.assertNameFree(manager, actor.companyId, dto.name, farm.id);
        farm.name = dto.name;
      }
      if (dto.location !== undefined) farm.location = dto.location;

      const saved = await repository.save(farm);
      await this.log(manager, actor, AuditAction.UPDATE, saved, before);
      return saved;
    });
  }

  /**
   * Soft delete. Blocked while the farm has an ACTIVO cycle (INSTRUCTIONS.md
   * 4.8); the row is locked so a cycle can't slip in between check and write.
   */
  async deactivate(actor: Actor, id: string): Promise<Farm> {
    return this.dataSource.transaction(async (manager) => {
      const repository = manager.getRepository(Farm);
      const farm = await repository.findOne({
        where: { id, companyId: actor.companyId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!farm) throw new NotFoundException('Finca no encontrada');
      if (!farm.isActive) return farm;

      if (await this.activeCycles.hasActiveCycle(farm.id, manager)) {
        throw new ConflictException(
          `No puedes desactivar la finca «${farm.name}» porque tiene un ciclo activo. Cierra el ciclo primero.`,
        );
      }

      const before = snapshot(farm);
      farm.isActive = false;
      await repository.save(farm);
      await this.log(manager, actor, AuditAction.DELETE, farm, before);
      return farm;
    });
  }

  /** Farm names are unique per company, ignoring case. */
  private async assertNameFree(
    manager: EntityManager,
    companyId: string,
    name: string,
    exceptId?: string,
  ): Promise<void> {
    const clash = await manager.getRepository(Farm).findOne({
      where: { companyId, name: ILike(escapeLike(name)) },
    });
    if (clash && clash.id !== exceptId) {
      throw new ConflictException(
        `Ya existe una finca llamada «${clash.name}»`,
      );
    }
  }

  private log(
    manager: EntityManager,
    actor: Actor,
    action: AuditAction,
    farm: Farm,
    previousValue: object | null,
  ) {
    return this.audit.log(
      {
        userId: actor.userId,
        companyId: actor.companyId,
        action,
        entityName: ENTITY,
        entityId: farm.id,
        previousValue,
        newValue: snapshot(farm),
      },
      manager,
    );
  }
}
