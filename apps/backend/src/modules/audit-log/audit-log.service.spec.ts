import { vi } from 'vitest';
import { EntityManager, Repository } from 'typeorm';
import { AuditLogService } from './audit-log.service.js';
import { AuditAction, AuditLog } from './entities/audit-log.entity.js';

function fakeRepository() {
  return {
    create: vi.fn((v: Partial<AuditLog>) => v),
    save: vi.fn(async (v: Partial<AuditLog>) => ({ id: 'log-1', ...v })),
  };
}

describe('AuditLogService', () => {
  it('snapshots previous/new values as plain JSON', async () => {
    const repo = fakeRepository();
    const service = new AuditLogService(
      repo as unknown as Repository<AuditLog>,
    );
    const entity = { monto: 100, fecha: new Date('2026-11-30T00:00:00Z') };

    await service.log({
      userId: 'u1',
      companyId: 'c1',
      action: AuditAction.UPDATE,
      entityName: 'Transaction',
      entityId: 't1',
      previousValue: entity,
      newValue: { ...entity, monto: 150 },
    });
    entity.monto = 999; // later mutation must not leak into the log

    const saved = repo.save.mock.calls[0][0];
    expect(saved.previousValue).toEqual({
      monto: 100,
      fecha: '2026-11-30T00:00:00.000Z',
    });
    expect(saved.newValue).toMatchObject({ monto: 150 });
  });

  it('stores null when a side of the change is absent (CREATE)', async () => {
    const repo = fakeRepository();
    const service = new AuditLogService(
      repo as unknown as Repository<AuditLog>,
    );

    await service.log({
      userId: 'u1',
      companyId: 'c1',
      action: AuditAction.CREATE,
      entityName: 'Farm',
      entityId: 'f1',
      newValue: { name: 'Estanque 1' },
    });

    expect(repo.save.mock.calls[0][0].previousValue).toBeNull();
  });

  it("writes through the caller's transaction manager when given", async () => {
    const defaultRepo = fakeRepository();
    const txRepo = fakeRepository();
    const manager = {
      getRepository: vi.fn(() => txRepo),
    } as unknown as EntityManager;
    const service = new AuditLogService(
      defaultRepo as unknown as Repository<AuditLog>,
    );

    await service.log(
      {
        userId: 'u1',
        companyId: 'c1',
        action: AuditAction.DELETE,
        entityName: 'Transaction',
        entityId: 't1',
      },
      manager,
    );

    expect(txRepo.save).toHaveBeenCalledOnce();
    expect(defaultRepo.save).not.toHaveBeenCalled();
  });
});
