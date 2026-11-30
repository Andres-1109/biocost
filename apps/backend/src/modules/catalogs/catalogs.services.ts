import { Injectable } from '@nestjs/common';
import { CatalogConfig, CatalogService } from './catalog.service.js';
import { Especie } from './entities/especie.entity.js';
import { Proveedor } from './entities/proveedor.entity.js';
import { TipoServicio } from './entities/tipo-servicio.entity.js';

/**
 * Price history for catalogs whose prices live on Transaction (Stage 7):
 * especies (ALEVINOS) and tipos de servicio (MANO_DE_OBRA/MANTENIMIENTO).
 * Until Transaction exists the endpoints answer with an explicit
 * "not available yet" instead of pretending the history is empty.
 */
export interface PendingPriceHistory {
  available: false;
  reason: string;
  entries: [];
}

export const PRICE_HISTORY_PENDING: PendingPriceHistory = {
  available: false,
  reason:
    'El historial de precios se construye a partir de las transacciones, que aún no están habilitadas.',
  entries: [],
};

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
