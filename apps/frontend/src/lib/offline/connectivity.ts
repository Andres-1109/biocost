import { useSyncExternalStore } from "react";

/**
 * Connectivity as the app experiences it (HU-28): the browser's online flag,
 * plus whether the data on screen came from the service worker's cache (the
 * API was unreachable even if the OS reports a network), and when that data
 * was produced by the server.
 */
export interface ConnectivityState {
  online: boolean;
  /** Last API read was answered from the offline cache. */
  servingCache: boolean;
  /** Server timestamp of the oldest cached data shown since going offline. */
  dataAsOf: string | null;
}

let state: ConnectivityState = {
  online: true,
  servingCache: false,
  dataAsOf: null,
};
const listeners = new Set<() => void>();

function update(next: Partial<ConnectivityState>) {
  const merged = { ...state, ...next };
  if (
    merged.online === state.online &&
    merged.servingCache === state.servingCache &&
    merged.dataAsOf === state.dataAsOf
  ) {
    return;
  }
  state = merged;
  listeners.forEach((listener) => listener());
}

if (typeof window !== "undefined") {
  state = { ...state, online: navigator.onLine };
  window.addEventListener("online", () => update({ online: true }));
  window.addEventListener("offline", () => update({ online: false }));
}

/** Called by the HTTP client for every API answer. */
export function reportApiResponse(body: unknown) {
  const envelope = body as { servedFromCache?: boolean; timestamp?: string };
  if (envelope?.servedFromCache) {
    const at = envelope.timestamp ?? null;
    update({
      servingCache: true,
      // Keep the oldest timestamp: that's how stale the screen may be.
      dataAsOf:
        state.servingCache && state.dataAsOf && at && state.dataAsOf < at
          ? state.dataAsOf
          : at,
    });
  } else {
    update({ servingCache: false, dataAsOf: null });
  }
}

/** A request got no answer at all (network down, server unreachable). */
export function reportNetworkFailure() {
  if (typeof navigator !== "undefined" && !navigator.onLine) {
    update({ online: false });
  }
}

export function getConnectivity(): ConnectivityState {
  return state;
}

export function isOffline(): boolean {
  return !state.online || state.servingCache;
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

const SERVER_STATE: ConnectivityState = {
  online: true,
  servingCache: false,
  dataAsOf: null,
};

export function useConnectivity(): ConnectivityState & { offline: boolean } {
  const s = useSyncExternalStore(
    subscribe,
    getConnectivity,
    () => SERVER_STATE,
  );
  return { ...s, offline: !s.online || s.servingCache };
}
