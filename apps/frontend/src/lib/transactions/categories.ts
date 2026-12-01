import type { CategoriaInsumo, CategoriaServicio } from "@/lib/catalogs/types";
import type { TransactionCategory, TransactionType } from "./types";

type Need = "required" | "optional" | "hidden";

export interface CategoryConfig {
  label: string;
  type: TransactionType;
  /** Purchases go to company stock: no cycle. */
  cycle: "required" | "hidden";
  insumo: Need;
  insumoCategoria?: CategoriaInsumo;
  proveedor: Need;
  especie: Need;
  tipoServicio: Need;
  tipoServicioCategoria?: CategoriaServicio;
  cantidadPeces: Need;
  cantidad: Need;
  /** Venta de pescado: billing unit (kg / unidad). */
  ventaUnidad?: true;
  /** Short explanation shown under the category picker. */
  help: string;
}

const plain = (
  label: string,
  type: TransactionType,
  help: string,
): CategoryConfig => ({
  label,
  type,
  cycle: "required",
  insumo: "hidden",
  proveedor: "hidden",
  especie: "hidden",
  tipoServicio: "hidden",
  cantidadPeces: "hidden",
  cantidad: "hidden",
  help,
});

/**
 * Mirrors apps/backend/src/modules/transactions/category-rules.ts: which
 * fields each category shows and requires. The backend stays authoritative.
 */
export const CATEGORIES: Record<TransactionCategory, CategoryConfig> = {
  ALIMENTO_CONCENTRADO: {
    ...plain(
      "Alimento concentrado",
      "EGRESO",
      "Compra al inventario de la empresa; no se asigna a un ciclo. Cada ciclo descuenta lo que consume.",
    ),
    cycle: "hidden",
    insumo: "required",
    insumoCategoria: "ALIMENTO",
    proveedor: "required",
    cantidad: "required",
  },
  INSUMOS_QUIMICOS: {
    ...plain(
      "Insumos químicos",
      "EGRESO",
      "Compra al inventario de la empresa; no se asigna a un ciclo.",
    ),
    cycle: "hidden",
    insumo: "required",
    insumoCategoria: "QUIMICO",
    proveedor: "required",
    cantidad: "required",
  },
  ALEVINOS: {
    ...plain(
      "Alevinos",
      "EGRESO",
      "Siembra de peces en un ciclo: suma a sus existencias.",
    ),
    especie: "required",
    proveedor: "required",
    cantidadPeces: "required",
  },
  MANO_DE_OBRA: {
    ...plain(
      "Mano de obra",
      "EGRESO",
      "Trabajo agrupado por tipo, para comparar su precio por unidad en el tiempo.",
    ),
    tipoServicio: "required",
    tipoServicioCategoria: "MANO_DE_OBRA",
    proveedor: "required",
    cantidad: "required",
  },
  MANTENIMIENTO: {
    ...plain(
      "Mantenimiento",
      "EGRESO",
      "Reparaciones agrupadas por tipo, con el contratista que las hizo.",
    ),
    tipoServicio: "required",
    tipoServicioCategoria: "MANTENIMIENTO",
    proveedor: "required",
    cantidad: "required",
  },
  SERVICIOS: plain("Servicios", "EGRESO", "Energía, agua, internet…"),
  TRANSPORTE: plain("Transporte", "EGRESO", "Fletes y desplazamientos."),
  OTROS: plain(
    "Otros egresos",
    "EGRESO",
    "Gastos del ciclo sin categoría propia.",
  ),
  VENTA_PESCADO: {
    ...plain(
      "Venta de pescado",
      "INGRESO",
      "Siempre indica cuántos peces salen, se cobre por kilo o por unidad.",
    ),
    especie: "required",
    cantidadPeces: "required",
    cantidad: "optional",
    ventaUnidad: true,
  },
  VENTA_SUBPRODUCTOS: plain(
    "Venta de subproductos",
    "INGRESO",
    "Vísceras, alevinos sobrantes…",
  ),
  OTROS_INGRESOS: plain(
    "Otros ingresos",
    "INGRESO",
    "Ingresos del ciclo sin categoría propia.",
  ),
};

export const EGRESO_CATEGORIES = (
  Object.keys(CATEGORIES) as TransactionCategory[]
).filter((c) => CATEGORIES[c].type === "EGRESO");
export const INGRESO_CATEGORIES = (
  Object.keys(CATEGORIES) as TransactionCategory[]
).filter((c) => CATEGORIES[c].type === "INGRESO");
