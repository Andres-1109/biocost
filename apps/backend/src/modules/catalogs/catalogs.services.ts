import { Injectable } from '@nestjs/common';
import { CatalogConfig, CatalogService } from './catalog.service.js';
import { Especie } from './entities/especie.entity.js';
import { Proveedor } from './entities/proveedor.entity.js';
import { TipoServicio } from './entities/tipo-servicio.entity.js';

// Price history of especies and tipos de servicio is built from
// transactions: see PriceHistoryController in the transactions module.

@Injectable()
export class ProveedoresService extends CatalogService<Proveedor> {
  protected readonly config: CatalogConfig<Proveedor> = {
    entity: Proveedor,
    entityName: 'Proveedor',
    noun: 'proveedor',
  };

  protected snapshot(item: Proveedor) {
    return {
      ...super.snapshot(item),
      personaContacto: item.personaContacto,
      telefono: item.telefono,
      direccion: item.direccion,
    };
  }
}

@Injectable()
export class EspeciesService extends CatalogService<Especie> {
  protected readonly config: CatalogConfig<Especie> = {
    entity: Especie,
    entityName: 'Especie',
    noun: 'especie',
  };
}

@Injectable()
export class TiposServicioService extends CatalogService<TipoServicio> {
  protected readonly config: CatalogConfig<TipoServicio> = {
    entity: TipoServicio,
    entityName: 'TipoServicio',
    noun: 'tipo de servicio',
    scope: ['categoriaPadre'],
  };

  protected snapshot(item: TipoServicio) {
    return { ...super.snapshot(item), categoriaPadre: item.categoriaPadre };
  }
}
