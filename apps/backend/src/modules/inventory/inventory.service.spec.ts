import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import type { DataSource } from 'typeorm';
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
import { Proveedor } from '../catalogs/entities/proveedor.entity.js';
import type { CyclesService } from '../cycles/cycles.service.js';
import { Cycle } from '../cycles/entities/cycle.entity.js';
import { Transaction } from '../transactions/entities/transaction.entity.js';
import { AjusteInventario } from './entities/ajuste-inventario.entity.js';
import { ConsumoInventario } from './entities/consumo-inventario.entity.js';
import { Insumo } from './entities/insumo.entity.js';
import { Inventario } from './entities/inventario.entity.js';
import { LoteInventario } from './entities/lote-inventario.entity.js';
import { InventoryService } from './inventory.service.js';

/**
 * Stage 11 — purchase vs. consumption vs. manual adjustment, and FIFO
 * through the real service (lot selection order, multi-lot draws, the
 * stored cost and breakdown). The pure FIFO planner has its own spec
 * (fifo.spec.ts); this one checks the service wires it correctly.
 */

interface LotRow {
  id: string;
  insumoId: string;
  proveedorId: string;
  transactionId: string | null;
  cantidadComprada: string;
  cantidadRestante: string;
  precioUnitario: string;
  fechaCompra: string;
  createdAt: Date;
}

const INSUMO = {
  id: 'insumo-1',
  companyId: COMPANY_A,
  nombre: 'Concentrado 32%',
  isActive: true,
  categoriaPadre: 'ALIMENTO',
  unidadMedidaDefault: 'kg',
  umbralAlerta: null,
};
const CYCLE = { id: 'cycle-1', name: 'Estanque 1', fechaSiembra: EARLIER };

const lot = (
  id: string,
  fechaCompra: string,
  cantidad: string,
  precio: string,
  createdAt = `${fechaCompra}T12:00:00Z`,
): LotRow => ({
  id,
  insumoId: INSUMO.id,
  proveedorId: 'proveedor-1',
  transactionId: `tx-${id}`,
  cantidadComprada: cantidad,
  cantidadRestante: cantidad,
  precioUnitario: precio,
  fechaCompra,
  createdAt: new Date(createdAt),
});

/** Sorts like ORDER BY with the TypeORM `order` option. */
function ordered(rows: LotRow[], order: Record<string, 'ASC' | 'DESC'>) {
  return [...rows].sort((a, b) => {
    for (const [key, dir] of Object.entries(order)) {
      const x = a[key as keyof LotRow] as string | Date;
      const y = b[key as keyof LotRow] as string | Date;
      if (x < y) return dir === 'ASC' ? -1 : 1;
      if (x > y) return dir === 'ASC' ? 1 : -1;
    }
    return 0;
  });
}

function setup(lots: LotRow[], stock?: string) {
  const manager = new FakeManager();
  const audit = auditMock();
  const total = lots.reduce((s, l) => s + Number(l.cantidadRestante), 0);
  const inventario = {
    id: 'inv-1',
    insumoId: INSUMO.id,
    stock: stock ?? total.toFixed(3),
  };

  manager
    .repo(Insumo)
    .findOneBy.mockImplementation(
      async (w: { id: string; companyId: string }) =>
        w.id === INSUMO.id && w.companyId === INSUMO.companyId ? INSUMO : null,
    );
  manager.repo(Insumo).findOneByOrFail.mockImplementation(async () => INSUMO);
  manager
    .repo(Proveedor)
    .findOneBy.mockImplementation(async (w: { companyId: string }) =>
      w.companyId === COMPANY_A ? { id: 'proveedor-1' } : null,
    );
  manager.repo(Inventario).findOne.mockImplementation(async () => inventario);
  manager.repo(Inventario).save.mockImplementation(async (v: object) => v);

  const lotRepo = manager.repo(LoteInventario);
  lotRepo.find.mockImplementation(
    async (opts: {
      where: { insumoId: string };
      order: Record<string, 'ASC' | 'DESC'>;
    }) =>
      ordered(
        lots.filter(
          (l) =>
            l.insumoId === opts.where.insumoId &&
            Number(l.cantidadRestante) > 0,
        ),
        opts.order,
      ),
  );
  lotRepo.findOne.mockImplementation(
    async (opts: {
      where: { insumoId?: string; transactionId?: string };
      order?: Record<string, 'ASC' | 'DESC'>;
    }) => {
      if (opts.where.transactionId) {
        return (
          lots.find((l) => l.transactionId === opts.where.transactionId) ?? null
        );
      }
      const mine = lots.filter((l) => l.insumoId === opts.where.insumoId);
      return ordered(mine, opts.order ?? {})[0] ?? null;
    },
  );
  lotRepo.update.mockImplementation(
    async (id: string, patch: Partial<LotRow>) => {
      Object.assign(
        lots.find((l) => l.id === id)!,
        patch,
      );
    },
  );
  manager
    .repo(ConsumoInventario)
    .save.mockImplementation(async (v: object) => ({
      id: 'consumo-1',
      createdAt: new Date(),
      ...v,
    }));

  const cycles = {
    lockActiveForWrite: vi.fn(async (_m: unknown, companyId: string) => {
      if (companyId !== COMPANY_A)
        throw new NotFoundException('Ciclo no encontrado');
      return CYCLE;
    }),
  };

  const service = new InventoryService(
    fakeDataSource(manager) as unknown as DataSource,
    cycles as unknown as CyclesService,
    audit as unknown as AuditLogService,
  );
  return { service, manager, lots, inventario, cycles, audit, lotRepo };
}

/** Oldest first: 10 kg @ 60.000, 20 kg @ 50.000, 5 kg @ 55.000 — stored shuffled. */
const threeLots = () => [
  lot('new', '2026-01-10', '5.000', '55000.0000'),
  lot('old', '2026-01-02', '10.000', '60000.0000'),
  lot('mid', '2026-01-05', '20.000', '50000.0000'),
];

const remaining = (lots: LotRow[]) =>
  Object.fromEntries(lots.map((l) => [l.id, l.cantidadRestante]));

describe('InventoryService — FIFO consumption', () => {
  it('asks for the lots oldest purchase first, with a row lock', async () => {
    const { service, lotRepo } = setup(threeLots());
    await service.consume(actor(), CYCLE.id, {
      insumoId: INSUMO.id,
      cantidad: 1,
      fecha: PAST,
    });
    expect(lotRepo.find).toHaveBeenCalledWith(
      expect.objectContaining({
        order: { fechaCompra: 'ASC', createdAt: 'ASC', id: 'ASC' },
        lock: { mode: 'pessimistic_write' },
      }),
    );
  });

  it('draws from the oldest lot first', async () => {
    const { service, lots, inventario } = setup(threeLots());

    const { consumo, stockResultante, advertencias } = await service.consume(
      actor(),
      CYCLE.id,
      { insumoId: INSUMO.id, cantidad: 4, fecha: PAST },
    );

    expect(remaining(lots)).toEqual({
      new: '5.000',
      old: '6.000',
      mid: '20.000',
    });
    expect(consumo.costoCalculado).toBe(240_000); // 4 × 60.000
    expect(consumo.loteBreakdown.map((d) => d.loteId)).toEqual(['old']);
    expect(stockResultante).toBe(31);
    expect(inventario.stock).toBe('31.000');
    expect(advertencias).toEqual([]);
  });

  it('spans several lots, costing each part at its own lot price', async () => {
    const { service, lots, manager } = setup(threeLots());

    const { consumo, stockResultante } = await service.consume(
      actor(),
      CYCLE.id,
      { insumoId: INSUMO.id, cantidad: 32, fecha: PAST },
    );

    // 10 @ 60.000 + 20 @ 50.000 + 2 @ 55.000 = 1.710.000
    expect(consumo.costoCalculado).toBe(1_710_000);
    expect(
      consumo.loteBreakdown.map((d) => [d.loteId, d.cantidad, d.costo]),
    ).toEqual([
      ['old', 10, 600_000],
      ['mid', 20, 1_000_000],
      ['new', 2, 110_000],
    ]);
    expect(remaining(lots)).toEqual({
      new: '3.000',
      old: '0.000',
      mid: '0.000',
    });
    expect(stockResultante).toBe(3);

    const saved = manager.repo(ConsumoInventario).save.mock.calls[0][0] as {
      cycleId: string;
      costoCalculado: string;
      cantidad: string;
    };
    expect(saved).toMatchObject({
      cycleId: CYCLE.id,
      costoCalculado: '1710000.00',
      cantidad: '32.000',
    });
  });

  it('is the FIFO cost — not the average nor the latest price', async () => {
    const { service } = setup(threeLots());
    const { consumo } = await service.consume(actor(), CYCLE.id, {
      insumoId: INSUMO.id,
      cantidad: 15,
      fecha: PAST,
    });
    // 10 @ 60.000 + 5 @ 50.000. Average would be 803.571,43; latest 825.000.
    expect(consumo.costoCalculado).toBe(850_000);
  });

  it('breaks same-day ties by registration order', async () => {
    const { service, lots } = setup([
      lot(
        'later',
        '2026-01-05',
        '10.000',
        '70000.0000',
        '2026-01-05T15:00:00Z',
      ),
      lot(
        'earlier',
        '2026-01-05',
        '10.000',
        '40000.0000',
        '2026-01-05T08:00:00Z',
      ),
    ]);
    const { consumo } = await service.consume(actor(), CYCLE.id, {
      insumoId: INSUMO.id,
      cantidad: 5,
      fecha: PAST,
    });
    expect(consumo.costoCalculado).toBe(200_000);
    expect(remaining(lots)).toEqual({ later: '10.000', earlier: '5.000' });
  });

  it('skips exhausted lots', async () => {
    const lots = threeLots();
    lots[1].cantidadRestante = '0.000'; // "old" already used up
    const { service } = setup(lots, '25.000');
    const { consumo } = await service.consume(actor(), CYCLE.id, {
      insumoId: INSUMO.id,
      cantidad: 3,
      fecha: PAST,
    });
    expect(consumo.loteBreakdown.map((d) => d.loteId)).toEqual(['mid']);
    expect(consumo.costoCalculado).toBe(150_000);
  });

  it('running out warns but does not block, costing the shortfall at the latest price', async () => {
    const { service, inventario } = setup(threeLots());

    const { consumo, stockResultante, advertencias } = await service.consume(
      actor(),
      CYCLE.id,
      { insumoId: INSUMO.id, cantidad: 40, fecha: PAST },
    );

    // 1.875.000 for the 35 kg in lots + 5 kg × 55.000 (latest lot).
    expect(consumo.costoCalculado).toBe(2_150_000);
    expect(consumo.loteBreakdown.at(-1)).toMatchObject({
      loteId: 'new',
      cantidad: 5,
      precioUnitario: 55_000,
      faltante: true,
    });
    expect(stockResultante).toBe(-5);
    expect(inventario.stock).toBe('-5.000');
    expect(advertencias.map((w) => w.codigo)).toEqual([
      'STOCK_NEGATIVO',
      'SIN_LOTES_SUFICIENTES',
    ]);
  });

  it('consumption is non-financial: no Transaction, no new lot', async () => {
    const { service, manager } = setup(threeLots());
    await service.consume(actor(), CYCLE.id, {
      insumoId: INSUMO.id,
      cantidad: 12,
      fecha: PAST,
    });

    expect(manager.touched(Transaction)).toBe(false);
    expect(manager.repo(LoteInventario).save).not.toHaveBeenCalled();
    expect(manager.repo(ConsumoInventario).save).toHaveBeenCalledOnce();
  });

  it('a closed cycle consumes nothing', async () => {
    const { service, cycles, lots, inventario, manager } = setup(threeLots());
    cycles.lockActiveForWrite.mockRejectedValueOnce(
      new ConflictException('El ciclo ya está cerrado'),
    );

    await expect(
      service.consume(actor(), CYCLE.id, {
        insumoId: INSUMO.id,
        cantidad: 5,
        fecha: PAST,
      }),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(remaining(lots)).toEqual(remaining(threeLots()));
    expect(inventario.stock).toBe('35.000');
    expect(manager.repo(ConsumoInventario).save).not.toHaveBeenCalled();
  });

  it("cannot consume another company's insumo", async () => {
    const { service, cycles, lots } = setup(threeLots());
    cycles.lockActiveForWrite.mockResolvedValueOnce(CYCLE);

    await expect(
      service.consume(actor({ companyId: COMPANY_B }), CYCLE.id, {
        insumoId: INSUMO.id,
        cantidad: 5,
        fecha: PAST,
      }),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(remaining(lots)).toEqual(remaining(threeLots()));
  });
});

describe('InventoryService — purchase lots', () => {
  it('a purchase opens a full lot and raises stock by what was bought', async () => {
    const { service, manager, inventario } = setup(threeLots());

    await service.addPurchaseLot(manager as never, {
      companyId: COMPANY_A,
      insumoId: INSUMO.id,
      proveedorId: 'proveedor-1',
      transactionId: 'tx-new',
      cantidad: 25,
      precioUnitario: 48_000,
      fechaCompra: PAST,
    });

    expect(manager.repo(LoteInventario).save).toHaveBeenCalledWith(
      expect.objectContaining({
        transactionId: 'tx-new',
        cantidadComprada: '25.000',
        cantidadRestante: '25.000',
        precioUnitario: '48000.0000',
        fechaCompra: PAST,
      }),
    );
    expect(inventario.stock).toBe('60.000');
    expect(manager.touched(ConsumoInventario)).toBe(false);
  });

  it('undoing a purchase whose lot was already drawn from is refused', async () => {
    const lots = threeLots();
    lots[1].cantidadRestante = '4.000'; // 6 of 10 kg consumed
    const { service, manager, inventario } = setup(lots, '29.000');

    await expect(
      service.removePurchaseLot(manager as never, 'tx-old'),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(inventario.stock).toBe('29.000');
    expect(manager.repo(LoteInventario).delete).not.toHaveBeenCalled();
  });

  it('undoing an untouched purchase removes its lot and its stock', async () => {
    const { service, manager, inventario } = setup(threeLots());

    await service.removePurchaseLot(manager as never, 'tx-mid');

    expect(manager.repo(LoteInventario).delete).toHaveBeenCalledWith('mid');
    expect(inventario.stock).toBe('15.000');
  });
});

describe('InventoryService — manual adjustment', () => {
  it('moves stock only: no lot, consumption, transaction or cycle is touched', async () => {
    const { service, manager, inventario, lots, audit } = setup(threeLots());

    const { stockResultante } = await service.adjust(actor(), INSUMO.id, {
      cantidad: -3,
      motivo: 'Bulto roto por humedad',
      fecha: PAST,
    });

    expect(stockResultante).toBe(32);
    expect(inventario.stock).toBe('32.000');
    expect(manager.repo(AjusteInventario).save).toHaveBeenCalledWith(
      expect.objectContaining({
        cantidad: '-3.000',
        motivo: 'Bulto roto por humedad',
      }),
    );
    for (const entity of [
      Transaction,
      LoteInventario,
      ConsumoInventario,
      Cycle,
    ]) {
      expect(manager.touched(entity)).toBe(false);
    }
    expect(remaining(lots)).toEqual(remaining(threeLots()));
    expect(audit.log).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'ADJUST', entityName: 'Inventario' }),
      expect.anything(),
    );
  });

  it('cannot take stock below zero', async () => {
    const { service, manager, inventario } = setup(threeLots());

    await expect(
      service.adjust(actor(), INSUMO.id, { cantidad: -36, motivo: 'Conteo' }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(inventario.stock).toBe('35.000');
    expect(manager.repo(AjusteInventario).save).not.toHaveBeenCalled();
  });

  it("cannot adjust another company's insumo", async () => {
    const { service, inventario } = setup(threeLots());
    await expect(
      service.adjust(actor({ companyId: COMPANY_B }), INSUMO.id, {
        cantidad: 5,
        motivo: 'Conteo',
      }),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(inventario.stock).toBe('35.000');
  });
});
