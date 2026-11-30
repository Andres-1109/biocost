import { Injectable } from '@nestjs/common';
import { EntityManager } from 'typeorm';
import { fromScaled, QTY_SCALE, toScaled } from '../../common/utils/decimal.js';
import { CatalogConfig, CatalogService } from '../catalogs/catalog.service.js';
import { Insumo } from './entities/insumo.entity.js';
import { Inventario } from './entities/inventario.entity.js';

/** Converts the API's numeric threshold to the exact column string. */
export function thresholdToColumn(
  value: number | null | undefined,
): string | null | undefined {
  if (value === undefined || value === null) return value;
  return fromScaled(toScaled(value, QTY_SCALE), QTY_SCALE);
}

/** Insumo catalog (HU-19). Every insumo is born with an Inventario at 0. */
@Injectable()
export class InsumosService extends CatalogService<Insumo> {
  protected readonly config: CatalogConfig<Insumo> = {
    entity: Insumo,
    entityName: 'Insumo',
    noun: 'insumo',
  };

  protected async afterCreate(manager: EntityManager, item: Insumo) {
    await manager
      .getRepository(Inventario)
      .insert({ insumoId: item.id, stock: '0' });
  }

  protected snapshot(item: Insumo) {
    return {
      ...super.snapshot(item),
      categoriaPadre: item.categoriaPadre,
      unidadMedidaDefault: item.unidadMedidaDefault,
      umbralAlerta: item.umbralAlerta,
    };
  }
}
