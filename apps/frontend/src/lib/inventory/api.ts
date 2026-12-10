import { httpClient, type ApiSuccess } from "@/lib/http-client";
import type {
  Consumo,
  ConsumoResult,
  FishStock,
  InventoryLevel,
  InventoryMovement,
  Perdida,
} from "@/lib/inventory/types";

const unwrap = <T>(promise: Promise<{ data: ApiSuccess<T> }>) =>
  promise.then(({ data }) => data.data);

export const inventoryApi = {
  levels: (soloBajoStock: boolean) =>
    unwrap<InventoryLevel[]>(
      httpClient.get("/inventario", { params: { soloBajoStock } }),
    ),
  movements: (insumoId: string) =>
    unwrap<InventoryMovement[]>(
      httpClient.get(`/insumos/${insumoId}/movimientos`),
    ),
  adjust: (
    insumoId: string,
    body: { cantidad: number; motivo: string; fecha?: string },
  ) =>
    unwrap<{ stockResultante: number }>(
      httpClient.post(`/insumos/${insumoId}/adjust`, body),
    ),
};

export const fishStockApi = {
  forCycle: (cycleId: string) =>
    unwrap<FishStock>(httpClient.get(`/cycles/${cycleId}/peces`)),
  losses: (cycleId: string) =>
    unwrap<Perdida[]>(httpClient.get(`/cycles/${cycleId}/perdidas-peces`)),
  recordLoss: (
    cycleId: string,
    body: {
      especieId: string;
      cantidad: number;
      motivo: string;
      fecha: string;
    },
  ) =>
    unwrap<{ cantidadResultante: number }>(
      httpClient.post(`/cycles/${cycleId}/perdida-pez`, body),
    ),
  consumptions: (cycleId: string) =>
    unwrap<Consumo[]>(httpClient.get(`/cycles/${cycleId}/consumo-insumo`)),
  /** HU-22: FIFO-costed; `offlineUuid` makes a resend return the original. */
  consume: (
    cycleId: string,
    body: {
      insumoId: string;
      cantidad: number;
      fecha: string;
      offlineUuid: string;
    },
  ) =>
    unwrap<ConsumoResult>(
      httpClient.post(`/cycles/${cycleId}/consumo-insumo`, body),
    ),
};

export const INVENTORY_QUERY_KEY = ["inventory"];
export const fishQueryKey = (cycleId: string) => ["fish-stock", cycleId];
