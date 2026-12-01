import {
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Query,
  StreamableFile,
} from '@nestjs/common';
import type { ActiveMembership } from '../../common/auth/auth.types.js';
import { CurrentMembership } from '../../common/decorators/auth.decorators.js';
import { DashboardService } from './dashboard.service.js';
import { DashboardQuery } from './dto/dashboard.dto.js';
import { buildCycleExcel } from './exports/cycle-excel.js';
import { buildCyclePdf } from './exports/cycle-pdf.js';
import { ReportsService } from './reports.service.js';

/** File name safe for Content-Disposition: ASCII, no separators. */
function fileName(cycleName: string, ext: string): string {
  const base = cycleName
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .replace(/[^A-Za-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .toLowerCase();
  return `biocost-${base || 'ciclo'}.${ext}`;
}

/**
 * Financial views (HU-24/25/26): admins, and operators an admin granted
 * dashboard access (HU-08).
 */
@Controller()
export class DashboardController {
  constructor(
    private readonly dashboard: DashboardService,
    private readonly reports: ReportsService,
  ) {}

  @Get('dashboard/kpis')
  async kpis(
    @CurrentMembership() m: ActiveMembership,
    @Query() query: DashboardQuery,
  ) {
    await this.dashboard.assertAccess(m);
    return this.dashboard.compute(m.companyId, query);
  }

  /** Streamed directly; nothing is persisted to storage. */
  @Get('cycles/:id/export/pdf')
  async pdf(
    @CurrentMembership() m: ActiveMembership,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<StreamableFile> {
    await this.dashboard.assertAccess(m);
    const report = await this.reports.cycleReport(m.companyId, id);
    return new StreamableFile(await buildCyclePdf(report), {
      type: 'application/pdf',
      disposition: `attachment; filename="${fileName(report.cycle.name, 'pdf')}"`,
    });
  }

  @Get('cycles/:id/export/excel')
  async excel(
    @CurrentMembership() m: ActiveMembership,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<StreamableFile> {
    await this.dashboard.assertAccess(m);
    const report = await this.reports.cycleReport(m.companyId, id);
    return new StreamableFile(await buildCycleExcel(report), {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      disposition: `attachment; filename="${fileName(report.cycle.name, 'xlsx')}"`,
    });
  }
}
