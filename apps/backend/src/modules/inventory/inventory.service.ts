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
  MoreThan,
  QueryFailedError,
} from 'typeorm';
import type { ActiveMembership } from '../../common/auth/auth.types.js';
import { todayInAppTimeZone } from '../../common/utils/dates.js';
import {
  fromScaled,
  MONEY_SCALE,
  PRICE_SCALE,
  QTY_SCALE,
  toScaled,
} from '../../common/utils/decimal.js';
import { AuditLogService } from '../audit-log/audit-log.service.js';
import { AuditAction } from '../audit-log/entities/audit-log.entity.js';
import { Proveedor } from '../catalogs/entities/proveedor.entity.js';
import { CyclesService } from '../cycles/cycles.service.js';
import { Cycle } from '../cycles/entities/cycle.entity.js';
import { User } from '../users/entities/user.entity.js';
import { CreateAjusteDto, CreateConsumoDto } from './dto/inventory.dto.js';
import { AjusteInventario } from './entities/ajuste-inventario.entity.js';
import {
  ConsumoInventario,
  LoteDraw,
} from './entities/consumo-inventario.entity.js';
import { Insumo } from './entities/insumo.entity.js';
import { Inventario } from './entities/inventario.entity.js';
import { LoteInventario } from './entities/lote-inventario.entity.js';
import { planFifo } from './fifo.js';

type Actor = ActiveMembership & { userId: string };

const qty = (value: string | number) => toScaled(value, QTY_SCALE);
const qtyText = (value: bigint) => fromScaled(value, QTY_SCALE);
const num = (value: string | null) => (value === null ? null : Number(value));

export interface InventoryLevel {
  insumoId: string;
  nombre: string;
  categoriaPadre: Insumo['categoriaPadre'];
  unidadMedidaDefault: string;
  isActive: boolean;
  stock: number;
  umbralAlerta: number | null;
  /** HU-23: stock strictly below the threshold. */
  bajoStock: boolean;
  lastUpdated: Date;
}

export type WarningCode =
  'STOCK_NEGATIVO' | 'SIN_LOTES_SUFICIENTES' | 'SIN_PRECIO_REFERENCIA';

export interface InventoryWarning {
  codigo: WarningCode;
  mensaje: string;
}

export interface ConsumoView {
  id: string;
  cycleId: string;
  insumoId: string;
  insumoNombre: string;
  unidad: string;
  cantidad: number;
  costoCalculado: number;
  loteBreakdown: {
    loteId: string | null;
    cantidad: number;
    precioUnitario: number;
    costo: number;
    faltante: boolean;
  }[];
  fecha: string;
  registradoPorUserId: string;
  registradoPor: string | null;
  createdAt: Date;
}

export type MovementType = 'COMPRA' | 'CONSUMO' | 'AJUSTE';

export interface InventoryMovement {
  tipo: MovementType;
  id: string;
  fecha: string;
  /** Signed: + enters stock, − leaves it. */
  cantidad: number;
  detalle: string;
  precioUnitario: number | null;
  costo: number | null;
  registradoPor: string | null;
  createdAt: Date;
}

export interface PurchaseLotInput {
  companyId: string;
  insumoId: string;
  proveedorId: string;
  transactionId?: string | null;
  cantidad: string | number;
  precioUnitario: string | number;
  fechaCompra: string;
}

/**
 * Company-level insumo stock: purchase lots in, FIFO consumption and manual
 * adjustments out (INSTRUCTIONS.md 4.3, 4.4, 4.8).
 *
 * Concurrency: every stock change first locks the insumo's Inventario row
 * (FOR UPDATE), so two consumptions of the same insumo can't draw the same
 * lot twice; consumption also takes a FOR SHARE lock on the cycle, so it
 * can't race a cycle close.
 */
function isUniqueViolation(error: unknown): boolean {
  return (
    error instanceof QueryFailedError &&
    (error.driverError as { code?: string }).code === '23505'
  );
}

@Injectable()
export class InventoryService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly cycles: CyclesService,
    private readonly audit: AuditLogService,
  ) {}

  // --- Levels & alerts (HU-23) --------------------------------------------

  async levels(
    companyId: string,
    options: { soloBajoStock?: boolean; includeInactive?: boolean } = {},
  ): Promise<InventoryLevel[]> {
    const qb = this.dataSource
      .getRepository(Inventario)
      .createQueryBuilder('inv')
      .innerJoinAndSelect('inv.insumo', 'i')
      .where('i.companyId = :companyId', { companyId })
      .orderBy('i.nombre', 'ASC');
    if (!options.includeInactive) qb.andWhere('i.isActive = true');

    const levels = (await qb.getMany()).map((inv) => this.toLevel(inv));
    return options.soloBajoStock ? levels.filter((l) => l.bajoStock) : levels;
  }

  async level(companyId: string, insumoId: string): Promise<InventoryLevel> {
    const inv = await this.dataSource
      .getRepository(Inventario)
      .createQueryBuilder('inv')
      .innerJoinAndSelect('inv.insumo', 'i')
      .where('i.id = :insumoId AND i.companyId = :companyId', {
        insumoId,
        companyId,
      })
      .getOne();
    if (!inv) throw new NotFoundException('No se encontró el insumo');
    return this.toLevel(inv);
  }

  // --- Purchase lots (called by Stage 7's purchase transaction) -----------

  /**
   * Opens a purchase lot and adds it to stock, inside the caller's
   * transaction (INSTRUCTIONS.md 4.3). Stage 7 calls this when it saves an
   * ALIMENTO_CONCENTRADO / INSUMOS_QUIMICOS purchase.
   */
  async addPurchaseLot(
    manager: EntityManager,
    input: PurchaseLotInput,
  ): Promise<LoteInventario> {
    const insumo = await manager.getRepository(Insumo).findOneBy({
      id: input.insumoId,
      companyId: input.companyId,
    });
    if (!insumo) throw new NotFoundException('No se encontró el insumo');
    const proveedor = await manager.getRepository(Proveedor).findOneBy({
      id: input.proveedorId,
      companyId: input.companyId,
    });
    if (!proveedor) throw new NotFoundException('No se encontró el proveedor');

    const cantidad = qty(input.cantidad);
    const precio = toScaled(input.precioUnitario, PRICE_SCALE);
    if (cantidad <= 0n) {
      throw new BadRequestException(
        'La cantidad comprada debe ser mayor que cero',
      );
    }
    if (precio < 0n) {
      throw new BadRequestException('El precio unitario no puede ser negativo');
    }

    const inventario = await this.lockInventario(manager, insumo.id);
    const lote = await manager.getRepository(LoteInventario).save({
      insumoId: insumo.id,
      proveedorId: proveedor.id,
      transactionId: input.transactionId ?? null,
      cantidadComprada: qtyText(cantidad),
      cantidadRestante: qtyText(cantidad),
      precioUnitario: fromScaled(precio, PRICE_SCALE),
      fechaCompra: input.fechaCompra,
    });
    inventario.stock = qtyText(qty(inventario.stock) + cantidad);
    await manager.getRepository(Inventario).save(inventario);
    return lote;
  }

  /** The lot a purchase transaction opened, if any. */
  lotForTransaction(
    manager: EntityManager,
    transactionId: string,
  ): Promise<LoteInventario | null> {
    return manager.getRepository(LoteInventario).findOne({
      where: { transactionId },
      lock: { mode: 'pessimistic_write' },
    });
  }

  /**
   * Undoes a purchase lot when its transaction is deleted or its quantity,
   * amount, insumo or date change (INSTRUCTIONS.md 4.2). Only possible while
   * nothing has been consumed from it: once FIFO drew from the lot, past
   * consumptions are costed at its price and must not change under them.
   */
  async removePurchaseLot(
    manager: EntityManager,
    transactionId: string,
  ): Promise<void> {
    const lot = await this.lotForTransaction(manager, transactionId);
    if (!lot) return;

    const comprada = qty(lot.cantidadComprada);
    const restante = qty(lot.cantidadRestante);
    if (restante !== comprada) {
      const insumo = await manager
        .getRepository(Insumo)
        .findOneByOrFail({ id: lot.insumoId });
      throw new ConflictException(
        `Ya se consumieron ${qtyText(comprada - restante)} de los ${qtyText(comprada)} ${insumo.unidadMedidaDefault} de esta compra de «${insumo.nombre}»: no se puede eliminar ni cambiar su cantidad, monto, insumo o fecha. Sí puedes cambiar el proveedor, la descripción o la factura.`,
      );
    }

    const inventario = await this.lockInventario(manager, lot.insumoId);
    inventario.stock = qtyText(qty(inventario.stock) - comprada);
    await manager.getRepository(Inventario).save(inventario);
    await manager.getRepository(LoteInventario).delete(lot.id);
  }

  /** Keeps the lot's supplier in sync with an edited purchase. */
  async setLotProveedor(
    manager: EntityManager,
    transactionId: string,
    proveedorId: string,
  ): Promise<void> {
    await manager
      .getRepository(LoteInventario)
      .update({ transactionId }, { proveedorId });
  }

  // --- FIFO consumption (HU-22) -------------------------------------------

  /**
   * `offlineUuid` (HU-30): when it was already processed, the consumption
   * recorded then is returned (`replayed: true`) and the stock is not drawn
   * again — even if the cycle has been closed since.
   */
  async consume(
    actor: Actor,
    cycleId: string,
    dto: CreateConsumoDto,
  ): Promise<{
    consumo: ConsumoView;
    stockResultante: number;
    advertencias: InventoryWarning[];
    replayed: boolean;
  }> {
    if (dto.offlineUuid) {
      const replay = await this.replayConsumo(actor, cycleId, dto.offlineUuid);
      if (replay) return replay;
    }
    try {
      return await this.recordConsumo(actor, cycleId, dto);
    } catch (error) {
      // Same offline UUID submitted twice at once: return the winner.
      if (dto.offlineUuid && isUniqueViolation(error)) {
        const replay = await this.replayConsumo(
          actor,
          cycleId,
          dto.offlineUuid,
        );
        if (replay) return replay;
      }
      throw error;
    }
  }

  private async replayConsumo(
    actor: Actor,
    cycleId: string,
    offlineUuid: string,
  ) {
    const existing = await this.dataSource
      .getRepository(ConsumoInventario)
      .findOne({
        where: { offlineUuid, insumo: { companyId: actor.companyId } },
        relations: { insumo: true },
      });
    if (!existing) return null;
    if (existing.cycleId !== cycleId) {
      throw new ConflictException(
        'Ese identificador ya se usó para un consumo de otro ciclo',
      );
    }
    const inventario = await this.dataSource
      .getRepository(Inventario)
      .findOneBy({ insumoId: existing.insumoId });
    const names = await this.userNames([existing.registradoPorUserId]);
    return {
      consumo: this.toConsumoView(
        existing,
        existing.insumo,
        names.get(existing.registradoPorUserId) ?? null,
      ),
      stockResultante: Number(inventario?.stock ?? 0),
      advertencias: [] as InventoryWarning[],
      replayed: true,
    };
  }

  private recordConsumo(actor: Actor, cycleId: string, dto: CreateConsumoDto) {
    return this.dataSource.transaction(async (manager) => {
      const cycle = await this.cycles.lockActiveForWrite(
        manager,
        actor.companyId,
        cycleId,
      );
      const fecha = this.validateDate(dto.fecha, cycle);

      const insumo = await manager.getRepository(Insumo).findOneBy({
        id: dto.insumoId,
        companyId: actor.companyId,
      });
      if (!insumo) throw new NotFoundException('No se encontró el insumo');
      if (!insumo.isActive) {
        throw new ConflictException(
          `El insumo «${insumo.nombre}» está desactivado`,
        );
      }

      const quantity = qty(dto.cantidad);
      const inventario = await this.lockInventario(manager, insumo.id);
      const lotRepo = manager.getRepository(LoteInventario);

      // Oldest purchase first; ties broken by creation order, then id.
      const lots = await lotRepo.find({
        where: { insumoId: insumo.id, cantidadRestante: MoreThan('0') },
        order: { fechaCompra: 'ASC', createdAt: 'ASC', id: 'ASC' },
        lock: { mode: 'pessimistic_write' },
      });
      const latest = await lotRepo.findOne({
        where: { insumoId: insumo.id },
        order: { fechaCompra: 'DESC', createdAt: 'DESC', id: 'DESC' },
      });

      const plan = planFifo(
        lots.map((lot) => ({
          id: lot.id,
          remaining: qty(lot.cantidadRestante),
          unitPrice: toScaled(lot.precioUnitario, PRICE_SCALE),
        })),
        quantity,
        latest
          ? {
              id: latest.id,
              unitPrice: toScaled(latest.precioUnitario, PRICE_SCALE),
            }
          : null,
      );

      // Apply the plan to each lot drawn from.
      for (const draw of plan.draws) {
        const lot = lots.find((l) => l.id === draw.loteId)!;
        lot.cantidadRestante = qtyText(
          qty(lot.cantidadRestante) - draw.quantity,
        );
        await lotRepo.update(lot.id, {
          cantidadRestante: lot.cantidadRestante,
        });
      }

      const stockBefore = qty(inventario.stock);
      const stockAfter = stockBefore - quantity;
      inventario.stock = qtyText(stockAfter);
      await manager.getRepository(Inventario).save(inventario);

      const breakdown: LoteDraw[] = plan.draws.map((draw) => ({
        loteId: draw.loteId,
        cantidad: qtyText(draw.quantity),
        precioUnitario: fromScaled(draw.unitPrice, PRICE_SCALE),
        costo: fromScaled(draw.cost, MONEY_SCALE),
      }));
      if (plan.shortfall > 0n) {
        breakdown.push({
          loteId: plan.shortfallPricing?.loteId ?? null,
          cantidad: qtyText(plan.shortfall),
          precioUnitario: fromScaled(
            plan.shortfallPricing?.unitPrice ?? 0n,
            PRICE_SCALE,
          ),
          costo: fromScaled(plan.shortfallPricing?.cost ?? 0n, MONEY_SCALE),
          faltante: true,
        });
      }

      const consumo = await manager.getRepository(ConsumoInventario).save({
        cycleId: cycle.id,
        insumoId: insumo.id,
        cantidad: qtyText(quantity),
        costoCalculado: fromScaled(plan.totalCost, MONEY_SCALE),
        loteBreakdown: breakdown,
        registradoPorUserId: actor.userId,
        fecha,
        offlineUuid: dto.offlineUuid ?? null,
      });

      await this.audit.log(
        {
          userId: actor.userId,
          companyId: actor.companyId,
          action: AuditAction.CREATE,
          entityName: 'ConsumoInventario',
          entityId: consumo.id,
          previousValue: null,
          newValue: {
            cycleId: cycle.id,
            insumoId: insumo.id,
            cantidad: consumo.cantidad,
            costoCalculado: consumo.costoCalculado,
            loteBreakdown: breakdown,
            stockAnterior: qtyText(stockBefore),
            stockResultante: inventario.stock,
          },
        },
        manager,
      );

      const advertencias = this.consumptionWarnings(
        insumo,
        stockAfter,
        plan.shortfall,
        plan.shortfallPricing !== null,
      );

      return {
        consumo: this.toConsumoView(consumo, insumo, null),
        stockResultante: Number(inventario.stock),
        advertencias,
        replayed: false,
      };
    });
  }

  async consumptionsForCycle(
    companyId: string,
    cycleId: string,
  ): Promise<ConsumoView[]> {
    await this.cycles.getEntityInCompany(companyId, cycleId);
    const rows = await this.dataSource.getRepository(ConsumoInventario).find({
      where: { cycleId },
      relations: { insumo: true },
      order: { fecha: 'DESC', createdAt: 'DESC' },
    });
    const names = await this.userNames(rows.map((r) => r.registradoPorUserId));
    return rows.map((row) =>
      this.toConsumoView(
        row,
        row.insumo,
        names.get(row.registradoPorUserId) ?? null,
      ),
    );
  }

  // --- Manual adjustment (HU-21) ------------------------------------------

  /**
   * Flat stock correction. Touches Inventario.stock only — never lots,
   * consumptions, transactions or cycle totals — so it cannot move any
   * financial figure. A negative adjustment can't leave stock below zero.
   */
  async adjust(
    actor: Actor,
    insumoId: string,
    dto: CreateAjusteDto,
  ): Promise<{ ajuste: AjusteInventario; stockResultante: number }> {
    return this.dataSource.transaction(async (manager) => {
      const insumo = await manager.getRepository(Insumo).findOneBy({
        id: insumoId,
        companyId: actor.companyId,
      });
      if (!insumo) throw new NotFoundException('No se encontró el insumo');

      const fecha = dto.fecha ?? todayInAppTimeZone();
      if (fecha > todayInAppTimeZone()) {
        throw new BadRequestException('La fecha no puede estar en el futuro');
      }

      const cantidad = qty(dto.cantidad);
      const inventario = await this.lockInventario(manager, insumo.id);
      const before = qty(inventario.stock);
      const after = before + cantidad;
      if (cantidad < 0n && after < 0n) {
        throw new BadRequestException(
          `El ajuste dejaría el stock de «${insumo.nombre}» en ${qtyText(after)} ${insumo.unidadMedidaDefault}; el stock actual es ${qtyText(before)}.`,
        );
      }

      const ajuste = await manager.getRepository(AjusteInventario).save({
        insumoId: insumo.id,
        cantidad: qtyText(cantidad),
        motivo: dto.motivo,
        fecha,
        registradoPorUserId: actor.userId,
      });
      inventario.stock = qtyText(after);
      await manager.getRepository(Inventario).save(inventario);

      await this.audit.log(
        {
          userId: actor.userId,
          companyId: actor.companyId,
          action: AuditAction.ADJUST,
          entityName: 'Inventario',
          entityId: inventario.id,
          previousValue: { insumoId: insumo.id, stock: qtyText(before) },
          newValue: {
            insumoId: insumo.id,
            stock: inventario.stock,
            ajusteId: ajuste.id,
            cantidad: ajuste.cantidad,
            motivo: ajuste.motivo,
          },
        },
        manager,
      );

      return { ajuste, stockResultante: Number(inventario.stock) };
    });
  }

  // --- History & price history --------------------------------------------

  /** Purchases, consumptions and adjustments of one insumo, newest first. */
  async movements(
    companyId: string,
    insumoId: string,
  ): Promise<InventoryMovement[]> {
    await this.level(companyId, insumoId);

    const [lots, consumos, ajustes] = await Promise.all([
      this.dataSource.getRepository(LoteInventario).find({
        where: { insumoId },
        relations: { proveedor: true },
      }),
      this.dataSource.getRepository(ConsumoInventario).find({
        where: { insumoId },
        relations: { cycle: true },
      }),
      this.dataSource
        .getRepository(AjusteInventario)
        .find({ where: { insumoId } }),
    ]);
    const names = await this.userNames([
      ...consumos.map((c) => c.registradoPorUserId),
      ...ajustes.map((a) => a.registradoPorUserId),
    ]);

    const movements: InventoryMovement[] = [
      ...lots.map((lot) => ({
        tipo: 'COMPRA' as const,
        id: lot.id,
        fecha: lot.fechaCompra,
        cantidad: Number(lot.cantidadComprada),
        detalle: `Compra a ${lot.proveedor.nombre}`,
        precioUnitario: Number(lot.precioUnitario),
        costo: null,
        registradoPor: null,
        createdAt: lot.createdAt,
      })),
      ...consumos.map((c) => ({
        tipo: 'CONSUMO' as const,
        id: c.id,
        fecha: c.fecha,
        cantidad: -Number(c.cantidad),
        detalle: `Consumo en el ciclo «${(c.cycle as Cycle).name}»`,
        precioUnitario: null,
        costo: Number(c.costoCalculado),
        registradoPor: names.get(c.registradoPorUserId) ?? null,
        createdAt: c.createdAt,
      })),
      ...ajustes.map((a) => ({
        tipo: 'AJUSTE' as const,
        id: a.id,
        fecha: a.fecha,
        cantidad: Number(a.cantidad),
        detalle: a.motivo,
        precioUnitario: null,
        costo: null,
        registradoPor: names.get(a.registradoPorUserId) ?? null,
        createdAt: a.createdAt,
      })),
    ];

    return movements.sort(
      (a, b) =>
        b.fecha.localeCompare(a.fecha) ||
        b.createdAt.getTime() - a.createdAt.getTime(),
    );
  }

  /** HU-19: unit price of every purchase lot, oldest first. */
  async priceHistory(companyId: string, insumoId: string) {
    const level = await this.level(companyId, insumoId);
    const lots = await this.dataSource.getRepository(LoteInventario).find({
      where: { insumoId },
      relations: { proveedor: true },
      order: { fechaCompra: 'ASC', createdAt: 'ASC' },
    });
    return {
      available: true as const,
      unidad: level.unidadMedidaDefault,
      entries: lots.map((lot) => ({
        loteId: lot.id,
        fechaCompra: lot.fechaCompra,
        precioUnitario: Number(lot.precioUnitario),
        cantidadComprada: Number(lot.cantidadComprada),
        proveedorId: lot.proveedorId,
        proveedorNombre: lot.proveedor.nombre,
      })),
    };
  }

  // --- helpers ---------------------------------------------------------------

  private async lockInventario(
    manager: EntityManager,
    insumoId: string,
  ): Promise<Inventario> {
    const inventario = await manager.getRepository(Inventario).findOne({
      where: { insumoId },
      lock: { mode: 'pessimistic_write' },
    });
    if (!inventario)
      throw new NotFoundException('El insumo no tiene inventario');
    return inventario;
  }

  private validateDate(fecha: string | undefined, cycle: Cycle): string {
    const value = fecha ?? todayInAppTimeZone();
    if (value > todayInAppTimeZone()) {
      throw new BadRequestException('La fecha no puede estar en el futuro');
    }
    if (value < cycle.fechaSiembra) {
      throw new BadRequestException(
        'La fecha no puede ser anterior a la siembra del ciclo',
      );
    }
    return value;
  }

  private consumptionWarnings(
    insumo: Insumo,
    stockAfter: bigint,
    shortfall: bigint,
    hadPriceReference: boolean,
  ): InventoryWarning[] {
    const unit = insumo.unidadMedidaDefault;
    const warnings: InventoryWarning[] = [];
    if (stockAfter < 0n) {
      warnings.push({
        codigo: 'STOCK_NEGATIVO',
        mensaje: `El stock de «${insumo.nombre}» quedó en ${qtyText(stockAfter)} ${unit}. Registra la compra pendiente o haz un ajuste de inventario.`,
      });
    }
    if (shortfall > 0n) {
      warnings.push({
        codigo: 'SIN_LOTES_SUFICIENTES',
        mensaje: `${qtyText(shortfall)} ${unit} no tenían lote de compra; se costearon con el precio de la compra más reciente.`,
      });
      if (!hadPriceReference) {
        warnings.push({
          codigo: 'SIN_PRECIO_REFERENCIA',
          mensaje: `«${insumo.nombre}» no tiene compras registradas, así que esa cantidad quedó costeada en $0.`,
        });
      }
    }
    return warnings;
  }

  private toLevel(inv: Inventario): InventoryLevel {
    const insumo = inv.insumo;
    const stock = qty(inv.stock);
    const umbral =
      insumo.umbralAlerta === null ? null : qty(insumo.umbralAlerta);
    return {
      insumoId: insumo.id,
      nombre: insumo.nombre,
      categoriaPadre: insumo.categoriaPadre,
      unidadMedidaDefault: insumo.unidadMedidaDefault,
      isActive: insumo.isActive,
      stock: Number(inv.stock),
      umbralAlerta: num(insumo.umbralAlerta),
      bajoStock: umbral !== null && stock < umbral,
      lastUpdated: inv.lastUpdated,
    };
  }

  private toConsumoView(
    row: ConsumoInventario,
    insumo: Insumo,
    registradoPor: string | null,
  ): ConsumoView {
    return {
      id: row.id,
      cycleId: row.cycleId,
      insumoId: row.insumoId,
      insumoNombre: insumo.nombre,
      unidad: insumo.unidadMedidaDefault,
      cantidad: Number(row.cantidad),
      costoCalculado: Number(row.costoCalculado),
      loteBreakdown: row.loteBreakdown.map((d) => ({
        loteId: d.loteId,
        cantidad: Number(d.cantidad),
        precioUnitario: Number(d.precioUnitario),
        costo: Number(d.costo),
        faltante: d.faltante === true,
      })),
      fecha: row.fecha,
      registradoPorUserId: row.registradoPorUserId,
      registradoPor,
      createdAt: row.createdAt,
    };
  }

  /** Names are shown even for deactivated members (INSTRUCTIONS.md 4.8). */
  private async userNames(ids: string[]): Promise<Map<string, string>> {
    const unique = [...new Set(ids)];
    if (!unique.length) return new Map();
    const users = await this.dataSource
      .getRepository(User)
      .find({ where: { id: In(unique) }, withDeleted: true });
    return new Map(users.map((u) => [u.id, u.name]));
  }
}
