import { useLiveQuery } from "dexie-react-hooks";
import { offlineDb, type QueuedTransaction } from "./db";

export interface QueueOwner {
  userId: string;
  membershipId: string;
  companyId: string;
}

/** Creating is the only write allowed offline (Section 7). */
export async function enqueueTransaction(
  owner: QueueOwner,
  offlineUuid: string,
  payload: QueuedTransaction["payload"],
  display: QueuedTransaction["display"],
): Promise<QueuedTransaction> {
  const item: QueuedTransaction = {
    offlineUuid,
    ...owner,
    payload,
    display,
    status: "PENDIENTE",
    rejectionReason: null,
    attempts: 0,
    nextAttemptAt: 0,
    lastError: null,
    createdAt: new Date().toISOString(),
  };
  // put: re-queuing the same UUID (e.g. a submit retried) never duplicates.
  await offlineDb.queue.put(item);
  return item;
}

/**
 * Local delete of something the server never accepted: still PENDIENTE, or
 * RECHAZADA once its creator has read the reason. Synced transactions are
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
): QueuedTransaction[] | undefined {
  return useLiveQuery(
    (): Promise<QueuedTransaction[]> =>
      owner ? ownerQueue(owner) : Promise.resolve([]),
    [owner?.userId, owner?.membershipId],
  );
}
