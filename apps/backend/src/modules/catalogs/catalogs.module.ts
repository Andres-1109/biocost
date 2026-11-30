import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import {
  EspeciesController,
  ProveedoresController,
  TiposServicioController,
} from './catalogs.controllers.js';
import {
  EspeciesService,
  ProveedoresService,
  TiposServicioService,
} from './catalogs.services.js';
import { Especie } from './entities/especie.entity.js';
import { Proveedor } from './entities/proveedor.entity.js';
import { TipoServicio } from './entities/tipo-servicio.entity.js';

@Module({
  imports: [TypeOrmModule.forFeature([Proveedor, Especie, TipoServicio])],
  controllers: [
    ProveedoresController,
    EspeciesController,
    TiposServicioController,
  ],
  providers: [ProveedoresService, EspeciesService, TiposServicioService],
  // Inventory, fish stock and (Stage 7) transactions validate references
  // against these catalogs.
  exports: [ProveedoresService, EspeciesService, TiposServicioService],
})
export class CatalogsModule {}
