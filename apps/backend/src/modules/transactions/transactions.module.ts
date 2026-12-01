import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { CatalogsModule } from '../catalogs/catalogs.module.js';
import { CyclesModule } from '../cycles/cycles.module.js';
import { FishStockModule } from '../fish-stock/fish-stock.module.js';
import { InventoryModule } from '../inventory/inventory.module.js';
import { Membership } from '../memberships/entities/membership.entity.js';
import { User } from '../users/entities/user.entity.js';
import { OfflineRejection } from './entities/offline-rejection.entity.js';
import { Transaction } from './entities/transaction.entity.js';
import { OfflineRejectionsService } from './offline-rejections.service.js';
import {
  OfflineRejectionsController,
  PriceHistoryController,
  TransactionsController,
} from './transactions.controller.js';
import { TransactionsService } from './transactions.service.js';

@Module({
  imports: [
    TypeOrmModule.forFeature([Transaction, OfflineRejection, Membership, User]),
    CatalogsModule,
    CyclesModule,
    InventoryModule,
    FishStockModule,
  ],
  controllers: [
    TransactionsController,
    PriceHistoryController,
    OfflineRejectionsController,
  ],
  providers: [TransactionsService, OfflineRejectionsService],
  exports: [TransactionsService],
})
export class TransactionsModule {}
