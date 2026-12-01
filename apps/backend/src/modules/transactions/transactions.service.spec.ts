import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { QueryFailedError, type DataSource } from 'typeorm';
import { vi } from 'vitest';
import {
  actor,
  auditMock,
  COMPANY_A,
  COMPANY_B,
  EARLIER,
  FakeManager,
  fakeDataSource,
  PAST,
} from '../../../test/unit/fakes.js';
import type { AuditLogService } from '../audit-log/audit-log.service.js';
import { Especie } from '../catalogs/entities/especie.entity.js';
import { Proveedor } from '../catalogs/entities/proveedor.entity.js';
import { TipoServicio } from '../catalogs/entities/tipo-servicio.entity.js';
import type { CyclesService } from '../cycles/cycles.service.js';
import { CycleStatus } from '../cycles/entities/cycle.entity.js';
import type { FileStorageService } from '../file-storage/file-storage.service.js';
import type { FishStockService } from '../fish-stock/fish-stock.service.js';
import { Insumo } from '../inventory/entities/insumo.entity.js';
import type { InventoryService } from '../inventory/inventory.service.js';
import type { CreateTransactionDto } from './dto/transaction.dto.js';
import {
  SyncStatus,
  Transaction,
  TransactionCategory as C,
  TransactionType,
} from './entities/transaction.entity.js';
import { TransactionsService } from './transactions.service.js';

/**
 * Stage 11 — what each transaction category does to inventory and fish
 * stock, cycle-state enforcement, company scoping, and offline idempotency.
 * Persistence is mocked; the real-database counterpart is
 * test/transactions.e2e-spec.ts.
 */

const CYCLE = {
  id: 'cycle-1',
  name: 'Estanque 1',
  fechaSiembra: EARLIER,
  status: CycleStatus.ACTIVO,
  farm: { companyId: COMPANY_A },
};

const CATALOG = {
  alimento: {
    id: 'insumo-alimento',
    companyId: COMPANY_A,
    nombre: 'Concentrado 32%',
    isActive: true,
    categoriaPadre: 'ALIMENTO',
    unidadMedidaDefault: 'kg',
  },
  quimico: {
    id: 'insumo-quimico',
    companyId: COMPANY_A,
    nombre: 'Cal agrícola',
    isActive: true,
    categoriaPadre: 'QUIMICO',
    unidadMedidaDefault: 'kg',
  },
  proveedor: {
    id: 'proveedor-1',
    companyId: COMPANY_A,
    nombre: 'Agro Caribe',
    isActive: true,
  },
  especie: {
    id: 'especie-1',
    companyId: COMPANY_A,
    nombre: 'Mojarra roja',
    isActive: true,
  },
  tipo: {
    id: 'tipo-1',
    companyId: COMPANY_A,
    nombre: 'Apretar malla',
    isActive: true,
    categoriaPadre: 'MANO_DE_OBRA',
  },
};

function setup() {
  const manager = new FakeManager();
  const audit = auditMock();

  // Catalog lookups honour the companyId filter, like the real query does.
  const scoped =
    (rows: { id: string; companyId: string }[]) =>
    async (where: { id: string; companyId: string }) =>
      rows.find((r) => r.id === where.id && r.companyId === where.companyId) ??
      null;
  manager
    .repo(Insumo)
    .findOneBy.mockImplementation(scoped([CATALOG.alimento, CATALOG.quimico]));
  manager
    .repo(Proveedor)
    .findOneBy.mockImplementation(scoped([CATALOG.proveedor]));
  manager.repo(Especie).findOneBy.mockImplementation(scoped([CATALOG.especie]));
  manager
    .repo(Especie)
    .findOneByOrFail.mockImplementation(async () => CATALOG.especie);
  manager
    .repo(TipoServicio)
    .findOneBy.mockImplementation(scoped([CATALOG.tipo]));
  manager
    .repo(Transaction)
    .save.mockImplementation(async (t: object) => ({ id: 'tx-1', ...t }));

  const cycles = {
    lockActiveForWrite: vi.fn(
      async (_m: unknown, companyId: string, id: string) => {
        if (id !== CYCLE.id || companyId !== CYCLE.farm.companyId) {
          throw new NotFoundException('Ciclo no encontrado');
        }
        return CYCLE;
      },
    ),
    getEntityInCompany: vi.fn(async () => CYCLE),
  };
  const inventory = {
    addPurchaseLot: vi.fn(async () => ({ id: 'lot-1' })),
    removePurchaseLot: vi.fn(async () => undefined),
    setLotProveedor: vi.fn(async () => undefined),
    consume: vi.fn(),
    adjust: vi.fn(),
  };
  const fishStock = {
    increment: vi.fn(async () => 0),
    decrement: vi.fn(async () => 0),
  };
  const fileStorage = { isValidKey: vi.fn(() => true) };

  const ds = fakeDataSource(manager);
  const service = new TransactionsService(
    ds as unknown as DataSource,
    cycles as unknown as CyclesService,
    inventory as unknown as InventoryService,
    fishStock as unknown as FishStockService,
    fileStorage as unknown as FileStorageService,
    audit as unknown as AuditLogService,
  );
  // The read-back after a write is a query-builder view; not under test here.
  vi.spyOn(service, 'get').mockImplementation(
    async (_actor, id) => ({ id }) as never,
  );
  return { service, manager, ds, cycles, inventory, fishStock, audit };
}

const purchase = (over: Partial<CreateTransactionDto> = {}) =>
  ({
    categoria: C.ALIMENTO_CONCENTRADO,
    insumoId: CATALOG.alimento.id,
    proveedorId: CATALOG.proveedor.id,
    cantidad: 25,
    monto: 1_500_000,
    fecha: PAST,
    ...over,
  }) as CreateTransactionDto;

const alevinos = (over: Partial<CreateTransactionDto> = {}) =>
  ({
    categoria: C.ALEVINOS,
    cycleId: CYCLE.id,
    especieId: CATALOG.especie.id,
    proveedorId: CATALOG.proveedor.id,
    cantidadPeces: 1000,
    monto: 2_000_000,
    fecha: PAST,
    ...over,
  }) as CreateTransactionDto;

const venta = (over: Partial<CreateTransactionDto> = {}) =>
  ({
    categoria: C.VENTA_PESCADO,
    cycleId: CYCLE.id,
    especieId: CATALOG.especie.id,
    cantidadPeces: 300,
    cantidad: 150,
    unidad: 'kg',
    monto: 3_000_000,
    fecha: PAST,
    ...over,
  }) as CreateTransactionDto;

describe('TransactionsService — category → inventory movement', () => {
  it('an insumo purchase opens a lot into company stock, with no cycle and no consumption', async () => {
    const { service, manager, inventory, fishStock, cycles } = setup();

    await service.create(actor(), purchase());

    expect(manager.repo(Transaction).save).toHaveBeenCalledWith(
      expect.objectContaining({
        categoria: C.ALIMENTO_CONCENTRADO,
        type: TransactionType.EGRESO,
        cycleId: null,
        companyId: COMPANY_A,
        // The unit always comes from the insumo, never from the client.
        unidad: 'kg',
      }),
    );
    expect(inventory.addPurchaseLot).toHaveBeenCalledOnce();
    const [, lot] = inventory.addPurchaseLot.mock.calls[0] as unknown as [
      unknown,
      Record<string, string>,
    ];
    expect(lot).toMatchObject({
      companyId: COMPANY_A,
      insumoId: CATALOG.alimento.id,
      proveedorId: CATALOG.proveedor.id,
      transactionId: 'tx-1',
      fechaCompra: PAST,
    });
    expect(Number(lot.cantidad)).toBe(25);
    // precioUnitario = monto / cantidad = 1.500.000 / 25
    expect(Number(lot.precioUnitario)).toBe(60_000);

    // A purchase never draws stock down and never touches a cycle or fish.
    expect(inventory.consume).not.toHaveBeenCalled();
    expect(inventory.removePurchaseLot).not.toHaveBeenCalled();
    expect(cycles.lockActiveForWrite).not.toHaveBeenCalled();
    expect(fishStock.increment).not.toHaveBeenCalled();
    expect(fishStock.decrement).not.toHaveBeenCalled();
  });

  it('refuses to attach an insumo purchase to a cycle', async () => {
    const { service, manager, inventory } = setup();

    await expect(
      service.create(actor(), purchase({ cycleId: CYCLE.id })),
    ).rejects.toThrow(/no se asocian a un ciclo/);
    expect(manager.repo(Transaction).save).not.toHaveBeenCalled();
    expect(inventory.addPurchaseLot).not.toHaveBeenCalled();
  });

  it('refuses a chemical insumo booked as feed (and vice versa)', async () => {
    const { service, inventory } = setup();

    await expect(
      service.create(actor(), purchase({ insumoId: CATALOG.quimico.id })),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      service.create(
        actor(),
        purchase({
          categoria: C.INSUMOS_QUIMICOS,
          insumoId: CATALOG.alimento.id,
        }),
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(inventory.addPurchaseLot).not.toHaveBeenCalled();
  });

  it('alevinos add cantidadPeces to the cycle, opening no lot', async () => {
    const { service, inventory, fishStock, cycles } = setup();

    await service.create(actor(), alevinos());

    expect(cycles.lockActiveForWrite).toHaveBeenCalledWith(
      expect.anything(),
      COMPANY_A,
      CYCLE.id,
    );
    expect(fishStock.increment).toHaveBeenCalledWith(
      expect.anything(),
      CYCLE.id,
      CATALOG.especie.id,
      1000,
    );
    expect(fishStock.decrement).not.toHaveBeenCalled();
    expect(inventory.addPurchaseLot).not.toHaveBeenCalled();
  });

  it('venta de pescado removes cantidadPeces from the cycle', async () => {
    const { service, fishStock, inventory } = setup();

    await service.create(actor(), venta());

    expect(fishStock.decrement).toHaveBeenCalledWith(
      expect.anything(),
      CYCLE.id,
      expect.objectContaining({ id: CATALOG.especie.id }),
      300,
    );
    expect(fishStock.increment).not.toHaveBeenCalled();
    expect(inventory.addPurchaseLot).not.toHaveBeenCalled();
  });

  it('venta de pescado always requires the fish count, even billed per kg', async () => {
    const { service, fishStock } = setup();

    await expect(
      service.create(actor(), venta({ cantidadPeces: undefined })),
    ).rejects.toThrow(/cantidad de peces/);
    expect(fishStock.decrement).not.toHaveBeenCalled();
  });

  it('a sale larger than the stock fails the whole write (nothing audited)', async () => {
    const { service, fishStock, audit } = setup();
    fishStock.decrement.mockRejectedValueOnce(
      new ConflictException('El ciclo solo tiene 100 peces'),
    );

    await expect(service.create(actor(), venta())).rejects.toBeInstanceOf(
      ConflictException,
    );
    // Thrown inside dataSource.transaction → the DB rolls the insert back.
    expect(audit.log).not.toHaveBeenCalled();
  });

  it('plain categories move neither inventory nor fish', async () => {
    const { service, inventory, fishStock } = setup();

    for (const categoria of [
      C.SERVICIOS,
      C.TRANSPORTE,
      C.OTROS,
      C.VENTA_SUBPRODUCTOS,
      C.OTROS_INGRESOS,
    ]) {
      await service.create(actor(), {
        categoria,
        cycleId: CYCLE.id,
        monto: 100_000,
        fecha: PAST,
      } as CreateTransactionDto);
    }
    expect(inventory.addPurchaseLot).not.toHaveBeenCalled();
    expect(inventory.consume).not.toHaveBeenCalled();
    expect(fishStock.increment).not.toHaveBeenCalled();
    expect(fishStock.decrement).not.toHaveBeenCalled();
  });

  it('rejects a declared type that contradicts the category', async () => {
    const { service, manager } = setup();

    await expect(
      service.create(actor(), alevinos({ type: TransactionType.INGRESO })),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(manager.repo(Transaction).save).not.toHaveBeenCalled();
  });
});

describe('TransactionsService — closed cycles', () => {
  it('a CERRADO cycle receives no new transactions', async () => {
    const { service, cycles, manager, fishStock } = setup();
    cycles.lockActiveForWrite.mockRejectedValueOnce(
      new ConflictException('El ciclo «Estanque 1» ya está cerrado'),
    );

    await expect(service.create(actor(), alevinos())).rejects.toBeInstanceOf(
      ConflictException,
    );
    expect(manager.repo(Transaction).save).not.toHaveBeenCalled();
    expect(fishStock.increment).not.toHaveBeenCalled();
  });
});

describe('TransactionsService — edits and deletions reverse exactly', () => {
  const stored = (over: Partial<Transaction> = {}) =>
    ({
      id: 'tx-9',
      companyId: COMPANY_A,
      type: TransactionType.EGRESO,
      categoria: C.ALEVINOS,
      cycleId: CYCLE.id,
      insumoId: null,
      proveedorId: CATALOG.proveedor.id,
      especieId: CATALOG.especie.id,
      tipoServicioId: null,
      cantidadPeces: 1000,
      monto: '2000000.00',
      cantidad: null,
      unidad: null,
      fecha: PAST,
      descripcion: null,
      facturaUrl: null,
      ...over,
    }) as Transaction;

  function withStored(tx: Transaction) {
    const ctx = setup();
    ctx.manager
      .repo(Transaction)
      .findOne.mockImplementation(
        async ({ where }: { where: { id: string; companyId: string } }) =>
          where.id === tx.id && where.companyId === tx.companyId ? tx : null,
      );
    return ctx;
  }

  it('raising an alevinos purchase adds only the difference', async () => {
    const { service, fishStock } = withStored(stored());

    await service.update(actor(), 'tx-9', { cantidadPeces: 1200 });

    expect(fishStock.increment).toHaveBeenCalledWith(
      expect.anything(),
      CYCLE.id,
      CATALOG.especie.id,
      200,
    );
    expect(fishStock.decrement).not.toHaveBeenCalled();
  });

  it('lowering an alevinos purchase removes only the difference', async () => {
    const { service, fishStock } = withStored(stored());

    await service.update(actor(), 'tx-9', { cantidadPeces: 400 });

    expect(fishStock.decrement).toHaveBeenCalledWith(
      expect.anything(),
      CYCLE.id,
      expect.objectContaining({ id: CATALOG.especie.id }),
      600,
    );
    expect(fishStock.increment).not.toHaveBeenCalled();
  });

  it('deleting alevinos takes the fish back out; deleting a sale puts them back', async () => {
    const a = withStored(stored());
    await a.service.remove(actor(), 'tx-9');
    expect(a.fishStock.decrement).toHaveBeenCalledWith(
      expect.anything(),
      CYCLE.id,
      expect.anything(),
      1000,
    );
    expect(a.manager.repo(Transaction).softDelete).toHaveBeenCalledWith('tx-9');

    const v = withStored(
      stored({
        categoria: C.VENTA_PESCADO,
        type: TransactionType.INGRESO,
        proveedorId: null,
        cantidadPeces: 300,
      }),
    );
    await v.service.remove(actor(), 'tx-9');
    expect(v.fishStock.increment).toHaveBeenCalledWith(
      expect.anything(),
      CYCLE.id,
      CATALOG.especie.id,
      300,
    );
  });

  it('deleting a purchase removes its lot (and its stock)', async () => {
    const { service, inventory } = withStored(
      stored({
        categoria: C.ALIMENTO_CONCENTRADO,
        cycleId: null,
        especieId: null,
        cantidadPeces: null,
        insumoId: CATALOG.alimento.id,
        cantidad: '25.000',
      }),
    );

    await service.remove(actor(), 'tx-9');

    expect(inventory.removePurchaseLot).toHaveBeenCalledWith(
      expect.anything(),
      'tx-9',
    );
  });

  it("another company's transaction is not found and is left untouched", async () => {
    const { service, manager, fishStock } = withStored(stored());

    await expect(
      service.remove(actor({ companyId: COMPANY_B }), 'tx-9'),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(manager.repo(Transaction).softDelete).not.toHaveBeenCalled();
    expect(fishStock.decrement).not.toHaveBeenCalled();
  });
});

describe('TransactionsService — company scoping', () => {
  it("cannot reference another company's insumo, especie or cycle", async () => {
    const { service, manager, inventory, fishStock } = setup();
    const other = actor({ companyId: COMPANY_B });

    // Company B's token, company A's ids: every lookup misses.
    await expect(service.create(other, purchase())).rejects.toBeInstanceOf(
      NotFoundException,
    );
    await expect(service.create(other, alevinos())).rejects.toBeInstanceOf(
      NotFoundException,
    );
    expect(manager.repo(Transaction).save).not.toHaveBeenCalled();
    expect(inventory.addPurchaseLot).not.toHaveBeenCalled();
    expect(fishStock.increment).not.toHaveBeenCalled();
  });

  it('stamps new transactions with the token company, never a client value', async () => {
    const { service, manager } = setup();
    // A forged companyId in the body is not even part of the DTO; it would be
    // stripped by the ValidationPipe, and the service ignores it regardless.
    await service.create(actor(), {
      ...purchase(),
      companyId: COMPANY_B,
    } as CreateTransactionDto);

    expect(manager.repo(Transaction).save).toHaveBeenCalledWith(
      expect.objectContaining({ companyId: COMPANY_A }),
    );
  });
});

describe('TransactionsService — offline sync idempotency', () => {
  const UUID = '0b6c3f4e-1d2a-4c55-9e1f-2a3b4c5d6e7f';

  it('a resent offlineUuid returns the existing record and creates nothing', async () => {
    const { service, manager, fishStock, audit } = setup();
    manager.repo(Transaction).findOne.mockResolvedValueOnce({ id: 'tx-first' });

    const result = await service.create(
      actor(),
      alevinos({ offlineUuid: UUID }),
      { fromOfflineQueue: true },
    );

    expect(result).toEqual({ transaction: { id: 'tx-first' }, replayed: true });
    expect(manager.repo(Transaction).findOne).toHaveBeenCalledWith({
      where: { companyId: COMPANY_A, offlineUuid: UUID },
      // A soft-deleted original still counts as processed.
      withDeleted: true,
    });
    expect(manager.repo(Transaction).save).not.toHaveBeenCalled();
    expect(fishStock.increment).not.toHaveBeenCalled();
    expect(audit.log).not.toHaveBeenCalled();
  });

  it('the first submission is stored once, as SINCRONIZADA', async () => {
    const { service, manager, fishStock } = setup();

    const result = await service.create(
      actor(),
      alevinos({ offlineUuid: UUID }),
      { fromOfflineQueue: true },
    );

    expect(result.replayed).toBe(false);
    expect(manager.repo(Transaction).save).toHaveBeenCalledOnce();
    expect(manager.repo(Transaction).save).toHaveBeenCalledWith(
      expect.objectContaining({
        offlineUuid: UUID,
        syncStatus: SyncStatus.SINCRONIZADA,
      }),
    );
    expect(fishStock.increment).toHaveBeenCalledOnce();
  });

  it('an online transaction carries no sync status', async () => {
    const { service, manager } = setup();
    await service.create(actor(), alevinos());
    expect(manager.repo(Transaction).save).toHaveBeenCalledWith(
      expect.objectContaining({ offlineUuid: null, syncStatus: null }),
    );
  });

  it('two simultaneous submissions: the loser gets the winner (unique violation)', async () => {
    const { service, manager, ds } = setup();
    ds.transaction.mockRejectedValueOnce(
      new QueryFailedError(
        'INSERT',
        [],
        Object.assign(new Error('dup'), {
          code: '23505',
        }),
      ),
    );
    manager
      .repo(Transaction)
      .findOne.mockResolvedValueOnce({ id: 'tx-winner' });

    const result = await service.create(
      actor(),
      alevinos({ offlineUuid: UUID }),
      { fromOfflineQueue: true },
    );

    expect(result).toEqual({
      transaction: { id: 'tx-winner' },
      replayed: true,
    });
  });

  it('other database errors are not mistaken for a replay', async () => {
    const { service, ds } = setup();
    const failure = new QueryFailedError(
      'INSERT',
      [],
      Object.assign(new Error('check'), { code: '23514' }),
    );
    ds.transaction.mockRejectedValueOnce(failure);

    await expect(
      service.create(actor(), alevinos({ offlineUuid: UUID })),
    ).rejects.toBe(failure);
  });

  it('the idempotency key is per company', async () => {
    const { service, manager } = setup();
    await service
      .create(actor({ companyId: COMPANY_B }), alevinos({ offlineUuid: UUID }))
      .catch(() => undefined);

    expect(manager.repo(Transaction).findOne).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { companyId: COMPANY_B, offlineUuid: UUID },
      }),
    );
  });
});
