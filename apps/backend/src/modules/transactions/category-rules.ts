import { CategoriaServicio } from '../catalogs/entities/tipo-servicio.entity.js';
import { CategoriaInsumo } from '../inventory/entities/insumo.entity.js';
import {
  TransactionCategory as C,
  TransactionType,
} from './entities/transaction.entity.js';

export type FieldRule = 'required' | 'optional' | 'forbidden';

export interface CategoryRule {
  type: TransactionType;
  /** ALIMENTO_CONCENTRADO / INSUMOS_QUIMICOS are the only cycle-less ones. */
  cycle: 'required' | 'forbidden';
  insumo: FieldRule;
  /** The insumo must be of this catalog category. */
  insumoCategoria?: CategoriaInsumo;
  proveedor: FieldRule;
  especie: FieldRule;
  tipoServicio: FieldRule;
  /** The tipo de servicio must be of this catalog category. */
  tipoServicioCategoria?: CategoriaServicio;
  cantidadPeces: FieldRule;
  cantidad: FieldRule;
  /** forbidden for purchases: the unit is always the insumo's. */
  unidad: FieldRule;
  /** Fish stock side effect: +1 adds cantidadPeces, -1 removes them. */
  fishStock?: 1 | -1;
  /** Opens a LoteInventario (purchase into company stock). */
  purchaseLot?: true;
}

const plain = (type: TransactionType): CategoryRule => ({
  type,
  cycle: 'required',
  insumo: 'forbidden',
  proveedor: 'forbidden',
  especie: 'forbidden',
  tipoServicio: 'forbidden',
  cantidadPeces: 'forbidden',
  cantidad: 'forbidden',
  unidad: 'forbidden',
});

const purchase = (categoria: CategoriaInsumo): CategoryRule => ({
  ...plain(TransactionType.EGRESO),
  cycle: 'forbidden',
  insumo: 'required',
  insumoCategoria: categoria,
  proveedor: 'required',
  cantidad: 'required',
  purchaseLot: true,
});

const service = (categoria: CategoriaServicio): CategoryRule => ({
  ...plain(TransactionType.EGRESO),
  tipoServicio: 'required',
  tipoServicioCategoria: categoria,
  proveedor: 'required',
  cantidad: 'required',
  unidad: 'optional',
});

/**
 * What each category requires, allows and does (INSTRUCTIONS.md 4.3–4.8).
 * The single source of truth for validation and side effects; fields a
 * category doesn't use are rejected instead of silently stored.
 */
export const CATEGORY_RULES: Record<C, CategoryRule> = {
  [C.ALIMENTO_CONCENTRADO]: purchase(CategoriaInsumo.ALIMENTO),
  [C.INSUMOS_QUIMICOS]: purchase(CategoriaInsumo.QUIMICO),
  [C.ALEVINOS]: {
    ...plain(TransactionType.EGRESO),
    especie: 'required',
    proveedor: 'required',
    cantidadPeces: 'required',
    fishStock: 1,
  },
  [C.MANO_DE_OBRA]: service(CategoriaServicio.MANO_DE_OBRA),
  [C.MANTENIMIENTO]: service(CategoriaServicio.MANTENIMIENTO),
  [C.SERVICIOS]: plain(TransactionType.EGRESO),
  [C.TRANSPORTE]: plain(TransactionType.EGRESO),
  [C.OTROS]: plain(TransactionType.EGRESO),
  [C.VENTA_PESCADO]: {
    ...plain(TransactionType.INGRESO),
    especie: 'required',
    // Fish count is always required, billed per kg or per fish (4.6).
    cantidadPeces: 'required',
    // Optional billed quantity and billing unit ('kg' | 'unidad').
    cantidad: 'optional',
    unidad: 'optional',
    fishStock: -1,
  },
  [C.VENTA_SUBPRODUCTOS]: plain(TransactionType.INGRESO),
  [C.OTROS_INGRESOS]: plain(TransactionType.INGRESO),
};

export const VENTA_UNIDADES = ['kg', 'unidad'] as const;

/** Spanish labels for error messages. */
export const CATEGORY_LABEL: Record<C, string> = {
  [C.ALEVINOS]: 'Alevinos',
  [C.ALIMENTO_CONCENTRADO]: 'Alimento concentrado',
  [C.INSUMOS_QUIMICOS]: 'Insumos químicos',
  [C.MANO_DE_OBRA]: 'Mano de obra',
  [C.MANTENIMIENTO]: 'Mantenimiento',
  [C.SERVICIOS]: 'Servicios',
  [C.TRANSPORTE]: 'Transporte',
  [C.OTROS]: 'Otros egresos',
  [C.VENTA_PESCADO]: 'Venta de pescado',
  [C.VENTA_SUBPRODUCTOS]: 'Venta de subproductos',
  [C.OTROS_INGRESOS]: 'Otros ingresos',
};
