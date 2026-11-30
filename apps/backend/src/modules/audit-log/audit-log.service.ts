import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, Repository } from 'typeorm';
import { AuditAction, AuditLog } from './entities/audit-log.entity.js';

export interface AuditEntry {
  userId: string | null;
  action: AuditAction;
  entityName: string;
  entityId: string;
  previousValue?: object | null;
  newValue?: object | null;
}

@Injectable()
export class AuditLogService {
  constructor(
    @InjectRepository(AuditLog)
    private readonly repository: Repository<AuditLog>,
  ) {}

  /**
   * Records a change. Pass the caller's transactional `manager` so the audit
   * row commits or rolls back together with the change it describes.
   */
  async log(entry: AuditEntry, manager?: EntityManager): Promise<AuditLog> {
    const repository = manager
      ? manager.getRepository(AuditLog)
      : this.repository;

    return repository.save(
      repository.create({
        userId: entry.userId,
        action: entry.action,
        entityName: entry.entityName,
        entityId: entry.entityId,
        previousValue: toJson(entry.previousValue),
        newValue: toJson(entry.newValue),
      }),
    );
  }
}

// Snapshot via JSON so Dates serialize consistently and later mutations of the
// caller's entity object can't leak into the stored value.
function toJson(
  value: object | null | undefined,
): Record<string, unknown> | null {
  if (value === null || value === undefined) return null;
  return JSON.parse(JSON.stringify(value)) as Record<string, unknown>;
}
