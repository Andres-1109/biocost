import { useLiveQuery } from "dexie-react-hooks";
import {
  offlineDb,
  type QueuedConsumo,
  type QueuedItem,
  type QueuedTransaction,
} from "./db";

export interface QueueOwner {
  userId: string;
  membershipId: string;
  companyId: string;
}

const fresh = () => ({
  status: "PENDIENTE" as const,
  rejectionReason: null,
  attempts: 0,
  nextAttemptAt: 0,
  lastError: null,
  createdAt: new Date().toISOString(),
});

/** Creating is the only write allowed offline (Section 7). */
export async function enqueueTransaction(
  owner: QueueOwner,
  offlineUuid: string,
  payload: QueuedTransaction["payload"],
  display: QueuedTransaction["display"],
): Promise<QueuedTransaction> {
  const item: QueuedTransaction = {
    kind: "transaction",
    offlineUuid,
    ...owner,
    payload,
    display,
    ...fresh(),
  };
  // put: re-queuing the same UUID (e.g. a submit retried) never duplicates.
  await offlineDb.queue.put(item);
  return item;
}

/** An insumo consumption for a cycle, queued like a transaction. */
export async function enqueueConsumo(
  owner: QueueOwner,
  offlineUuid: string,
  cycleId: string,
  payload: QueuedConsumo["payload"],
  display: QueuedConsumo["display"],
): Promise<QueuedConsumo> {
  const item: QueuedConsumo = {
    kind: "consumo",
    offlineUuid,
    ...owner,
    cycleId,
    payload,
    display,
    ...fresh(),
  };
  await offlineDb.queue.put(item);
  return item;
}

/**
 * Local delete of something the server never accepted: still PENDIENTE, or
 * RECHAZADA once its creator has read the reason. Synced items are
 * not in the queue, so they can't be deleted from here.
 */
export async function discardQueued(offlineUuid: string): Promise<void> {
  await offlineDb.queue.delete(offlineUuid);
}

/** Owner's queue for the active company, oldest first. */
export function ownerQueue(owner: Pick<QueueOwner, "userId" | "membershipId">) {
  return offlineDb.queue
    .where("[userId+membershipId]")
    .equals([owner.userId, owner.membershipId])
    .sortBy("createdAt");
}

/** Live view of the owner's queue (re-renders on every change). */
export function useOwnerQueue(
  owner: Pick<QueueOwner, "userId" | "membershipId"> | null,
): QueuedItem[] | undefined {
  return useLiveQuery(
    (): Promise<QueuedItem[]> =>
      owner ? ownerQueue(owner) : Promise.resolve([]),
    [owner?.userId, owner?.membershipId],
  );
}
