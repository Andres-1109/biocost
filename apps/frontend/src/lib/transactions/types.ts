export type TransactionType = "INGRESO" | "EGRESO";

export type TransactionCategory =
  | "ALEVINOS"
  | "ALIMENTO_CONCENTRADO"
  | "INSUMOS_QUIMICOS"
  | "MANO_DE_OBRA"
  | "MANTENIMIENTO"
  | "SERVICIOS"
  | "TRANSPORTE"
  | "OTROS"
  | "VENTA_PESCADO"
  | "VENTA_SUBPRODUCTOS"
  | "OTROS_INGRESOS";

interface Ref {
  id: string;
  nombre: string;
}

export interface Transaction {
  id: string;
  type: TransactionType;
  categoria: TransactionCategory;
  cycleId: string | null;
  cycleName: string | null;
  insumo: Ref | null;
  proveedor: Ref | null;
  especie: Ref | null;
  tipoServicio: Ref | null;
  cantidadPeces: number | null;
  monto: number;
  cantidad: number | null;
  unidad: string | null;
  fecha: string;
  descripcion: string | null;
  /** Short-lived signed URL of the invoice. */
  facturaUrl: string | null;
  lote: {
    id: string;
    precioUnitario: number;
    cantidadComprada: number;
    cantidadRestante: number;
  } | null;
  registradoPorUserId: string;
  registradoPor: string | null;
  createdAt: string;
}

export interface TransactionPage {
  items: Transaction[];
  total: number;
  limit: number;
  offset: number;
  /** Operator without dashboard access: only their own registrations. */
  soloPropias: boolean;
}

export interface TransactionFilters {
  from?: string;
  to?: string;
  cycleId?: string;
  categoria?: TransactionCategory;
  type?: TransactionType;
  limit: number;
  offset: number;
}

/** Body for create/update; ids instead of objects. */
export interface TransactionInput {
  categoria?: TransactionCategory;
  cycleId?: string | null;
  insumoId?: string | null;
  proveedorId?: string | null;
  especieId?: string | null;
  tipoServicioId?: string | null;
  cantidadPeces?: number | null;
  cantidad?: number | null;
  unidad?: string | null;
  monto?: number;
  fecha?: string;
  descripcion?: string | null;
  facturaUrl?: string | null;
  /** Idempotency key (HU-30); create only. */
  offlineUuid?: string;
}

/** Server trace of an offline transaction refused at sync (HU-30). */
export interface OfflineRejection {
  id: string;
  offlineUuid: string;
  rejectedAt: string;
  userId: string;
  registradoPor: string | null;
  cycleId: string | null;
  cycleName: string | null;
  categoria: TransactionCategory;
  categoriaLabel: string;
  monto: number;
  fecha: string;
  reason: string;
  statusCode: number;
  descripcion: string | null;
}
