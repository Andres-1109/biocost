export interface CatalogItem {
  id: string;
  companyId: string;
  nombre: string;
  nombreNormalizado: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Proveedor extends CatalogItem {
  personaContacto: string | null;
  telefono: string | null;
  direccion: string | null;
}

export type Especie = CatalogItem;

export type CategoriaServicio = "MANO_DE_OBRA" | "MANTENIMIENTO";

export interface TipoServicio extends CatalogItem {
  categoriaPadre: CategoriaServicio;
}

export type CategoriaInsumo = "ALIMENTO" | "QUIMICO";

export const UNIDADES_MEDIDA = [
  "kg",
  "g",
  "lb",
  "bulto",
  "l",
  "ml",
  "galon",
  "unidad",
] as const;
export type UnidadMedida = (typeof UNIDADES_MEDIDA)[number];

export interface Insumo extends CatalogItem {
  categoriaPadre: CategoriaInsumo;
  unidadMedidaDefault: UnidadMedida;
  /** pg numeric arrives as a decimal string. */
  umbralAlerta: string | null;
}

export interface SearchResult<T extends CatalogItem> {
  results: (T & { similitud: number })[];
  /** Same normalized name (may be inactive): don't offer to create it. */
  exactMatch: T | null;
}

export type CatalogEndpoint =
  "proveedores" | "especies" | "tipos-servicio" | "insumos";

export interface PriceHistoryPending {
  available: false;
  reason: string;
  entries: [];
}

export interface InsumoPriceHistory {
  available: true;
  unidad: string;
  entries: {
    loteId: string;
    fechaCompra: string;
    precioUnitario: number;
    cantidadComprada: number;
    proveedorId: string;
    proveedorNombre: string;
  }[];
}

export const CATEGORIA_SERVICIO_LABEL: Record<CategoriaServicio, string> = {
  MANO_DE_OBRA: "Mano de obra",
  MANTENIMIENTO: "Mantenimiento",
};

export const CATEGORIA_INSUMO_LABEL: Record<CategoriaInsumo, string> = {
  ALIMENTO: "Alimento",
  QUIMICO: "Químico",
};
