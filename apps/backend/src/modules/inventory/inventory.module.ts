import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { CatalogsModule } from '../catalogs/catalogs.module.js';
import { CyclesModule } from '../cycles/cycles.module.js';
import { User } from '../users/entities/user.entity.js';
import { AjusteInventario } from './entities/ajuste-inventario.entity.js';
import { ConsumoInventario } from './entities/consumo-inventario.entity.js';
import { Insumo } from './entities/insumo.entity.js';
import { Inventario } from './entities/inventario.entity.js';
import { LoteInventario } from './entities/lote-inventario.entity.js';
import {
  InsumosController,
  InventoryController,
} from './inventory.controllers.js';
import { InsumosService } from './insumos.service.js';
import { InventoryService } from './inventory.service.js';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Insumo,
      Inventario,
      LoteInventario,
      ConsumoInventario,
      AjusteInventario,
      User,
    ]),
    CatalogsModule,
    CyclesModule,
  ],
  controllers: [InsumosController, InventoryController],
  providers: [InsumosService, InventoryService],
  // Stage 7's purchase flow calls InventoryService.addPurchaseLot.
  exports: [InsumosService, InventoryService],
})
export class InventoryModule {}
