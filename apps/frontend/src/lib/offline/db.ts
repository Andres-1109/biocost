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

/** A transaction created offline, waiting in IndexedDB (HU-29). */
export interface QueuedTransaction {
  /** Client-generated idempotency key, sent as `offlineUuid` (HU-30). */
  offlineUuid: string;
  /** Owner: only this user, in this company, sees and syncs it. */
  userId: string;
  membershipId: string;
  companyId: string;
  payload: TransactionInput & { categoria: TransactionCategory };
  /** Names captured at creation, to list it without the network. */
  display: {
    cycleName: string | null;
    detalle: string | null;
  };
  status: QueueStatus;
  /** Why the server refused it (RECHAZADA), shown to its creator. */
  rejectionReason: string | null;
  attempts: number;
  /** Epoch ms; exponential backoff after a failed attempt. */
  nextAttemptAt: number;
  lastError: string | null;
  createdAt: string;
}

export const offlineDb = new Dexie("biocost-offline") as Dexie & {
  queue: EntityTable<QueuedTransaction, "offlineUuid">;
};

offlineDb.version(1).stores({
  queue: "offlineUuid, [userId+membershipId], status, createdAt",
});
