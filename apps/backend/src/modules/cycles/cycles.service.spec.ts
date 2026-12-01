import { ConflictException, NotFoundException } from '@nestjs/common';
import type { DataSource } from 'typeorm';
import {
  actor,
  auditMock,
  COMPANY_A,
  COMPANY_B,
  EARLIER,
  FakeManager,
  fakeDataSource,
  PAST,
  queryBuilderMock,
} from '../../../test/unit/fakes.js';
import type { AuditLogService } from '../audit-log/audit-log.service.js';
import { CyclesService } from './cycles.service.js';
import { Cycle, CycleStatus } from './entities/cycle.entity.js';

/**
 * Stage 11 — cycle state transitions (ACTIVO → CERRADO is terminal) and the
 * closing snapshot (FIFO consumption in, raw insumo purchases out).
 */

function cycleRow(overrides: Partial<Cycle> = {}): Cycle {
  return {
    id: 'cycle-1',
    farmId: 'farm-1',
    name: 'Estanque 1',
    fechaSiembra: EARLIER,
    fechaCosecha: null,
    status: CycleStatus.ACTIVO,
    totalIngresos: null,
    totalEgresos: null,
    utilidadNeta: null,
    margen: null,
    farm: { id: 'farm-1', name: 'Finca Norte', companyId: COMPANY_A },
    createdAt: new Date('2026-01-01T00:00:00Z'),
    ...overrides,
  } as Cycle;
}

/** A transaction row as the closing query sees it. */
interface TxRow {
  cycleId: string | null;
  type: 'INGRESO' | 'EGRESO';
  monto: string;
  deletedAt?: Date | null;
  note: string;
}

function setup(
  cycle: Cycle,
  data: {
    transactions?: TxRow[];
    consumos?: { cycleId: string; costo: string }[];
  } = {},
) {
  const manager = new FakeManager();
  const audit = auditMock();
  const repo = manager.repo(Cycle);

  // Company-scoped lookup: only the owning company finds the cycle.
  repo.createQueryBuilder.mockImplementation(
    () =>
      queryBuilderMock((p) =>
        p.id === cycle.id && p.companyId === cycle.farm.companyId
          ? cycle
          : null,
      ).qb,
  );
  repo.findOne.mockImplementation(async () => cycle);
  repo.save.mockImplementation(async (c: Cycle) => c);

  // Evaluates the two closing queries over in-memory rows, honouring the
  // WHERE clause the service sends (cycleId match, not soft-deleted).
  manager.query.mockImplementation(async (sql: string, params: unknown[]) => {
    const [cycleId] = params;
    if (sql.includes('FROM transactions')) {
      expect(sql).toContain('"cycleId" = $1');
      expect(sql).toContain('"deletedAt" IS NULL');
      const rows = (data.transactions ?? []).filter(
        (t) => t.cycleId === cycleId && !t.deletedAt,
      );
      const sum = (type: string) =>
        rows
          .filter((t) => t.type === type)
          .reduce((acc, t) => acc + Number(t.monto), 0)
          .toFixed(2);
      return [{ ingresos: sum('INGRESO'), egresos: sum('EGRESO') }];
    }
    if (sql.includes('FROM consumos_inventario')) {
      expect(sql).toContain('"cycleId" = $1');
      const costo = (data.consumos ?? [])
        .filter((c) => c.cycleId === cycleId)
        .reduce((acc, c) => acc + Number(c.costo), 0)
        .toFixed(2);
      return [{ costo }];
    }
    throw new Error(`Unexpected SQL: ${sql}`);
  });

  const service = new CyclesService(
    fakeDataSource(manager) as unknown as DataSource,
    audit as unknown as AuditLogService,
    repo as never,
  );
  return { service, manager, repo, audit };
}

describe('CyclesService — state transitions', () => {
  it('closes an ACTIVO cycle: CERRADO, harvest date set, audited', async () => {
    const cycle = cycleRow();
    const { service, repo, audit } = setup(cycle);

    const view = await service.close(actor(), cycle.id, { fechaCosecha: PAST });

    expect(view.status).toBe(CycleStatus.CERRADO);
    expect(view.fechaCosecha).toBe(PAST);
    expect(view.financialsPending).toBe(false);
    expect(repo.save).toHaveBeenCalledOnce();
    // The re-read that decides the transition holds a row lock.
    expect(repo.findOne).toHaveBeenCalledWith(
      expect.objectContaining({ lock: { mode: 'pessimistic_write' } }),
    );
    expect(audit.log).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'UPDATE',
        entityName: 'Cycle',
        previousValue: expect.objectContaining({ status: CycleStatus.ACTIVO }),
        newValue: expect.objectContaining({ status: CycleStatus.CERRADO }),
      }),
      expect.anything(),
    );
  });

  it('CERRADO is terminal: closing again is refused and nothing is written', async () => {
    const cycle = cycleRow({
      status: CycleStatus.CERRADO,
      fechaCosecha: PAST,
      totalIngresos: 100,
      totalEgresos: 50,
      utilidadNeta: 50,
      margen: 50,
    });
    const { service, repo, manager, audit } = setup(cycle);

    await expect(
      service.close(actor(), cycle.id, { fechaCosecha: PAST }),
    ).rejects.toBeInstanceOf(ConflictException);

    expect(repo.save).not.toHaveBeenCalled();
    expect(manager.query).not.toHaveBeenCalled();
    expect(audit.log).not.toHaveBeenCalled();
    expect(cycle.totalIngresos).toBe(100);
  });

  it('a CERRADO cycle accepts no further writes (transactions, consumption, losses)', async () => {
    const cycle = cycleRow({ status: CycleStatus.CERRADO });
    const { service, manager } = setup(cycle);

    await expect(
      service.lockActiveForWrite(manager as never, COMPANY_A, cycle.id),
    ).rejects.toThrow(/ya está cerrado/);
  });

  it('an ACTIVO cycle is handed to writers under a shared row lock', async () => {
    const cycle = cycleRow();
    const { service, manager, repo } = setup(cycle);
    const { qb } = queryBuilderMock(() => cycle);
    repo.createQueryBuilder.mockReturnValueOnce(qb);

    await expect(
      service.lockActiveForWrite(manager as never, COMPANY_A, cycle.id),
    ).resolves.toBe(cycle);
    expect(qb.setLock).toHaveBeenCalledWith('pessimistic_read', undefined, [
      'c',
    ]);
  });

  it('another company cannot close the cycle (404, nothing written)', async () => {
    const cycle = cycleRow();
    const { service, repo } = setup(cycle);

    await expect(
      service.close(actor({ companyId: COMPANY_B }), cycle.id, {}),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(repo.save).not.toHaveBeenCalled();
  });
});

describe('CyclesService — closing snapshot', () => {
  const CYCLE = 'cycle-1';

  it('totalEgresos = direct cycle egresos + FIFO consumption cost, never raw purchases', async () => {
    const cycle = cycleRow();
    const { service, audit } = setup(cycle, {
      transactions: [
        {
          cycleId: CYCLE,
          type: 'INGRESO',
          monto: '10000000.00',
          note: 'venta',
        },
        {
          cycleId: CYCLE,
          type: 'EGRESO',
          monto: '2000000.00',
          note: 'alevinos',
        },
        {
          cycleId: CYCLE,
          type: 'EGRESO',
          monto: '1000000.00',
          note: 'mano de obra',
        },
        // Insumo purchases carry no cycle (DB CHECK): they must not count.
        {
          cycleId: null,
          type: 'EGRESO',
          monto: '5000000.00',
          note: 'compra alimento',
        },
        // Another pond's expense and a soft-deleted one don't count either.
        {
          cycleId: 'cycle-2',
          type: 'EGRESO',
          monto: '700000.00',
          note: 'otro ciclo',
        },
        {
          cycleId: CYCLE,
          type: 'EGRESO',
          monto: '999999.00',
          deletedAt: new Date(),
          note: 'eliminada',
        },
      ],
      consumos: [
        // 20 kg @ 60.000 + 5 kg @ 50.000, as costed by FIFO.
        { cycleId: CYCLE, costo: '1450000.00' },
        { cycleId: 'cycle-2', costo: '300000.00' },
      ],
    });

    const view = await service.close(actor(), CYCLE, { fechaCosecha: PAST });

    expect(view.totalIngresos).toBe(10_000_000);
    // 2.000.000 + 1.000.000 + 1.450.000 — the 5.000.000 purchase is excluded.
    expect(view.totalEgresos).toBe(4_450_000);
    expect(view.utilidadNeta).toBe(5_550_000);
    expect(view.margen).toBe(55.5);

    const entry = audit.log.mock.calls[0][0] as {
      newValue: Record<string, string>;
    };
    expect(entry.newValue.egresosDirectos).toBe('3000000.00');
    expect(entry.newValue.costoConsumoInsumos).toBe('1450000.00');
  });

  it('a cycle with only consumption has egresos = consumption cost and null margin', async () => {
    const cycle = cycleRow();
    const { service } = setup(cycle, {
      consumos: [{ cycleId: CYCLE, costo: '240000.00' }],
    });

    const view = await service.close(actor(), CYCLE, { fechaCosecha: PAST });

    expect(view.totalIngresos).toBe(0);
    expect(view.totalEgresos).toBe(240_000);
    expect(view.utilidadNeta).toBe(-240_000);
    // A margin over zero income is undefined, not 0 or -Infinity.
    expect(view.margen).toBeNull();
  });

  it('sums exactly, without floating-point drift', async () => {
    const cycle = cycleRow();
    const { service } = setup(cycle, {
      transactions: [
        { cycleId: CYCLE, type: 'INGRESO', monto: '0.30', note: '' },
        { cycleId: CYCLE, type: 'EGRESO', monto: '0.10', note: '' },
      ],
      consumos: [{ cycleId: CYCLE, costo: '0.20' }],
    });

    const view = await service.close(actor(), CYCLE, { fechaCosecha: PAST });

    expect(view.totalEgresos).toBe(0.3);
    expect(view.utilidadNeta).toBe(0);
    expect(view.margen).toBe(0);
  });
});
