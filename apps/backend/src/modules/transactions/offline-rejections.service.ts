import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import type { ActiveMembership } from '../../common/auth/auth.types.js';
import {
  fromScaled,
  MONEY_SCALE,
  toScaled,
} from '../../common/utils/decimal.js';
import { CATEGORY_LABEL } from './category-rules.js';
import { CreateTransactionDto } from './dto/transaction.dto.js';
import { OfflineRejection } from './entities/offline-rejection.entity.js';
import { TransactionCategory } from './entities/transaction.entity.js';

type Actor = ActiveMembership & { userId: string };

export interface OfflineRejectionView {
  id: string;
  offlineUuid: string;
  rejectedAt: Date;
  userId: string;
  registradoPor: string | null;
  cycleId: string | null;
  cycleName: string | null;
  categoria: TransactionCategory;
  categoriaLabel: string;
  monto: number;
  fecha: string;
  reason: string;
  statusCode: number;
  descripcion: string | null;
}

/**
 * Server-side trace of offline transactions the server refused at sync time
 * (HU-30, INSTRUCTIONS.md Section 6). Separate from `transactions` on
 * purpose: nothing here is ever summed into a financial figure.
 */
@Injectable()
export class OfflineRejectionsService {
  constructor(private readonly dataSource: DataSource) {}

  /**
   * Records the refusal once per offlineUuid (a queue retry of the same
   * item doesn't add rows). Never throws: failing to write the trace must
   * not hide the original rejection from the client.
   */
  async record(
    actor: Actor,
    dto: CreateTransactionDto,
    reason: string,
    statusCode: number,
  ): Promise<void> {
    if (!dto.offlineUuid) return;
    try {
      // Only keep a cycle reference that belongs to this company.
      const cycleId = dto.cycleId
        ? ((
            await this.dataSource.query(
              `SELECT c.id FROM cycles c JOIN farms f ON f.id = c."farmId"
                WHERE c.id = $1 AND f."companyId" = $2`,
              [dto.cycleId, actor.companyId],
            )
          )[0]?.id ?? null)
        : null;
      // offlineUuid and the core fields are columns; the rest stays as-is.
      const {
        offlineUuid,
        categoria,
        monto,
        fecha,
        cycleId: _attemptedCycle,
        ...rest
      } = dto;
      void _attemptedCycle;
      await this.dataSource
        .createQueryBuilder()
        .insert()
        .into(OfflineRejection)
        .values({
          companyId: actor.companyId,
          offlineUuid,
          userId: actor.userId,
          cycleId,
          categoria,
          monto: fromScaled(toScaled(monto, MONEY_SCALE), MONEY_SCALE),
          fecha,
          reason,
          statusCode,
          payload: rest as Record<string, string | number | null>,
        })
        .orIgnore()
        .execute();
    } catch {
      // Best effort: the client still gets (and keeps) the rejection.
    }
  }

  /** Admin view, newest first. */
  async list(companyId: string): Promise<OfflineRejectionView[]> {
    const rows = await this.dataSource
      .getRepository(OfflineRejection)
      .createQueryBuilder('r')
      .leftJoinAndSelect('r.user', 'user')
      .leftJoinAndSelect('r.cycle', 'cycle')
      .withDeleted()
      .where('r.companyId = :companyId', { companyId })
      .orderBy('r.rejectedAt', 'DESC')
      .take(200)
      .getMany();
    return rows.map((r) => ({
      id: r.id,
      offlineUuid: r.offlineUuid,
      rejectedAt: r.rejectedAt,
      userId: r.userId,
      registradoPor: r.user?.name ?? null,
      cycleId: r.cycleId,
      cycleName: r.cycle?.name ?? null,
      categoria: r.categoria,
      categoriaLabel: CATEGORY_LABEL[r.categoria],
      monto: Number(r.monto),
      fecha: r.fecha,
      reason: r.reason,
      statusCode: r.statusCode,
      descripcion: (r.payload.descripcion as string | null | undefined) ?? null,
    }));
  }
}
