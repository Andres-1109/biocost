import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  DataSource,
  EntityManager,
  In,
  QueryFailedError,
  SelectQueryBuilder,
} from 'typeorm';
import type { ActiveMembership } from '../../common/auth/auth.types.js';
import { todayInAppTimeZone } from '../../common/utils/dates.js';
import {
  fromScaled,
  MONEY_SCALE,
  PRICE_SCALE,
  QTY_SCALE,
  ratio,
  toScaled,
  unitPrice,
} from '../../common/utils/decimal.js';
import { AuditLogService } from '../audit-log/audit-log.service.js';
import { AuditAction } from '../audit-log/entities/audit-log.entity.js';
import { Especie } from '../catalogs/entities/especie.entity.js';
import { Proveedor } from '../catalogs/entities/proveedor.entity.js';
import { TipoServicio } from '../catalogs/entities/tipo-servicio.entity.js';
import { CyclesService } from '../cycles/cycles.service.js';
import { Cycle } from '../cycles/entities/cycle.entity.js';
import { FileStorageService } from '../file-storage/file-storage.service.js';
import { UploadPurpose } from '../file-storage/upload-purposes.js';
import { FishStockService } from '../fish-stock/fish-stock.service.js';
import { Insumo } from '../inventory/entities/insumo.entity.js';
import { LoteInventario } from '../inventory/entities/lote-inventario.entity.js';
import { InventoryService } from '../inventory/inventory.service.js';
import {
  Membership,
  MembershipRole,
} from '../memberships/entities/membership.entity.js';
import { User } from '../users/entities/user.entity.js';
import {
  CATEGORY_LABEL,
  CATEGORY_RULES,
  FieldRule,
  VENTA_UNIDADES,
} from './category-rules.js';
import {
  CreateTransactionDto,
  ListTransactionsQuery,
  UpdateTransactionDto,
} from './dto/transaction.dto.js';
import {
  SyncStatus,
  Transaction,
  TransactionCategory,
} from './entities/transaction.entity.js';

type Actor = ActiveMembership & { userId: string };

/** The editable state of a transaction, as exact column values. */
interface Draft {
  categoria: TransactionCategory;
  cycleId: string | null;
  insumoId: string | null;
  proveedorId: string | null;
  especieId: string | null;
  tipoServicioId: string | null;
  cantidadPeces: number | null;
  monto: string;
  cantidad: string | null;
  unidad: string | null;
  fecha: string;
  descripcion: string | null;
  facturaUrl: string | null;
}

interface Refs {
  cycle: Cycle | null;
  insumo: Insumo | null;
}

export interface TransactionView {
  id: string;
  type: Transaction['type'];
  categoria: TransactionCategory;
  cycleId: string | null;
  cycleName: string | null;
  insumo: { id: string; nombre: string } | null;
  proveedor: { id: string; nombre: string } | null;
  especie: { id: string; nombre: string } | null;
  tipoServicio: { id: string; nombre: string } | null;
  cantidadPeces: number | null;
  monto: number;
  cantidad: number | null;
  unidad: string | null;
  fecha: string;
  descripcion: string | null;
  /** Short-lived signed URL of the invoice; never the storage key. */
  facturaUrl: string | null;
  /** Purchase lot opened by this transaction (insumo purchases only). */
  lote: {
    id: string;
    precioUnitario: number;
    cantidadComprada: number;
    cantidadRestante: number;
  } | null;
  registradoPorUserId: string;
  registradoPor: string | null;
  offlineUuid: string | null;
  syncStatus: Transaction['syncStatus'];
  createdAt: Date;
  updatedAt: Date;
}

const DRAFT_FIELDS = [
  'categoria',
  'cycleId',
  'insumoId',
  'proveedorId',
  'especieId',
  'tipoServicioId',
  'cantidadPeces',
  'monto',
  'cantidad',
  'unidad',
  'fecha',
  'descripcion',
  'facturaUrl',
] as const;

const FIELD_LABEL: Record<string, string> = {
  cycleId: 'el ciclo',
  insumoId: 'el insumo',
  proveedorId: 'el proveedor',
  especieId: 'la especie',
  tipoServicioId: 'el tipo de servicio',
  cantidadPeces: 'la cantidad de peces',
  cantidad: 'la cantidad',
  unidad: 'la unidad',
};

const qtyColumn = (v: number | null | undefined) =>
  v === null || v === undefined
    ? null
    : fromScaled(toScaled(v, QTY_SCALE), QTY_SCALE);
const moneyColumn = (v: number) =>
  fromScaled(toScaled(v, MONEY_SCALE), MONEY_SCALE);
const num = (v: string | null) => (v === null ? null : Number(v));

const snapshot = (tx: Pick<Transaction, (typeof DRAFT_FIELDS)[number]>) =>
  Object.fromEntries(DRAFT_FIELDS.map((f) => [f, tx[f]]));

function isUniqueViolation(error: unknown): boolean {
  return (
    error instanceof QueryFailedError &&
    (error.driverError as { code?: string }).code === '23505'
  );
}

/**
 * Transactions (HU-14 to HU-18, HU-20). Every category's validation and side
 * effects come from CATEGORY_RULES:
 * - ALIMENTO_CONCENTRADO / INSUMOS_QUIMICOS: no cycle; opens a purchase lot
 *   and raises company stock. Never consumes (consumption is separate, 4.4).
 * - ALEVINOS: adds fish to the cycle; VENTA_PESCADO: removes them (never
 *   below zero).
 * Edits and deletions undo exactly what the transaction did, atomically.
 */
@Injectable()
export class TransactionsService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly cycles: CyclesService,
    private readonly inventory: InventoryService,
    private readonly fishStock: FishStockService,
    private readonly fileStorage: FileStorageService,
    private readonly audit: AuditLogService,
  ) {}

  // --- Create (HU-14, HU-15, HU-20) ----------------------------------------

  /**
   * `fromOfflineQueue`: sent by the PWA's offline queue (HU-29), stored as
   * SINCRONIZADA. `replayed` is true when the offlineUuid was already
   * processed (HU-30): the existing record is returned and nothing is
   * created — even if its cycle has been closed since.
   */
  async create(
    actor: Actor,
    dto: CreateTransactionDto,
    options: { fromOfflineQueue?: boolean } = {},
  ): Promise<{ transaction: TransactionView; replayed: boolean }> {
    const rule = CATEGORY_RULES[dto.categoria];
    if (dto.type && dto.type !== rule.type) {
      throw new BadRequestException(
        `${CATEGORY_LABEL[dto.categoria]} es un ${rule.type}, no un ${dto.type}`,
      );
    }

    let replayed = false;
    try {
      const id = await this.dataSource.transaction(async (manager) => {
        if (dto.offlineUuid) {
          const existing = await this.byOfflineUuid(
            manager,
            actor.companyId,
            dto.offlineUuid,
          );
          if (existing) {
            replayed = true;
            return existing.id;
          }
        }

        const draft: Draft = {
          categoria: dto.categoria,
          cycleId: dto.cycleId ?? null,
          insumoId: dto.insumoId ?? null,
          proveedorId: dto.proveedorId ?? null,
          especieId: dto.especieId ?? null,
          tipoServicioId: dto.tipoServicioId ?? null,
          cantidadPeces: dto.cantidadPeces ?? null,
          monto: moneyColumn(dto.monto),
          cantidad: qtyColumn(dto.cantidad),
          unidad: dto.unidad ?? null,
          fecha: dto.fecha,
          descripcion: dto.descripcion ?? null,
          facturaUrl: dto.facturaUrl ?? null,
        };
        const refs = await this.validate(manager, actor.companyId, draft, null);
        if (refs.insumo) draft.unidad = refs.insumo.unidadMedidaDefault;

        const tx = await manager.getRepository(Transaction).save({
          ...draft,
          companyId: actor.companyId,
          type: rule.type,
          registradoPorUserId: actor.userId,
          offlineUuid: dto.offlineUuid ?? null,
          syncStatus:
            options.fromOfflineQueue && dto.offlineUuid
              ? SyncStatus.SINCRONIZADA
              : null,
        });

        if (rule.purchaseLot) await this.openLot(manager, actor.companyId, tx);
        await this.applyFishDelta(manager, null, tx);

        await this.log(
          manager,
          actor,
          AuditAction.CREATE,
          tx.id,
          null,
          snapshot(tx),
        );
        return tx.id;
      });
      return { transaction: await this.get(actor, id), replayed };
    } catch (error) {
      // Same offline UUID submitted twice at once: return the winner.
      if (dto.offlineUuid && isUniqueViolation(error)) {
        const existing = await this.byOfflineUuid(
          this.dataSource.manager,
          actor.companyId,
          dto.offlineUuid,
        );
        if (existing) {
          return {
            transaction: await this.get(actor, existing.id),
            replayed: true,
          };
        }
      }
      throw error;
    }
  }

  // --- Edit / delete (HU-17, admin only) -----------------------------------

  async update(
    actor: Actor,
    id: string,
    dto: UpdateTransactionDto,
  ): Promise<TransactionView> {
    await this.dataSource.transaction(async (manager) => {
      const existing = await this.lockOwn(manager, actor.companyId, id);
      const previous = { ...existing } as Transaction;
      const rule = CATEGORY_RULES[existing.categoria];
      if (existing.cycleId) {
        await this.cycles.lockActiveForWrite(
          manager,
          actor.companyId,
          existing.cycleId,
        );
      }

      const draft: Draft = {
        ...(snapshot(existing) as unknown as Draft),
        ...this.definedOnly({
          cycleId: dto.cycleId,
          insumoId: dto.insumoId,
          proveedorId: dto.proveedorId,
          especieId: dto.especieId,
          tipoServicioId: dto.tipoServicioId,
          cantidadPeces: dto.cantidadPeces,
          monto: dto.monto === undefined ? undefined : moneyColumn(dto.monto),
          cantidad:
            dto.cantidad === undefined ? undefined : qtyColumn(dto.cantidad),
          unidad: dto.unidad,
          fecha: dto.fecha,
          descripcion: dto.descripcion,
          facturaUrl: dto.facturaUrl,
        }),
      };
      const refs = await this.validate(
        manager,
        actor.companyId,
        draft,
        existing,
      );
      if (refs.insumo) draft.unidad = refs.insumo.unidadMedidaDefault;

      const before = snapshot(existing);

      if (rule.purchaseLot) {
        const lotChanged =
          draft.insumoId !== existing.insumoId ||
          draft.cantidad !== existing.cantidad ||
          draft.monto !== existing.monto ||
          draft.fecha !== existing.fecha;
        if (lotChanged) {
          await this.inventory.removePurchaseLot(manager, existing.id);
          await this.openLot(manager, actor.companyId, {
            ...existing,
            ...draft,
          } as Transaction);
        } else if (draft.proveedorId !== existing.proveedorId) {
          await this.inventory.setLotProveedor(
            manager,
            existing.id,
            draft.proveedorId!,
          );
        }
      }

      Object.assign(existing, draft);
      await this.applyFishDelta(manager, previous, existing, 'modificar');

      await manager.getRepository(Transaction).save(existing);
      await this.log(
        manager,
        actor,
        AuditAction.UPDATE,
        existing.id,
        before,
        snapshot(existing),
      );
    });
    return this.get(actor, id);
  }

  async remove(actor: Actor, id: string): Promise<void> {
    await this.dataSource.transaction(async (manager) => {
      const existing = await this.lockOwn(manager, actor.companyId, id);
      const rule = CATEGORY_RULES[existing.categoria];
      if (existing.cycleId) {
        await this.cycles.lockActiveForWrite(
          manager,
          actor.companyId,
          existing.cycleId,
        );
      }

      if (rule.purchaseLot) {
        await this.inventory.removePurchaseLot(manager, existing.id);
      }
      await this.applyFishDelta(manager, existing, null, 'eliminar');

      // Soft delete: the row stays for history and audit.
      await manager.getRepository(Transaction).softDelete(existing.id);
      await this.log(
        manager,
        actor,
        AuditAction.DELETE,
        existing.id,
        snapshot(existing),
        null,
      );
    });
  }

  // --- Read (HU-18) ----------------------------------------------------------

  async list(actor: Actor, query: ListTransactionsQuery) {
    const ownOnly = await this.restrictedToOwn(actor);
    const qb = this.baseQuery().where('t.companyId = :companyId', {
      companyId: actor.companyId,
    });
    if (ownOnly) {
      qb.andWhere('t.registradoPorUserId = :userId', { userId: actor.userId });
    }
    if (query.from) qb.andWhere('t.fecha >= :from', { from: query.from });
    if (query.to) qb.andWhere('t.fecha <= :to', { to: query.to });
    if (query.cycleId)
      qb.andWhere('t.cycleId = :cycleId', { cycleId: query.cycleId });
    if (query.categoria) {
      qb.andWhere('t.categoria = :categoria', { categoria: query.categoria });
    }
    if (query.type) qb.andWhere('t.type = :type', { type: query.type });

    const limit = query.limit ?? 50;
    const offset = query.offset ?? 0;
    const [rows, total] = await qb
      .orderBy('t.fecha', 'DESC')
      .addOrderBy('t.createdAt', 'DESC')
      .skip(offset)
      .take(limit)
      .getManyAndCount();

    return {
      items: await this.toViews(rows),
      total,
      limit,
      offset,
      /** True when an operator without dashboard access sees only their own. */
      soloPropias: ownOnly,
    };
  }

  async get(actor: Actor, id: string): Promise<TransactionView> {
    const qb = this.baseQuery().where(
      't.id = :id AND t.companyId = :companyId',
      {
        id,
        companyId: actor.companyId,
      },
    );
    if (await this.restrictedToOwn(actor)) {
      qb.andWhere('t.registradoPorUserId = :userId', { userId: actor.userId });
    }
    const row = await qb.getOne();
    if (!row) throw new NotFoundException('Transacción no encontrada');
    return (await this.toViews([row]))[0];
  }

  // --- Price history (HU-34, HU-38) -----------------------------------------

  /** Alevinos bought per species: price per fish over time (4.5). */
  async especiePriceHistory(companyId: string, especieId: string) {
    const rows = await this.baseQuery()
      .where(
        't.companyId = :companyId AND t.especieId = :especieId AND t.categoria = :cat',
        {
          companyId,
          especieId,
          cat: TransactionCategory.ALEVINOS,
        },
      )
      .orderBy('t.fecha', 'ASC')
      .addOrderBy('t.createdAt', 'ASC')
      .getMany();
    return {
      available: true as const,
      unidad: 'pez',
      entries: rows.map((t) => ({
        transactionId: t.id,
        fecha: t.fecha,
        monto: Number(t.monto),
        cantidadPeces: t.cantidadPeces!,
        precioPorPez: Number(
          fromScaled(
            ratio(
              toScaled(t.monto, MONEY_SCALE),
              BigInt(t.cantidadPeces!) * 100n,
              PRICE_SCALE,
            ),
            PRICE_SCALE,
          ),
        ),
        proveedorId: t.proveedorId,
        proveedorNombre: t.proveedor?.nombre ?? null,
        cycleName: t.cycle?.name ?? null,
      })),
    };
  }

  /** Labor / maintenance per type: price per unit of work over time (4.7). */
  async tipoServicioPriceHistory(companyId: string, tipoServicioId: string) {
    const rows = await this.baseQuery()
      .where(
        't.companyId = :companyId AND t.tipoServicioId = :tipoServicioId',
        {
          companyId,
          tipoServicioId,
        },
      )
      .orderBy('t.fecha', 'ASC')
      .addOrderBy('t.createdAt', 'ASC')
      .getMany();
    return {
      available: true as const,
      unidad: 'unidad de trabajo',
      entries: rows.map((t) => ({
        transactionId: t.id,
        fecha: t.fecha,
        monto: Number(t.monto),
        cantidad: Number(t.cantidad),
        unidad: t.unidad,
        precioPorUnidad: Number(
          fromScaled(
            ratio(
              toScaled(t.monto, MONEY_SCALE) * 10n,
              toScaled(t.cantidad!, QTY_SCALE),
              PRICE_SCALE,
            ),
            PRICE_SCALE,
          ),
        ),
        proveedorId: t.proveedorId,
        proveedorNombre: t.proveedor?.nombre ?? null,
        descripcion: t.descripcion,
        cycleName: t.cycle?.name ?? null,
      })),
    };
  }

  // --- Validation ------------------------------------------------------------

  /**
   * Checks the draft against its category's rules and resolves every
   * reference inside the company. New references must be active; a
   * reference the transaction already had may since have been deactivated.
   * Cycle-scoped categories lock their cycle (must be ACTIVO).
   */
  private async validate(
    manager: EntityManager,
    companyId: string,
    draft: Draft,
    previous: Transaction | null,
  ): Promise<Refs> {
    const rule = CATEGORY_RULES[draft.categoria];
    const label = CATEGORY_LABEL[draft.categoria];

    const check = (field: keyof Draft, fieldRule: FieldRule) => {
      const value = draft[field];
      const present = value !== null && value !== undefined;
      if (fieldRule === 'required' && !present) {
        throw new BadRequestException(`${label}: falta ${FIELD_LABEL[field]}`);
      }
      if (fieldRule === 'forbidden' && present) {
        throw new BadRequestException(
          draft.categoria === TransactionCategory.ALIMENTO_CONCENTRADO ||
            draft.categoria === TransactionCategory.INSUMOS_QUIMICOS
            ? field === 'cycleId'
              ? `${label}: las compras de insumos van al inventario de la empresa y no se asocian a un ciclo`
              : `${label}: ${FIELD_LABEL[field]} no aplica a esta categoría`
            : `${label}: ${FIELD_LABEL[field]} no aplica a esta categoría`,
        );
      }
    };
    check('cycleId', rule.cycle);
    check('insumoId', rule.insumo);
    check('proveedorId', rule.proveedor);
    check('especieId', rule.especie);
    check('tipoServicioId', rule.tipoServicio);
    check('cantidadPeces', rule.cantidadPeces);
    check('cantidad', rule.cantidad);
    if (!rule.purchaseLot) check('unidad', rule.unidad);

    if (draft.fecha > todayInAppTimeZone()) {
      throw new BadRequestException('La fecha no puede estar en el futuro');
    }
    if (
      draft.categoria === TransactionCategory.VENTA_PESCADO &&
      draft.unidad !== null &&
      !(VENTA_UNIDADES as readonly string[]).includes(draft.unidad)
    ) {
      throw new BadRequestException(
        'La venta de pescado se cobra por «kg» o por «unidad»',
      );
    }

    let cycle: Cycle | null = null;
    if (draft.cycleId) {
      cycle =
        draft.cycleId === previous?.cycleId
          ? await this.cycles.getEntityInCompany(companyId, draft.cycleId)
          : await this.cycles.lockActiveForWrite(
              manager,
              companyId,
              draft.cycleId,
            );
      if (draft.fecha < cycle.fechaSiembra) {
        throw new BadRequestException(
          `La fecha no puede ser anterior a la siembra del ciclo «${cycle.name}»`,
        );
      }
    }

    const insumo = await this.reference(
      manager,
      Insumo,
      companyId,
      draft.insumoId,
      previous?.insumoId,
      'el insumo',
    );
    if (
      insumo &&
      rule.insumoCategoria &&
      insumo.categoriaPadre !== rule.insumoCategoria
    ) {
      throw new BadRequestException(
        `«${insumo.nombre}» no es un insumo de tipo ${rule.insumoCategoria === 'ALIMENTO' ? 'alimento' : 'químico'}`,
      );
    }
    await this.reference(
      manager,
      Proveedor,
      companyId,
      draft.proveedorId,
      previous?.proveedorId,
      'el proveedor',
    );
    await this.reference(
      manager,
      Especie,
      companyId,
      draft.especieId,
      previous?.especieId,
      'la especie',
    );
    const tipo = await this.reference(
      manager,
      TipoServicio,
      companyId,
      draft.tipoServicioId,
      previous?.tipoServicioId,
      'el tipo de servicio',
    );
    if (
      tipo &&
      rule.tipoServicioCategoria &&
      tipo.categoriaPadre !== rule.tipoServicioCategoria
    ) {
      throw new BadRequestException(
        `«${tipo.nombre}» no es un tipo de servicio de ${rule.tipoServicioCategoria === 'MANO_DE_OBRA' ? 'mano de obra' : 'mantenimiento'}`,
      );
    }

    if (draft.facturaUrl && draft.facturaUrl !== previous?.facturaUrl) {
      if (
        !this.fileStorage.isValidKey(
          draft.facturaUrl,
          UploadPurpose.INVOICE,
          companyId,
        )
      ) {
        throw new BadRequestException('La factura adjunta no es válida');
      }
    }

    return { cycle, insumo };
  }

  private async reference<
    T extends { id: string; isActive: boolean; nombre: string },
  >(
    manager: EntityManager,
    entity: new () => T,
    companyId: string,
    id: string | null,
    previousId: string | null | undefined,
    noun: string,
  ): Promise<T | null> {
    if (!id) return null;
    const item = (await manager
      .getRepository(entity)
      .findOneBy({ id, companyId } as never)) as T | null;
    if (!item) throw new NotFoundException(`No se encontró ${noun}`);
    if (!item.isActive && id !== previousId) {
      throw new ConflictException(`«${item.nombre}» está desactivado`);
    }
    return item;
  }

  // --- Side effects ------------------------------------------------------------

  private async openLot(
    manager: EntityManager,
    companyId: string,
    tx: Transaction,
  ): Promise<LoteInventario> {
    return this.inventory.addPurchaseLot(manager, {
      companyId,
      insumoId: tx.insumoId!,
      proveedorId: tx.proveedorId!,
      transactionId: tx.id,
      cantidad: tx.cantidad!,
      precioUnitario: fromScaled(
        unitPrice(
          toScaled(tx.monto, MONEY_SCALE),
          toScaled(tx.cantidad!, QTY_SCALE),
        ),
        PRICE_SCALE,
      ),
      fechaCompra: tx.fecha,
    });
  }

  /**
   * Applies the NET fish-stock change between two states of a transaction
   * (null = didn't exist). Netting matters: raising an alevinos purchase from
   * 1000 to 1200 fish after 900 were sold must add 200, not first remove 1000.
   */
  private async applyFishDelta(
    manager: EntityManager,
    before: Transaction | null,
    after: Transaction | null,
    action?: 'modificar' | 'eliminar',
  ): Promise<void> {
    const deltas = new Map<
      string,
      { cycleId: string; especieId: string; n: number }
    >();
    const add = (tx: Transaction | null, sign: 1 | -1) => {
      const effect = tx ? CATEGORY_RULES[tx.categoria].fishStock : undefined;
      if (!tx || !effect || !tx.cycleId || !tx.especieId || !tx.cantidadPeces)
        return;
      const key = `${tx.cycleId}:${tx.especieId}`;
      const entry = deltas.get(key) ?? {
        cycleId: tx.cycleId,
        especieId: tx.especieId,
        n: 0,
      };
      entry.n += sign * effect * tx.cantidadPeces;
      deltas.set(key, entry);
    };
    add(before, -1);
    add(after, 1);

    for (const { cycleId, especieId, n } of deltas.values()) {
      if (n > 0) {
        await this.fishStock.increment(manager, cycleId, especieId, n);
      } else if (n < 0) {
        const especie = await manager
          .getRepository(Especie)
          .findOneByOrFail({ id: especieId });
        try {
          await this.fishStock.decrement(manager, cycleId, especie, -n);
        } catch (error) {
          if (action && error instanceof ConflictException) {
            throw new ConflictException(
              `No se puede ${action} la transacción: ${error.message.charAt(0).toLowerCase()}${error.message.slice(1)}`,
            );
          }
          throw error;
        }
      }
    }
  }

  // --- helpers ---------------------------------------------------------------

  private async lockOwn(
    manager: EntityManager,
    companyId: string,
    id: string,
  ): Promise<Transaction> {
    const tx = await manager.getRepository(Transaction).findOne({
      where: { id, companyId },
      lock: { mode: 'pessimistic_write' },
    });
    if (!tx) throw new NotFoundException('Transacción no encontrada');
    return tx;
  }

  private byOfflineUuid(
    manager: EntityManager,
    companyId: string,
    offlineUuid: string,
  ) {
    return manager
      .getRepository(Transaction)
      .findOne({ where: { companyId, offlineUuid }, withDeleted: true });
  }

  /** HU-18: an operator without dashboard access sees only their own. */
  private async restrictedToOwn(actor: Actor): Promise<boolean> {
    if (actor.role === MembershipRole.ADMIN) return false;
    const membership = await this.dataSource
      .getRepository(Membership)
      .findOneBy({ id: actor.membershipId });
    return !membership?.puedeVerDashboard;
  }

  private baseQuery(): SelectQueryBuilder<Transaction> {
    return this.dataSource
      .getRepository(Transaction)
      .createQueryBuilder('t')
      .leftJoinAndSelect('t.cycle', 'cycle')
      .leftJoinAndSelect('t.insumo', 'insumo')
      .leftJoinAndSelect('t.proveedor', 'proveedor')
      .leftJoinAndSelect('t.especie', 'especie')
      .leftJoinAndSelect('t.tipoServicio', 'tipoServicio');
  }

  private definedOnly<T extends object>(values: T): Partial<T> {
    return Object.fromEntries(
      Object.entries(values).filter(([, v]) => v !== undefined),
    ) as Partial<T>;
  }

  private async toViews(rows: Transaction[]): Promise<TransactionView[]> {
    if (!rows.length) return [];
    const userIds = [...new Set(rows.map((r) => r.registradoPorUserId))];
    const users = await this.dataSource
      .getRepository(User)
      .find({ where: { id: In(userIds) }, withDeleted: true });
    const names = new Map(users.map((u) => [u.id, u.name]));
    const lots = await this.dataSource
      .getRepository(LoteInventario)
      .find({ where: { transactionId: In(rows.map((r) => r.id)) } });
    const lotByTx = new Map(lots.map((l) => [l.transactionId, l]));
    const ref = (item: { id: string; nombre: string } | null | undefined) =>
      item ? { id: item.id, nombre: item.nombre } : null;

    return Promise.all(
      rows.map(async (t) => {
        const lot = lotByTx.get(t.id);
        return {
          id: t.id,
          type: t.type,
          categoria: t.categoria,
          cycleId: t.cycleId,
          cycleName: t.cycle?.name ?? null,
          insumo: ref(t.insumo),
          proveedor: ref(t.proveedor),
          especie: ref(t.especie),
          tipoServicio: ref(t.tipoServicio),
          cantidadPeces: t.cantidadPeces,
          monto: Number(t.monto),
          cantidad: num(t.cantidad),
          unidad: t.unidad,
          fecha: t.fecha,
          descripcion: t.descripcion,
          facturaUrl: await this.fileStorage
            .resolveDownloadUrl(t.facturaUrl)
            .catch(() => null),
          lote: lot
            ? {
                id: lot.id,
                precioUnitario: Number(lot.precioUnitario),
                cantidadComprada: Number(lot.cantidadComprada),
                cantidadRestante: Number(lot.cantidadRestante),
              }
            : null,
          registradoPorUserId: t.registradoPorUserId,
          registradoPor: names.get(t.registradoPorUserId) ?? null,
          offlineUuid: t.offlineUuid,
          syncStatus: t.syncStatus,
          createdAt: t.createdAt,
          updatedAt: t.updatedAt,
        };
      }),
    );
  }

  private log(
    manager: EntityManager,
    actor: Actor,
    action: AuditAction,
    entityId: string,
    previousValue: object | null,
    newValue: object | null,
  ) {
    return this.audit.log(
      {
        userId: actor.userId,
        companyId: actor.companyId,
        action,
        entityName: 'Transaction',
        entityId,
        previousValue,
        newValue,
      },
      manager,
    );
  }
}
