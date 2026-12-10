import type { CategoriaInsumo } from "@/lib/catalogs/types";

export interface InventoryLevel {
  insumoId: string;
  nombre: string;
  categoriaPadre: CategoriaInsumo;
  unidadMedidaDefault: string;
  isActive: boolean;
  stock: number;
  umbralAlerta: number | null;
  bajoStock: boolean;
  lastUpdated: string;
}

export type MovementType = "COMPRA" | "CONSUMO" | "AJUSTE";

export interface InventoryMovement {
  tipo: MovementType;
  id: string;
  fecha: string;
  /** Signed: + enters stock, − leaves it. */
  cantidad: number;
  detalle: string;
  precioUnitario: number | null;
  costo: number | null;
  registradoPor: string | null;
  createdAt: string;
}

export interface FishStockLine {
  especieId: string;
  especieNombre: string;
  cantidadActual: number;
  perdidasTotales: number;
}

export interface FishStock {
  cycleId: string;
  cycleName: string;
  status: "ACTIVO" | "CERRADO";
  existencias: FishStockLine[];
  total: number;
}

export interface Perdida {
  id: string;
  especieId: string;
  especieNombre: string;
  cantidad: number;
  motivo: string;
  fecha: string;
  registradoPor: string | null;
  createdAt: string;
}

export interface Consumo {
  id: string;
  insumoNombre: string;
  unidad: string;
  cantidad: number;
  costoCalculado: number;
  loteBreakdown: {
    loteId: string | null;
    cantidad: number;
    precioUnitario: number;
    costo: number;
    faltante: boolean;
  }[];
  fecha: string;
  registradoPor: string | null;
}

export interface ConsumoResult {
  consumo: Consumo;
  stockResultante: number;
  /** Stock ran out, went below its threshold, or had no purchase price. */
  advertencias: { codigo: string; mensaje: string }[];
  /** True when this offlineUuid had already been recorded (HU-30). */
  replayed: boolean;
}
