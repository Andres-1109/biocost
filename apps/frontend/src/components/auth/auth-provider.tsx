"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { useQueryClient } from "@tanstack/react-query";
import { authApi } from "@/lib/auth/auth-api";
import { setAccessToken, setActiveMembershipId } from "@/lib/auth/token-store";
import type {
  AuthUser,
  LoginResponse,
  MembershipSummary,
  SessionResponse,
} from "@/lib/auth/types";
import {
  lastRefreshWasUnreachable,
  onSessionRefreshed,
  refreshSession,
} from "@/lib/http-client";
import {
  clearOfflineApiCache,
  clearSessionSnapshot,
  loadSessionSnapshot,
  saveSessionSnapshot,
} from "@/lib/offline/session-snapshot";

type Status = "loading" | "authenticated" | "unauthenticated";

/** Login answered with several companies; kept until one is picked. */
export interface PendingSelection {
  selectionToken: string;
  memberships: MembershipSummary[];
}

interface AuthContextValue {
  status: Status;
  user: AuthUser | null;
  membership: MembershipSummary | null;
  /** Every active company of the user, for the switcher. */
  memberships: MembershipSummary[];
  pendingSelection: PendingSelection | null;
  /**
   * Opened without network from the last session's snapshot (HU-28/29):
   * cached reads and queued creates only, until the server is reachable.
   */
  offlineSession: boolean;
  login: (email: string, password: string) => Promise<LoginResponse>;
  register: (input: {
    name: string;
    email: string;
    password: string;
    companyName: string;
  }) => Promise<void>;
  /** Initial pick after login (uses the selection token) or company switch. */
  selectMembership: (membershipId: string) => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [status, setStatus] = useState<Status>("loading");
  const [user, setUser] = useState<AuthUser | null>(null);
  const [membership, setMembershipState] = useState<MembershipSummary | null>(
    null,
  );
  const [offlineSession, setOfflineSession] = useState(false);
  // Set before any child query fires, so the service worker can key its
  // cache by company from the very first request.
  const setMembership = useCallback((m: MembershipSummary | null) => {
    setActiveMembershipId(m?.membershipId ?? null);
    setMembershipState(m);
  }, []);
  const [memberships, setMemberships] = useState<MembershipSummary[]>([]);
  const [pendingSelection, setPendingSelection] =
    useState<PendingSelection | null>(null);

  const clearSession = useCallback(() => {
    setAccessToken(null);
    setUser(null);
    setMembership(null);
    setMemberships([]);
    setOfflineSession(false);
    setStatus("unauthenticated");
    // The queue (IndexedDB) is kept: it syncs when this user signs back in.
    clearSessionSnapshot();
    void clearOfflineApiCache();
  }, [setMembership]);

  /** Applies a new session and loads the company list for the switcher. */
  const applySession = useCallback(
    async (session: SessionResponse) => {
      setAccessToken(session.accessToken);
      setUser(session.user);
      setMembership(session.membership);
      setPendingSelection(null);
      try {
        const me = await authApi.me();
        setMemberships(me.memberships);
      } catch {
        setMemberships([session.membership]);
      }
      setOfflineSession(false);
      setStatus("authenticated");
    },
    [setMembership],
  );

  /** Validates the session against the server; false if unreachable. */
  const restoreOnline = useCallback(async (): Promise<boolean> => {
    const token = await refreshSession();
    if (!token) return false;
    const me = await authApi.me();
    setUser(me.user);
    setMembership(me.membership);
    setMemberships(me.memberships);
    setOfflineSession(false);
    setStatus("authenticated");
    return true;
  }, [setMembership]);

  // Restore the session from the refresh cookie on first load, and follow
  // refreshes the HTTP client performs on its own.
  useEffect(() => {
    let cancelled = false;
    const unsubscribe = onSessionRefreshed((session) => {
      if (cancelled) return;
      if (!session) {
        clearSession();
        return;
      }
      const s = session as SessionResponse;
      setUser(s.user);
      setMembership(s.membership);
    });

    void (async () => {
      try {
        if (await restoreOnline()) return;
      } catch {
        if (!cancelled) clearSession();
        return;
      }
      if (cancelled) return;
      // No network: reopen the last session offline (no token, cache only).
      const snapshot = loadSessionSnapshot();
      if (lastRefreshWasUnreachable() && snapshot) {
        setUser(snapshot.user);
        setMembership(snapshot.membership);
        setMemberships(snapshot.memberships);
        setOfflineSession(true);
        setStatus("authenticated");
      } else {
        setStatus("unauthenticated");
      }
    })();

    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [clearSession, restoreOnline, setMembership]);

  // Back online after an offline start: re-validate the real session (a
  // revoked or expired one signs the user out via the refresh listener).
  useEffect(() => {
    if (!offlineSession) return;
    const retry = () => void restoreOnline().catch(() => undefined);
    window.addEventListener("online", retry);
    if (navigator.onLine) retry();
    const interval = setInterval(() => {
      if (navigator.onLine) retry();
    }, 30_000);
    return () => {
      window.removeEventListener("online", retry);
      clearInterval(interval);
    };
  }, [offlineSession, restoreOnline]);

  // Remember who is signed in, so the app can open without network.
  useEffect(() => {
    if (status === "authenticated" && user && membership) {
      saveSessionSnapshot({ user, membership, memberships });
    }
  }, [status, user, membership, memberships]);

  const login = useCallback(
    async (email: string, password: string) => {
      const result = await authApi.login({ email, password });
      if (result.requiresMembershipSelection) {
        setPendingSelection({
          selectionToken: result.selectionToken,
          memberships: result.memberships,
        });
      } else {
        await applySession(result);
      }
      return result;
    },
    [applySession],
  );

  const register = useCallback<AuthContextValue["register"]>(
    async (input) => {
      await applySession(await authApi.register(input));
    },
    [applySession],
  );

  const selectMembership = useCallback(
    async (membershipId: string) => {
      const session = await authApi.selectMembership(
        membershipId,
        pendingSelection?.selectionToken,
      );
      // Data cached for the previous company must never leak into the new one.
      queryClient.clear();
      await applySession(session);
    },
    [applySession, pendingSelection, queryClient],
  );

  const logout = useCallback(async () => {
    try {
      await authApi.logout();
    } finally {
      queryClient.clear();
      setPendingSelection(null);
      clearSession();
    }
  }, [clearSession, queryClient]);

  const value = useMemo<AuthContextValue>(
    () => ({
      status,
      user,
      membership,
      memberships,
      pendingSelection,
      offlineSession,
      login,
      register,
      selectMembership,
      logout,
    }),
    [
      offlineSession,
      status,
      user,
      membership,
      memberships,
      pendingSelection,
      login,
      register,
      selectMembership,
      logout,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used inside <AuthProvider>");
  return context;
}
