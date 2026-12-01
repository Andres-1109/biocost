import type { AuthUser, MembershipSummary } from "@/lib/auth/types";

/**
 * Who was signed in, kept so the app can open offline (HU-28/29): with no
 * network the refresh cookie can't be exchanged, but the operator must still
 * see cached data and queue transactions. Holds no credential — the session
 * is re-validated against the server as soon as the network is back.
 */
export interface SessionSnapshot {
  user: AuthUser;
  membership: MembershipSummary;
  memberships: MembershipSummary[];
}

const KEY = "biocost.session-snapshot";

export function saveSessionSnapshot(snapshot: SessionSnapshot) {
  try {
    localStorage.setItem(KEY, JSON.stringify(snapshot));
  } catch {
    // Storage unavailable (private mode): the app just won't open offline.
  }
}

export function loadSessionSnapshot(): SessionSnapshot | null {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as SessionSnapshot) : null;
  } catch {
    return null;
  }
}

export function clearSessionSnapshot() {
  try {
    localStorage.removeItem(KEY);
  } catch {
    // Nothing to clear.
  }
}

/** Company data cached by the service worker must not outlive the session. */
export async function clearOfflineApiCache() {
  try {
    if ("caches" in window) await caches.delete("biocost-api");
  } catch {
    // Cache Storage unavailable.
  }
}
