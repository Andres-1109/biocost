import axios from "axios";
import { httpClient } from "@/lib/http-client";
import { isConsumo, offlineDb, type QueuedItem } from "./db";
import { ownerQueue, type QueueOwner } from "./queue";

/**
 * Offline queue flush (HU-29/30, INSTRUCTIONS.md Section 6):
 * 1. A warm-up `GET /health` with a long timeout wakes a sleeping backend.
 * 2. Only then each due item is sent, one by one, with its offlineUuid as the
 *    idempotency key (a resend after a lost response returns the original).
 * 3. A failed item (network/5xx) backs off on its own (5s, 15s, 30s, ...)
 *    without blocking the rest; a business refusal marks it RECHAZADA with
 *    the server's reason and keeps it locally.
 */
export const BACKOFF_MS = [5_000, 15_000, 30_000, 60_000, 120_000, 300_000];
const WARM_UP_TIMEOUT_MS = 90_000;
/** Warm-up failed (still offline or server down): try again after this. */
const WARM_UP_RETRY_MS = 15_000;

export interface SyncResult {
  synced: QueuedItem[];
  rejected: QueuedItem[];
  /** Session no longer valid: the user must sign in again to sync. */
  unauthorized: boolean;
}

type Listener = (result: SyncResult) => void;
const listeners = new Set<Listener>();
let syncing = false;
const syncingListeners = new Set<(syncing: boolean) => void>();

export function onSyncResult(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function onSyncingChange(listener: (syncing: boolean) => void) {
  syncingListeners.add(listener);
  return () => {
    syncingListeners.delete(listener);
  };
}

function setSyncing(value: boolean) {
  syncing = value;
  syncingListeners.forEach((listener) => listener(value));
}

export function isSyncing() {
  return syncing;
}

export async function warmUp(): Promise<boolean> {
  try {
    const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/health`, {
      cache: "no-store",
      signal: AbortSignal.timeout(WARM_UP_TIMEOUT_MS),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export const backoffDelay = (attempts: number) =>
  BACKOFF_MS[Math.min(attempts - 1, BACKOFF_MS.length - 1)];

type Outcome = "synced" | "rejected" | "retry" | "unauthorized";

/** HTTP statuses worth retrying: the request itself was fine. */
const TRANSIENT = new Set([408, 425, 429]);

async function sendOne(item: QueuedItem): Promise<Outcome> {
  try {
    const [url, body] = isConsumo(item)
      ? [`/cycles/${item.cycleId}/consumo-insumo`, item.payload]
      : ["/transactions", item.payload];
    await httpClient.post(
      url,
      { ...body, offlineUuid: item.offlineUuid },
      { headers: { "X-Offline-Sync": "true" } },
    );
    await offlineDb.queue.delete(item.offlineUuid);
    return "synced";
  } catch (error) {
    const status = axios.isAxiosError(error)
      ? error.response?.status
      : undefined;
    const message = axios.isAxiosError(error)
      ? (error.response?.data as { message?: string } | undefined)?.message
      : undefined;

    if (status === 401) return "unauthorized";

    if (status && status < 500 && !TRANSIENT.has(status)) {
      const closedCycle = status === 409 && /cerrad/i.test(message ?? "");
      await offlineDb.queue.update(item.offlineUuid, {
        status: "RECHAZADA",
        rejectionReason: closedCycle
          ? `${message?.replace(/\.$/, "")}. Se cerró mientras estabas sin conexión.`
          : (message ?? `El servidor la rechazó (HTTP ${status}).`),
        lastError: null,
      });
      return "rejected";
    }

    const attempts = item.attempts + 1;
    await offlineDb.queue.update(item.offlineUuid, {
      attempts,
      nextAttemptAt: Date.now() + backoffDelay(attempts),
      lastError: status
        ? `Error del servidor (HTTP ${status})`
        : "Sin respuesta del servidor",
    });
    return "retry";
  }
}

let timer: ReturnType<typeof setTimeout> | null = null;
let running: Promise<void> | null = null;
let again = false;

function schedule(owner: QueueOwner, delayMs: number) {
  if (timer) clearTimeout(timer);
  timer = setTimeout(
    () => {
      timer = null;
      void requestSync(owner);
    },
    Math.max(delayMs, 250),
  );
}

async function flush(owner: QueueOwner): Promise<void> {
  const result: SyncResult = { synced: [], rejected: [], unauthorized: false };
  try {
    let due = (await ownerQueue(owner)).filter(
      (i) => i.status === "PENDIENTE" && i.nextAttemptAt <= Date.now(),
    );
    if (due.length === 0) return;

    setSyncing(true);
    if (!(await warmUp())) {
      schedule(owner, WARM_UP_RETRY_MS);
      return;
    }

    // Items queued while flushing are picked up in the next round.
    while (due.length > 0) {
      for (const item of due) {
        const outcome = await sendOne(item);
        if (outcome === "unauthorized") {
          result.unauthorized = true;
          return;
        }
        if (outcome === "synced") result.synced.push(item);
        if (outcome === "rejected") result.rejected.push(item);
      }
      due = (await ownerQueue(owner)).filter(
        (i) => i.status === "PENDIENTE" && i.nextAttemptAt <= Date.now(),
      );
    }
  } finally {
    setSyncing(false);
    if (result.synced.length || result.rejected.length || result.unauthorized) {
      listeners.forEach((listener) => listener(result));
    }
    // Wake up for the next item in backoff, if any.
    if (!result.unauthorized) {
      const waiting = (await ownerQueue(owner)).filter(
        (i) => i.status === "PENDIENTE",
      );
      if (waiting.length && !timer) {
        const next = Math.min(...waiting.map((i) => i.nextAttemptAt));
        schedule(owner, next - Date.now());
      }
    }
  }
}

/**
 * Flushes the owner's queue now (or right after a flush in progress).
 * Called on app load, on reconnect, after queueing, and by backoff timers.
 */
export function requestSync(owner: QueueOwner): Promise<void> {
  if (typeof navigator !== "undefined" && !navigator.onLine) {
    return Promise.resolve();
  }
  if (running) {
    again = true;
    return running;
  }
  running = flush(owner).finally(() => {
    running = null;
    if (again) {
      again = false;
      void requestSync(owner);
    }
  });
  return running;
}

/** Retry one item now, skipping its backoff wait. */
export async function retryNow(owner: QueueOwner, offlineUuid: string) {
  await offlineDb.queue.update(offlineUuid, { nextAttemptAt: 0 });
  return requestSync(owner);
}

/** Stops backoff timers (logout or company switch). */
export function stopSync() {
  if (timer) clearTimeout(timer);
  timer = null;
}
