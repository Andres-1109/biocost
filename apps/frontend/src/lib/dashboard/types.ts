export type DashboardScope = "ACTIVOS" | "TODOS";

export interface DashboardFilters {
  /** A specific cycle; otherwise `scope` decides which cycles consolidate. */
  cycleId?: string;
  scope?: DashboardScope;
  from?: string;
  to?: string;
}

export interface DashboardKpis {
  ingresos: number;
  egresos: number;
  egresosDirectos: number;
  costoConsumoInsumos: number;
  utilidadNeta: number;
  margen: number | null;
  kgVendidos: number;
  costoPorKg: number | null;
  pecesVendidos: number;
}

export interface MonthPoint {
  mes: string;
  ingresos: number;
  egresos: number;
  utilidad: number;
  ingresosAcumulados: number;
  egresosAcumulados: number;
  utilidadAcumulada: number;
}

export interface CategorySlice {
  categoria: string;
  label: string;
  monto: number;
  porcentaje: number;
}

export interface CycleCost {
  cycleId: string;
  name: string;
  farmName: string;
  status: "ACTIVO" | "CERRADO";
  ingresos: number;
  egresos: number;
  utilidad: number;
  margen: number | null;
}

export interface DashboardData {
  alcance: {
    tipo: "CICLO" | "ACTIVOS" | "TODOS";
    ciclos: number;
    from: string | null;
    to: string | null;
  };
  kpis: DashboardKpis;
  porMes: MonthPoint[];
  egresosPorCategoria: CategorySlice[];
  porCiclo: CycleCost[];
}
