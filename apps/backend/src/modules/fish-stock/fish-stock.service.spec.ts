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
import { Especie } from '../catalogs/entities/especie.entity.js';
import type { CyclesService } from '../cycles/cycles.service.js';
import { ExistenciaPez } from './entities/existencia-pez.entity.js';
import { PerdidaPez } from './entities/perdida-pez.entity.js';
import { FishStockService } from './fish-stock.service.js';

/**
 * Stage 11 — live fish stock integrity (INSTRUCTIONS.md 4.6): alevinos add,
 * sales and losses remove, and the count can never go negative (a hard
 * rejection, not a clamp). The SQL is emulated over an in-memory table so
 * the guard in the UPDATE's WHERE clause is exercised, not just mocked.
 */

const CYCLE = { id: 'cycle-1', name: 'Estanque 1', fechaSiembra: EARLIER };
const ESPECIE = {
  id: 'especie-1',
  nombre: 'Mojarra roja',
  companyId: COMPANY_A,
};

function setup(initial: number | null) {
  const manager = new FakeManager();
  const audit = auditMock();
  const table = new Map<string, number>();
  if (initial !== null) table.set(`${CYCLE.id}:${ESPECIE.id}`, initial);

  manager.query.mockImplementation(async (sql: string, params: unknown[]) => {
    const [cycleId, especieId, n] = params as [string, string, number];
    const key = `${cycleId}:${especieId}`;
    if (sql.startsWith('INSERT INTO existencias_peces')) {
      expect(sql).toContain('ON CONFLICT ("cycleId", "especieId")');
      table.set(key, (table.get(key) ?? 0) + n);
      return [{ cantidadActual: table.get(key) }];
    }
    if (sql.trimStart().startsWith('UPDATE existencias_peces')) {
      // The guard that keeps the count from going negative, atomically.
      expect(sql).toMatch(/WHERE .*"cantidadActual" >= \$3/s);
      const current = table.get(key);
      if (current === undefined || current < n) return [[], 0];
      table.set(key, current - n);
      // pg answers UPDATE … RETURNING as [rows, rowCount].
      return [[{ cantidadActual: current - n }], 1];
    }
    throw new Error(`Unexpected SQL: ${sql}`);
  });
  manager.repo(ExistenciaPez).findOneBy.mockImplementation(async () => {
    const value = table.get(`${CYCLE.id}:${ESPECIE.id}`);
    return value === undefined ? null : { cantidadActual: value };
  });
  manager
    .repo(Especie)
    .findOneBy.mockImplementation(
      async (w: { id: string; companyId: string }) =>
        w.id === ESPECIE.id && w.companyId === ESPECIE.companyId
          ? ESPECIE
          : null,
    );
  manager.repo(PerdidaPez).save.mockImplementation(async (v: object) => ({
    id: 'perdida-1',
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
  const service = new FishStockService(
    fakeDataSource(manager) as unknown as DataSource,
    cycles as unknown as CyclesService,
    audit as unknown as AuditLogService,
  );
  const count = () => table.get(`${CYCLE.id}:${ESPECIE.id}`);
  return { service, manager, audit, cycles, count };
}

describe('FishStockService — increments and decrements', () => {
  it('alevinos create the row, then add to it', async () => {
    const { service, manager, count } = setup(null);

    await expect(
      service.increment(manager as never, CYCLE.id, ESPECIE.id, 1000),
    ).resolves.toBe(1000);
    await expect(
      service.increment(manager as never, CYCLE.id, ESPECIE.id, 500),
    ).resolves.toBe(1500);
    expect(count()).toBe(1500);
  });

  it('a sale removes fish and returns what is left', async () => {
    const { service, manager, count } = setup(1000);

    await expect(
      service.decrement(manager as never, CYCLE.id, ESPECIE, 300),
    ).resolves.toBe(700);
    expect(count()).toBe(700);
  });

  it('allows reaching exactly zero', async () => {
    const { service, manager, count } = setup(250);
    await expect(
      service.decrement(manager as never, CYCLE.id, ESPECIE, 250),
    ).resolves.toBe(0);
    expect(count()).toBe(0);
  });

  it('REJECTS taking more than there is — never clamps, never goes negative', async () => {
    const { service, manager, count } = setup(100);

    const attempt = service.decrement(manager as never, CYCLE.id, ESPECIE, 101);
    await expect(attempt).rejects.toBeInstanceOf(ConflictException);
    await expect(attempt).rejects.toThrow(/solo tiene 100 peces/);
    expect(count()).toBe(100);
  });

  it('rejects removing fish from a cycle that never had that species', async () => {
    const { service, manager, count } = setup(null);
    await expect(
      service.decrement(manager as never, CYCLE.id, ESPECIE, 1),
    ).rejects.toThrow(/no tiene peces/);
    expect(count()).toBeUndefined();
  });

  it('only accepts positive whole fish counts', async () => {
    const { service, manager, count } = setup(100);
    for (const bad of [0, -5, 2.5, Number.NaN]) {
      await expect(
        service.increment(manager as never, CYCLE.id, ESPECIE.id, bad),
      ).rejects.toBeInstanceOf(BadRequestException);
      await expect(
        service.decrement(manager as never, CYCLE.id, ESPECIE, bad),
      ).rejects.toBeInstanceOf(BadRequestException);
    }
    // A negative decrement would otherwise be an increment in disguise.
    expect(count()).toBe(100);
    expect(manager.query).not.toHaveBeenCalled();
  });
});

describe('FishStockService — mortality / loss (HU-37)', () => {
  const loss = {
    especieId: ESPECIE.id,
    cantidad: 40,
    motivo: 'Bajo oxígeno',
    fecha: PAST,
  };

  it('records the loss, decrements the count and audits it', async () => {
    const { service, manager, audit, count } = setup(1000);

    const result = await service.recordLoss(actor(), CYCLE.id, loss);

    expect(result.cantidadResultante).toBe(960);
    expect(count()).toBe(960);
    expect(manager.repo(PerdidaPez).save).toHaveBeenCalledWith(
      expect.objectContaining({ cantidad: 40, motivo: 'Bajo oxígeno' }),
    );
    expect(audit.log).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'ADJUST',
        entityName: 'ExistenciaPez',
        previousValue: { cantidadActual: 1000 },
        newValue: expect.objectContaining({ cantidadActual: 960 }),
      }),
      expect.anything(),
    );
  });

  it('a loss larger than the stock is rejected and leaves no record', async () => {
    const { service, manager, audit, count } = setup(30);

    await expect(
      service.recordLoss(actor(), CYCLE.id, loss),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(count()).toBe(30);
    expect(manager.repo(PerdidaPez).save).not.toHaveBeenCalled();
    expect(audit.log).not.toHaveBeenCalled();
  });

  it('a closed cycle accepts no losses', async () => {
    const { service, cycles, count } = setup(1000);
    cycles.lockActiveForWrite.mockRejectedValueOnce(
      new ConflictException('El ciclo ya está cerrado'),
    );
    await expect(
      service.recordLoss(actor(), CYCLE.id, loss),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(count()).toBe(1000);
  });

  it("cannot record a loss against another company's cycle or species", async () => {
    const { service, cycles, count } = setup(1000);
    await expect(
      service.recordLoss(actor({ companyId: COMPANY_B }), CYCLE.id, loss),
    ).rejects.toBeInstanceOf(NotFoundException);

    // Even if the cycle resolved, the species lookup is company-scoped.
    cycles.lockActiveForWrite.mockResolvedValueOnce(CYCLE);
    await expect(
      service.recordLoss(actor({ companyId: COMPANY_B }), CYCLE.id, loss),
    ).rejects.toThrow(/especie/);
    expect(count()).toBe(1000);
  });
});
