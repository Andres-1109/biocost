import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  DataSource,
  EntityManager,
  EntityTarget,
  FindOptionsWhere,
  QueryFailedError,
} from 'typeorm';
import type { ActiveMembership } from '../../common/auth/auth.types.js';
import { cleanName, normalizeName } from '../../common/utils/names.js';
import { AuditLogService } from '../audit-log/audit-log.service.js';
import { AuditAction } from '../audit-log/entities/audit-log.entity.js';
import { CatalogEntity } from './catalog.entity.js';

export type Actor = ActiveMembership & { userId: string };

export interface CatalogConfig<T extends CatalogEntity> {
  entity: EntityTarget<T>;
  /** Audit log entity name, e.g. 'Proveedor'. */
  entityName: string;
  /** Lower-case noun for messages, e.g. 'proveedor'. */
  noun: string;
  /**
   * Extra columns that are part of the uniqueness scope besides the company,
   * e.g. TipoServicio is unique per categoriaPadre.
   */
  scope?: (keyof T & string)[];
}

export interface SearchResult<T> {
  results: (T & { similitud: number })[];
  /** Item whose normalized name equals the query, if any (incl. inactive). */
  exactMatch: T | null;
}

const SEARCH_LIMIT = 10;
const escapeLike = (value: string) => value.replace(/[\\%_]/g, '\\$&');

function isUniqueViolation(error: unknown): boolean {
  return (
    error instanceof QueryFailedError &&
    (error.driverError as { code?: string }).code === '23505'
  );
}

/**
 * CRUD + deduplicated typeahead search shared by every catalog. Names are
 * deduplicated on a normalized key (case, accents, punctuation and spacing
 * ignored), so "Concentrado 40%" and "concentrado  40" can't both exist.
 * Search combines substring matching with pg_trgm similarity, so near-
 * duplicates and typos ("concentrdo") still surface the existing entry.
 */
@Injectable()
export abstract class CatalogService<T extends CatalogEntity> {
  protected abstract readonly config: CatalogConfig<T>;

  constructor(
    protected readonly dataSource: DataSource,
    protected readonly audit: AuditLogService,
  ) {}

  /** Runs inside the create transaction (e.g. Insumo opens its Inventario). */
  protected async afterCreate(
    _manager: EntityManager,
    _item: T,
  ): Promise<void> {}

  /** Audit snapshot; subclasses add their own columns. */
  protected snapshot(item: T): Record<string, unknown> {
    return { nombre: item.nombre, isActive: item.isActive };
  }

  async list(
    companyId: string,
    options: { includeInactive?: boolean; where?: Partial<T> } = {},
  ): Promise<T[]> {
    return this.repo().find({
      where: {
        ...options.where,
        companyId,
        ...(options.includeInactive ? {} : { isActive: true }),
      } as FindOptionsWhere<T>,
      order: { isActive: 'DESC', nombre: 'ASC' } as never,
    });
  }

  async get(companyId: string, id: string): Promise<T> {
    const item = await this.repo().findOneBy({
      id,
      companyId,
    } as FindOptionsWhere<T>);
    if (!item) {
      throw new NotFoundException(`No se encontró el ${this.config.noun}`);
    }
    return item;
  }

  /** Typeahead over active items: exact, then prefix, then similarity. */
  async search(
    companyId: string,
    query: string,
    where: Partial<T> = {},
  ): Promise<SearchResult<T>> {
    const q = normalizeName(query ?? '');
    const qb = this.repo()
      .createQueryBuilder('c')
      .where('c.companyId = :companyId', { companyId })
      .andWhere('c.isActive = true');
    for (const [column, value] of Object.entries(where)) {
      if (value !== undefined) {
        qb.andWhere(`c.${column} = :w_${column}`, { [`w_${column}`]: value });
      }
    }

    if (!q) {
      const items = await qb
        .orderBy('c.nombre', 'ASC')
        .limit(SEARCH_LIMIT * 2)
        .getMany();
      return {
        results: items.map((item) => ({ ...item, similitud: 0 })),
        exactMatch: null,
      };
    }

    qb.addSelect('similarity(c.nombreNormalizado, :q)', 'sim')
      .addSelect('(c.nombreNormalizado = :q)', 'exact')
      .addSelect('(c.nombreNormalizado LIKE :prefix)', 'prefix')
      .andWhere(
        '(c.nombreNormalizado LIKE :contains OR c.nombreNormalizado % :q OR :q <% c.nombreNormalizado)',
      )
      .setParameters({
        q,
        prefix: `${escapeLike(q)}%`,
        contains: `%${escapeLike(q)}%`,
      })
      .orderBy('exact', 'DESC')
      .addOrderBy('prefix', 'DESC')
      .addOrderBy('sim', 'DESC')
      .addOrderBy('c.nombre', 'ASC')
      .limit(SEARCH_LIMIT);

    const { entities, raw } = await qb.getRawAndEntities();
    const results = entities.map((item, i) => ({
      ...item,
      similitud:
        Math.round(Number((raw[i] as { sim: number }).sim) * 100) / 100,
    }));

    // Exact match may be inactive (excluded above): surface it so the UI
    // doesn't offer to create a duplicate.
    const exactMatch =
      results.find((item) => item.nombreNormalizado === q) ??
      (await this.repo().findOneBy({
        companyId,
        nombreNormalizado: q,
        ...where,
      } as FindOptionsWhere<T>));

    return { results, exactMatch: exactMatch ?? null };
  }

  async create(
    actor: Actor,
    data: Partial<T> & { nombre: string },
  ): Promise<T> {
    const nombre = cleanName(data.nombre);
    return this.writeGuarded(async (manager) => {
      const candidate = {
        ...data,
        nombre,
        nombreNormalizado: normalizeName(nombre),
      } as Partial<T>;
      await this.assertUnique(manager, actor.companyId, candidate);

      const item = await manager.getRepository(this.config.entity).save({
        ...candidate,
        companyId: actor.companyId,
        isActive: true,
      } as T);
      await this.afterCreate(manager, item);
      await this.log(manager, actor, AuditAction.CREATE, item, null);
      return item;
    });
  }

  async update(actor: Actor, id: string, data: Partial<T>): Promise<T> {
    return this.writeGuarded(async (manager) => {
      const item = await this.lockInCompany(manager, actor.companyId, id);
      const before = this.snapshot(item);

      const changes = { ...data } as Partial<T>;
      if (data.nombre !== undefined) {
        changes.nombre = cleanName(data.nombre);
        changes.nombreNormalizado = normalizeName(changes.nombre);
      }
      const next = { ...item, ...changes } as T;
      const keyChanged =
        next.nombreNormalizado !== item.nombreNormalizado ||
        (this.config.scope ?? []).some((col) => next[col] !== item[col]);
      if (keyChanged) {
        await this.assertUnique(manager, actor.companyId, next, item.id);
      }

      Object.assign(item, changes);
      const saved = await manager.getRepository(this.config.entity).save(item);
      await this.log(manager, actor, AuditAction.UPDATE, saved, before);
      return saved;
    });
  }

  /** Soft delete / restore. Deactivated items vanish from search. */
  async setActive(actor: Actor, id: string, isActive: boolean): Promise<T> {
    return this.writeGuarded(async (manager) => {
      const item = await this.lockInCompany(manager, actor.companyId, id);
      if (item.isActive === isActive) return item;
      const before = this.snapshot(item);
      item.isActive = isActive;
      const saved = await manager.getRepository(this.config.entity).save(item);
      await this.log(
        manager,
        actor,
        isActive ? AuditAction.UPDATE : AuditAction.DELETE,
        saved,
        before,
      );
      return saved;
    });
  }

  protected repo() {
    return this.dataSource.getRepository(this.config.entity);
  }

  private async lockInCompany(
    manager: EntityManager,
    companyId: string,
    id: string,
  ): Promise<T> {
    const item = await manager.getRepository(this.config.entity).findOne({
      where: { id, companyId } as FindOptionsWhere<T>,
      lock: { mode: 'pessimistic_write' },
    });
    if (!item) {
      throw new NotFoundException(`No se encontró el ${this.config.noun}`);
    }
    return item;
  }

  private async assertUnique(
    manager: EntityManager,
    companyId: string,
    candidate: Partial<T>,
    exceptId?: string,
  ): Promise<void> {
    const scope = Object.fromEntries(
      (this.config.scope ?? []).map((col) => [col, candidate[col]]),
    );
    const clash = await manager.getRepository(this.config.entity).findOneBy({
      companyId,
      nombreNormalizado: candidate.nombreNormalizado,
      ...scope,
    } as FindOptionsWhere<T>);
    if (clash && clash.id !== exceptId) {
      throw new ConflictException(
        clash.isActive
          ? `Ya existe el ${this.config.noun} «${clash.nombre}»`
          : `Ya existe el ${this.config.noun} «${clash.nombre}», pero está desactivado. Reactívalo en lugar de crear uno nuevo.`,
      );
    }
  }

  /** Runs a write in a transaction; a lost race on the unique index → 409. */
  private async writeGuarded<R>(
    work: (manager: EntityManager) => Promise<R>,
  ): Promise<R> {
    try {
      return await this.dataSource.transaction(work);
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException(
          `Ya existe un ${this.config.noun} con ese nombre`,
        );
      }
      throw error;
    }
  }

  private log(
    manager: EntityManager,
    actor: Actor,
    action: AuditAction,
    item: T,
    previousValue: object | null,
  ) {
    return this.audit.log(
      {
        userId: actor.userId,
        companyId: actor.companyId,
        action,
        entityName: this.config.entityName,
        entityId: item.id,
        previousValue,
        newValue: this.snapshot(item),
      },
      manager,
    );
  }
}
