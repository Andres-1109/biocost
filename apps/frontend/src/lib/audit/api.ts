import { httpClient, type ApiSuccess } from "@/lib/http-client";

export type AuditAction = "CREATE" | "UPDATE" | "DELETE" | "ADJUST";

export interface AuditEntry {
  id: string;
  timestamp: string;
  userId: string | null;
  userName: string | null;
  userEmail: string | null;
  action: AuditAction;
  entityName: string;
  entityId: string;
  previousValue: Record<string, unknown> | null;
  newValue: Record<string, unknown> | null;
}

export interface AuditPage {
  items: AuditEntry[];
  total: number;
  limit: number;
  offset: number;
  entityNames: string[];
}

export interface AuditFilters {
  userId?: string;
  action?: AuditAction;
  entityName?: string;
  entityId?: string;
  from?: string;
  to?: string;
  limit: number;
  offset: number;
}

export const auditApi = {
  list: (filters: AuditFilters) =>
    httpClient
      .get<ApiSuccess<AuditPage>>("/audit-log", {
        params: Object.fromEntries(
          Object.entries(filters).filter(
            ([, v]) => v !== undefined && v !== "",
          ),
        ),
      })
      .then(({ data }) => data.data),
};

export const ACTION_LABEL: Record<AuditAction, string> = {
  CREATE: "Creación",
  UPDATE: "Modificación",
  DELETE: "Eliminación",
  ADJUST: "Ajuste",
};

/** Entity names as stored by the backend → what an admin reads. */
export const ENTITY_LABEL: Record<string, string> = {
  Transaction: "Transacción",
  Cycle: "Ciclo",
  Farm: "Finca",
  Company: "Empresa",
  Membership: "Miembro",
  Insumo: "Insumo",
  Proveedor: "Proveedor",
  Especie: "Especie",
  TipoServicio: "Tipo de servicio",
  Inventario: "Inventario (ajuste)",
  ConsumoInventario: "Consumo de insumo",
  ExistenciaPez: "Existencia de peces",
};

export const entityLabel = (name: string) => ENTITY_LABEL[name] ?? name;
