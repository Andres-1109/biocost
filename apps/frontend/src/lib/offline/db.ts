import Dexie, { type EntityTable } from "dexie";
import type {
  TransactionCategory,
  TransactionInput,
} from "@/lib/transactions/types";

/**
 * Local states (INSTRUCTIONS.md Section 7). A synced item leaves the queue —
 * from then on the server's list shows it — so only these two are stored.
 */
export type QueueStatus = "PENDIENTE" | "RECHAZADA";

/** Fields every queued item shares, whatever it creates. */
interface QueuedBase {
  /** Client-generated idempotency key, sent as `offlineUuid` (HU-30). */
  offlineUuid: string;
  /** Owner: only this user, in this company, sees and syncs it. */
  userId: string;
  membershipId: string;
  companyId: string;
  status: QueueStatus;
  /** Why the server refused it (RECHAZADA), shown to its creator. */
  rejectionReason: string | null;
  attempts: number;
  /** Epoch ms; exponential backoff after a failed attempt. */
  nextAttemptAt: number;
  lastError: string | null;
  createdAt: string;
}

/**
 * A transaction created offline, waiting in IndexedDB (HU-29). Items queued
 * before consumptions could be queued have no `kind`: they are transactions.
 */
export interface QueuedTransaction extends QueuedBase {
  kind?: "transaction";
  payload: TransactionInput & { categoria: TransactionCategory };
  /** Names captured at creation, to list it without the network. */
  display: {
    cycleName: string | null;
    detalle: string | null;
  };
}

/** An insumo consumption registered offline for a cycle (HU-22 + HU-29). */
export interface QueuedConsumo extends QueuedBase {
  kind: "consumo";
  cycleId: string;
  payload: { insumoId: string; cantidad: number; fecha: string };
  display: { cycleName: string; insumoNombre: string; unidad: string };
}

export type QueuedItem = QueuedTransaction | QueuedConsumo;

export const isConsumo = (item: QueuedItem): item is QueuedConsumo =>
  item.kind === "consumo";

export const offlineDb = new Dexie("biocost-offline") as Dexie & {
  queue: EntityTable<QueuedItem, "offlineUuid">;
};

offlineDb.version(1).stores({
  queue: "offlineUuid, [userId+membershipId], status, createdAt",
});
