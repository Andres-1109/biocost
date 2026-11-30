import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { CatalogsModule } from '../catalogs/catalogs.module.js';
import { CyclesModule } from '../cycles/cycles.module.js';
import { User } from '../users/entities/user.entity.js';
import { ExistenciaPez } from './entities/existencia-pez.entity.js';
import { PerdidaPez } from './entities/perdida-pez.entity.js';
import { FishStockController } from './fish-stock.controller.js';
import { FishStockService } from './fish-stock.service.js';

@Module({
  imports: [
    TypeOrmModule.forFeature([ExistenciaPez, PerdidaPez, User]),
    CatalogsModule,
    CyclesModule,
  ],
  controllers: [FishStockController],
  providers: [FishStockService],
  // Stage 7 calls increment (ALEVINOS) and decrement (VENTA_PESCADO).
  exports: [FishStockService],
})
export class FishStockModule {}
