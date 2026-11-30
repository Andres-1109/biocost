export type CycleStatus = "ACTIVO" | "CERRADO";

export interface Cycle {
  id: string;
  farmId: string;
  farmName: string;
  name: string;
  /** Calendar dates as 'YYYY-MM-DD'. */
  fechaSiembra: string;
  fechaCosecha: string | null;
  status: CycleStatus;
  totalIngresos: number | null;
  totalEgresos: number | null;
  utilidadNeta: number | null;
  margen: number | null;
  /** CERRADO but the financial snapshot hasn't been computed yet. */
  financialsPending: boolean;
  createdAt: string;
}

export type CycleSortField =
  "name" | "farm" | "fechaSiembra" | "fechaCosecha" | "status" | "utilidadNeta";

export type SortOrder = "asc" | "desc";

export interface CycleFilters {
  farmId?: string;
  status?: CycleStatus;
  from?: string;
  to?: string;
  sortBy: CycleSortField;
  order: SortOrder;
}
