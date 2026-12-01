import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource } from 'typeorm';
import type { ActiveMembership } from '../../common/auth/auth.types.js';
import {
  fromScaled,
  MONEY_SCALE,
  QTY_SCALE,
  ratio,
  rescale,
  toScaled,
} from '../../common/utils/decimal.js';
import {
  Membership,
  MembershipRole,
} from '../memberships/entities/membership.entity.js';
import { CATEGORY_LABEL } from '../transactions/category-rules.js';
import { TransactionCategory } from '../transactions/entities/transaction.entity.js';
import { DashboardQuery } from './dto/dashboard.dto.js';

/** Pseudo-category for the FIFO cost of insumos consumed by the cycles. */
export const CONSUMO_INSUMOS = 'CONSUMO_INSUMOS';

export interface DashboardKpis {
  ingresos: number;
  /** Direct cycle egresos + FIFO consumption cost. */
  egresos: number;
  egresosDirectos: number;
  costoConsumoInsumos: number;
  utilidadNeta: number;
  /** % of ingresos; null when there are no ingresos. */
  margen: number | null;
  /** Kilos sold in VENTA_PESCADO billed per kg. */
  kgVendidos: number;
  /** egresos / kgVendidos; null when nothing was sold by the kilo. */
  costoPorKg: number | null;
  pecesVendidos: number;
}

export interface MonthPoint {
  mes: string; // 'YYYY-MM'
  ingresos: number;
  egresos: number;
  utilidad: number;
  ingresosAcumulados: number;
  egresosAcumulados: number;
  utilidadAcumulada: number;
}

export interface CycleCost {
  cycleId: string;
  name: string;
  farmName: string;
  status: 'ACTIVO' | 'CERRADO';
  ingresos: number;
  egresos: number;
  utilidad: number;
  margen: number | null;
}

export interface DashboardResult {
  alcance: {
    tipo: 'CICLO' | 'ACTIVOS' | 'TODOS';
    ciclos: number;
    from: string | null;
    to: string | null;
  };
  kpis: DashboardKpis;
  porMes: MonthPoint[];
  egresosPorCategoria: {
    categoria: string;
    label: string;
    monto: number;
    porcentaje: number;
  }[];
  porCiclo: CycleCost[];
}

interface ScopeCycle {
  id: string;
  name: string;
  status: 'ACTIVO' | 'CERRADO';
  farmName: string;
}

const money = (v: string | null) => toScaled(v ?? '0', MONEY_SCALE);
const out = (v: bigint) => Number(fromScaled(v, MONEY_SCALE));
const margin = (utilidad: bigint, ingresos: bigint) =>
  ingresos === 0n
    ? null
    : Number(fromScaled(ratio(utilidad * 100n, ingresos, 4), 4));

/** Every 'YYYY-MM' from first to last, inclusive (continuous chart axis). */
function monthRange(first: string, last: string): string[] {
  const months: string[] = [];
  let [y, m] = first.split('-').map(Number);
  const [ly, lm] = last.split('-').map(Number);
  while (y < ly || (y === ly && m <= lm)) {
    months.push(`${y}-${String(m).padStart(2, '0')}`);
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
  }
  return months;
}

/**
 * KPIs and chart series (HU-24/25). Same basis as the cycle-closing snapshot
 * so the dashboard and a closed cycle never disagree:
 * - ingresos = INGRESO transactions of the cycles in scope
 * - egresos  = EGRESO transactions of those cycles + FIFO cost of the
 *   insumos they consumed. Insumo PURCHASES are company stock, not a cycle
 *   cost, so they never count here (only their consumption does).
 * Exact decimal arithmetic throughout.
 */
@Injectable()
export class DashboardService {
  constructor(private readonly dataSource: DataSource) {}

  /** HU-08: admins always; operators only with puedeVerDashboard. */
  async assertAccess(membership: ActiveMembership): Promise<void> {
    if (membership.role === MembershipRole.ADMIN) return;
    const row = await this.dataSource
      .getRepository(Membership)
      .findOneBy({ id: membership.membershipId });
    if (!row?.puedeVerDashboard) {
      throw new ForbiddenException(
        'No tienes acceso al dashboard. Pídeselo a un administrador.',
      );
    }
  }

  async compute(
    companyId: string,
    query: DashboardQuery,
  ): Promise<DashboardResult> {
    if (query.from && query.to && query.from > query.to) {
      throw new BadRequestException('La fecha inicial es posterior a la final');
    }
    const cycles = await this.scopeCycles(companyId, query);
    const tipo = query.cycleId ? 'CICLO' : (query.scope ?? 'ACTIVOS');
    const ids = cycles.map((c) => c.id);

    const dateFilter = (column: string, params: unknown[]) => {
      const parts: string[] = [];
      if (query.from) {
        params.push(query.from);
        parts.push(`${column} >= $${params.length}`);
      }
      if (query.to) {
        params.push(query.to);
        parts.push(`${column} <= $${params.length}`);
      }
      return parts.length ? ` AND ${parts.join(' AND ')}` : '';
    };

    let txRows: {
      cycleId: string;
      type: 'INGRESO' | 'EGRESO';
      categoria: TransactionCategory;
      mes: string;
      total: string;
      kg: string | null;
      peces: string | null;
    }[] = [];
    let consumoRows: { cycleId: string; mes: string; total: string }[] = [];

    if (ids.length) {
      const txParams: unknown[] = [ids];
      txRows = await this.dataSource.query(
        `SELECT "cycleId", type, categoria,
                to_char(date_trunc('month', fecha), 'YYYY-MM') AS mes,
                SUM(monto)::text AS total,
                SUM(cantidad) FILTER (WHERE categoria = 'VENTA_PESCADO' AND unidad = 'kg')::text AS kg,
                SUM("cantidadPeces") FILTER (WHERE categoria = 'VENTA_PESCADO')::text AS peces
           FROM transactions
          WHERE "cycleId" = ANY($1::uuid[]) AND "deletedAt" IS NULL${dateFilter('fecha', txParams)}
          GROUP BY "cycleId", type, categoria, mes`,
        txParams,
      );
      const cParams: unknown[] = [ids];
      consumoRows = await this.dataSource.query(
        `SELECT "cycleId", to_char(date_trunc('month', fecha), 'YYYY-MM') AS mes,
                SUM("costoCalculado")::text AS total
           FROM consumos_inventario
          WHERE "cycleId" = ANY($1::uuid[])${dateFilter('fecha', cParams)}
          GROUP BY "cycleId", mes`,
        cParams,
      );
    }

    // --- aggregate --------------------------------------------------------
    let ingresos = 0n;
    let egresosDirectos = 0n;
    let consumo = 0n;
    let kg = 0n;
    let peces = 0n;
    const byMonth = new Map<string, { ingresos: bigint; egresos: bigint }>();
    const byCategory = new Map<string, bigint>();
    const byCycle = new Map<string, { ingresos: bigint; egresos: bigint }>(
      ids.map((id) => [id, { ingresos: 0n, egresos: 0n }]),
    );
    const month = (mes: string) => {
      const entry = byMonth.get(mes) ?? { ingresos: 0n, egresos: 0n };
      byMonth.set(mes, entry);
      return entry;
    };

    for (const row of txRows) {
      const amount = money(row.total);
      const cycle = byCycle.get(row.cycleId)!;
      if (row.type === 'INGRESO') {
        ingresos += amount;
        month(row.mes).ingresos += amount;
        cycle.ingresos += amount;
      } else {
        egresosDirectos += amount;
        month(row.mes).egresos += amount;
        cycle.egresos += amount;
        byCategory.set(
          row.categoria,
          (byCategory.get(row.categoria) ?? 0n) + amount,
        );
      }
      if (row.kg) kg += toScaled(row.kg, QTY_SCALE);
      if (row.peces) peces += BigInt(row.peces);
    }
    for (const row of consumoRows) {
      const amount = money(row.total);
      consumo += amount;
      month(row.mes).egresos += amount;
      byCycle.get(row.cycleId)!.egresos += amount;
      byCategory.set(
        CONSUMO_INSUMOS,
        (byCategory.get(CONSUMO_INSUMOS) ?? 0n) + amount,
      );
    }

    const egresos = egresosDirectos + consumo;
    const utilidad = ingresos - egresos;
    // egresos (scale 2) / kg (scale 3) → money per kg (scale 2)
    const costoPorKg =
      kg === 0n
        ? null
        : out(ratio(rescale(egresos, MONEY_SCALE, QTY_SCALE), kg, MONEY_SCALE));

    // --- series -------------------------------------------------------------
    const months = [...byMonth.keys()].sort();
    const porMes: MonthPoint[] = [];
    if (months.length) {
      let accI = 0n;
      let accE = 0n;
      for (const mes of monthRange(months[0], months[months.length - 1])) {
        const m = byMonth.get(mes) ?? { ingresos: 0n, egresos: 0n };
        accI += m.ingresos;
        accE += m.egresos;
        porMes.push({
          mes,
          ingresos: out(m.ingresos),
          egresos: out(m.egresos),
          utilidad: out(m.ingresos - m.egresos),
          ingresosAcumulados: out(accI),
          egresosAcumulados: out(accE),
          utilidadAcumulada: out(accI - accE),
        });
      }
    }

    const egresosPorCategoria = [...byCategory.entries()]
      .sort((a, b) => (b[1] > a[1] ? 1 : b[1] < a[1] ? -1 : 0))
      .map(([categoria, amount]) => ({
        categoria,
        label:
          categoria === CONSUMO_INSUMOS
            ? 'Consumo de insumos (FIFO)'
            : CATEGORY_LABEL[categoria as TransactionCategory],
        monto: out(amount),
        porcentaje:
          egresos === 0n
            ? 0
            : Number(fromScaled(ratio(amount * 100n, egresos, 2), 2)),
      }));

    const porCiclo: CycleCost[] = cycles.map((c) => {
      const t = byCycle.get(c.id)!;
      return {
        cycleId: c.id,
        name: c.name,
        farmName: c.farmName,
        status: c.status,
        ingresos: out(t.ingresos),
        egresos: out(t.egresos),
        utilidad: out(t.ingresos - t.egresos),
        margen: margin(t.ingresos - t.egresos, t.ingresos),
      };
    });

    return {
      alcance: {
        tipo,
        ciclos: cycles.length,
        from: query.from ?? null,
        to: query.to ?? null,
      },
      kpis: {
        ingresos: out(ingresos),
        egresos: out(egresos),
        egresosDirectos: out(egresosDirectos),
        costoConsumoInsumos: out(consumo),
        utilidadNeta: out(utilidad),
        margen: margin(utilidad, ingresos),
        kgVendidos: Number(fromScaled(kg, QTY_SCALE)),
        costoPorKg,
        pecesVendidos: Number(peces),
      },
      porMes,
      egresosPorCategoria,
      porCiclo,
    };
  }

  private async scopeCycles(
    companyId: string,
    query: DashboardQuery,
  ): Promise<ScopeCycle[]> {
    const params: unknown[] = [companyId];
    let where = `f."companyId" = $1`;
    if (query.cycleId) {
      params.push(query.cycleId);
      where += ` AND c.id = $2`;
    } else if ((query.scope ?? 'ACTIVOS') === 'ACTIVOS') {
      where += ` AND c.status = 'ACTIVO'`;
    }
    const rows: ScopeCycle[] = await this.dataSource.query(
      `SELECT c.id, c.name, c.status, f.name AS "farmName"
         FROM cycles c JOIN farms f ON f.id = c."farmId"
        WHERE ${where} AND c."deletedAt" IS NULL
        ORDER BY c."fechaSiembra" DESC, c.name`,
      params,
    );
    if (query.cycleId && rows.length === 0) {
      throw new NotFoundException('Ciclo no encontrado');
    }
    return rows;
  }
}
