import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Company } from '../companies/entities/company.entity.js';
import { CyclesModule } from '../cycles/cycles.module.js';
import { ConsumoInventario } from '../inventory/entities/consumo-inventario.entity.js';
import { Membership } from '../memberships/entities/membership.entity.js';
import { Transaction } from '../transactions/entities/transaction.entity.js';
import { User } from '../users/entities/user.entity.js';
import { DashboardController } from './dashboard.controller.js';
import { DashboardService } from './dashboard.service.js';
import { ReportsService } from './reports.service.js';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Company,
      Membership,
      Transaction,
      ConsumoInventario,
      User,
    ]),
    CyclesModule,
  ],
  controllers: [DashboardController],
  providers: [DashboardService, ReportsService],
})
export class DashboardModule {}
