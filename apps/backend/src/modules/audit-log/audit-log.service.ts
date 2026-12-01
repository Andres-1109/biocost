import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, Repository } from 'typeorm';
import { AuditLogQuery } from './dto/audit-log-query.dto.js';
import { AuditAction, AuditLog } from './entities/audit-log.entity.js';

export interface AuditEntry {
  userId: string | null;
  /** Company the change belongs to; null only for system-wide changes. */
  companyId: string | null;
  action: AuditAction;
  entityName: string;
  entityId: string;
  previousValue?: object | null;
  newValue?: object | null;
}

export interface AuditLogView {
  id: string;
  timestamp: Date;
  userId: string | null;
  userName: string | null;
  userEmail: string | null;
  action: AuditAction;
  entityName: string;
  entityId: string;
  previousValue: Record<string, unknown> | null;
  newValue: Record<string, unknown> | null;
}

export interface AuditLogPage {
  items: AuditLogView[];
  total: number;
  limit: number;
  offset: number;
  /** Entity names present in this company's trail, for the filter. */
  entityNames: string[];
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
        companyId: entry.companyId,
        action: entry.action,
        entityName: entry.entityName,
        entityId: entry.entityId,
        previousValue: toJson(entry.previousValue),
        newValue: toJson(entry.newValue),
      }),
    );
  }

  /** HU-32: the company's trail, newest first, filterable. */
  async query(companyId: string, q: AuditLogQuery): Promise<AuditLogPage> {
    const limit = q.limit ?? 50;
    const offset = q.offset ?? 0;
    const params: unknown[] = [companyId];
    const where: string[] = [`a."companyId" = $1`];
    const add = (sql: string, value: unknown) => {
      params.push(value);
      where.push(sql.replace('?', `$${params.length}`));
    };
    if (q.userId) add(`a."userId" = ?`, q.userId);
    if (q.action) add(`a.action = ?`, q.action);
    if (q.entityName) add(`a."entityName" = ?`, q.entityName);
    if (q.entityId) add(`a."entityId" = ?`, q.entityId);
    // Calendar days in the business time zone, inclusive.
    if (q.from)
      // timestamp (no zone) AT TIME ZONE → that local midnight as timestamptz.
      add(
        `a.timestamp >= (?::date::timestamp AT TIME ZONE 'America/Bogota')`,
        q.from,
      );
    if (q.to) {
      add(
        `a.timestamp < ((?::date + 1)::timestamp AT TIME ZONE 'America/Bogota')`,
        q.to,
      );
    }
    const filter = where.join(' AND ');

    const [rows, [{ total }], names] = await Promise.all([
      this.repository.query(
        `SELECT a.id, a.timestamp, a."userId", u.name AS "userName",
                u.email AS "userEmail", a.action, a."entityName", a."entityId",
                a."previousValue", a."newValue"
           FROM audit_logs a LEFT JOIN users u ON u.id = a."userId"
          WHERE ${filter}
          ORDER BY a.timestamp DESC, a.id DESC
          LIMIT ${limit} OFFSET ${offset}`,
        params,
      ) as Promise<AuditLogView[]>,
      this.repository.query(
        `SELECT COUNT(*)::int AS total FROM audit_logs a WHERE ${filter}`,
        params,
      ) as Promise<{ total: number }[]>,
      this.repository.query(
        `SELECT DISTINCT "entityName" FROM audit_logs
          WHERE "companyId" = $1 ORDER BY 1`,
        [companyId],
      ) as Promise<{ entityName: string }[]>,
    ]);
    return {
      items: rows,
      total,
      limit,
      offset,
      entityNames: names.map((n) => n.entityName),
    };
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
