import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { DataSource, In } from 'typeorm';
import { todayInAppTimeZone } from '../../common/utils/dates.js';
import { Company } from '../companies/entities/company.entity.js';
import { CyclesService, CycleView } from '../cycles/cycles.service.js';
import { FileStorageService } from '../file-storage/file-storage.service.js';
import { ConsumoInventario } from '../inventory/entities/consumo-inventario.entity.js';
import { CATEGORY_LABEL } from '../transactions/category-rules.js';
import { Transaction } from '../transactions/entities/transaction.entity.js';
import { User } from '../users/entities/user.entity.js';
import { DashboardResult, DashboardService } from './dashboard.service.js';

export interface ReportTransaction {
  fecha: string;
  type: 'INGRESO' | 'EGRESO';
  categoria: string;
  detalle: string;
  proveedor: string | null;
  cantidad: number | null;
  unidad: string | null;
  cantidadPeces: number | null;
  monto: number;
  descripcion: string | null;
  registradoPor: string | null;
  tieneFactura: boolean;
}

export interface ReportConsumo {
  fecha: string;
  insumo: string;
  unidad: string;
  cantidad: number;
  costo: number;
  lotes: string;
}

export interface CycleReport {
  company: {
    name: string;
    nit: string | null;
    address: string | null;
    phone: string | null;
    /** PNG/JPEG bytes of the logo, when it can be embedded. */
    logo: { data: Buffer; format: 'png' | 'jpg' } | null;
  };
  cycle: CycleView;
  dashboard: DashboardResult;
  transactions: ReportTransaction[];
  consumos: ReportConsumo[];
  generatedOn: string;
}

/**
 * Collects everything a cycle export shows (HU-26), once, so the PDF and the
 * Excel file present the same numbers as the dashboard.
 */
@Injectable()
export class ReportsService {
  private readonly logger = new Logger(ReportsService.name);

  constructor(
    private readonly dataSource: DataSource,
    private readonly cycles: CyclesService,
    private readonly dashboard: DashboardService,
    private readonly fileStorage: FileStorageService,
  ) {}

  async cycleReport(companyId: string, cycleId: string): Promise<CycleReport> {
    const cycle = await this.cycles.get(companyId, cycleId);
    const company = await this.dataSource
      .getRepository(Company)
      .findOneBy({ id: companyId });
    if (!company) throw new NotFoundException('Empresa no encontrada');

    const [dashboard, txRows, consumoRows, logo] = await Promise.all([
      this.dashboard.compute(companyId, { cycleId }),
      this.dataSource.getRepository(Transaction).find({
        where: { cycleId, companyId },
        relations: {
          insumo: true,
          proveedor: true,
          especie: true,
          tipoServicio: true,
        },
        order: { fecha: 'ASC', createdAt: 'ASC' },
      }),
      this.dataSource.getRepository(ConsumoInventario).find({
        where: { cycleId },
        relations: { insumo: true },
        order: { fecha: 'ASC', createdAt: 'ASC' },
      }),
      this.loadLogo(company.logoUrl),
    ]);

    const userIds = [...new Set(txRows.map((t) => t.registradoPorUserId))];
    const users = userIds.length
      ? await this.dataSource
          .getRepository(User)
          .find({ where: { id: In(userIds) }, withDeleted: true })
      : [];
    const names = new Map(users.map((u) => [u.id, u.name]));

    return {
      company: {
        name: company.name,
        nit: company.nit,
        address: company.address,
        phone: company.phone,
        logo,
      },
      cycle,
      dashboard,
      transactions: txRows.map((t) => ({
        fecha: t.fecha,
        type: t.type,
        categoria: CATEGORY_LABEL[t.categoria],
        detalle:
          t.tipoServicio?.nombre ??
          t.especie?.nombre ??
          t.insumo?.nombre ??
          t.descripcion ??
          '',
        proveedor: t.proveedor?.nombre ?? null,
        cantidad: t.cantidad === null ? null : Number(t.cantidad),
        unidad: t.unidad,
        cantidadPeces: t.cantidadPeces,
        monto: Number(t.monto),
        descripcion: t.descripcion,
        registradoPor: names.get(t.registradoPorUserId) ?? null,
        tieneFactura: t.facturaUrl !== null,
      })),
      consumos: consumoRows.map((c) => ({
        fecha: c.fecha,
        insumo: c.insumo.nombre,
        unidad: c.insumo.unidadMedidaDefault,
        cantidad: Number(c.cantidad),
        costo: Number(c.costoCalculado),
        lotes: c.loteBreakdown
          .map(
            (d) =>
              `${Number(d.cantidad)} x $${Number(d.precioUnitario).toLocaleString('es-CO')}${d.faltante ? ' (sin lote)' : ''}`,
          )
          .join(' + '),
      })),
      generatedOn: todayInAppTimeZone(),
    };
  }

  /**
   * Fetches the company logo from the private bucket through a signed URL.
   * Only PNG/JPEG can be embedded in the PDF; anything else (or a storage
   * failure) just yields a text-only letterhead.
   */
  private async loadLogo(
    key: string | null,
  ): Promise<CycleReport['company']['logo']> {
    if (!key) return null;
    const format = /\.png$/i.test(key)
      ? 'png'
      : /\.jpe?g$/i.test(key)
        ? 'jpg'
        : null;
    if (!format) return null;
    try {
      const url = await this.fileStorage.getDownloadUrl(key);
      const res = await fetch(url, { signal: AbortSignal.timeout(10_000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return { data: Buffer.from(await res.arrayBuffer()), format };
    } catch (error) {
      this.logger.warn(`Logo not embedded in report: ${String(error)}`);
      return null;
    }
  }
}
