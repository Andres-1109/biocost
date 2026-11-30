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
import { setAccessToken } from "@/lib/auth/token-store";
import type {
  AuthUser,
  LoginResponse,
  MembershipSummary,
  SessionResponse,
} from "@/lib/auth/types";
import { onSessionRefreshed, refreshSession } from "@/lib/http-client";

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
  const [membership, setMembership] = useState<MembershipSummary | null>(null);
  const [memberships, setMemberships] = useState<MembershipSummary[]>([]);
  const [pendingSelection, setPendingSelection] =
    useState<PendingSelection | null>(null);

  const clearSession = useCallback(() => {
    setAccessToken(null);
    setUser(null);
    setMembership(null);
    setMemberships([]);
    setStatus("unauthenticated");
  }, []);

  /** Applies a new session and loads the company list for the switcher. */
  const applySession = useCallback(async (session: SessionResponse) => {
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
    setStatus("authenticated");
  }, []);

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
      const token = await refreshSession();
      if (cancelled || !token) {
        if (!cancelled) setStatus("unauthenticated");
        return;
      }
      try {
        const me = await authApi.me();
        if (cancelled) return;
        setUser(me.user);
        setMembership(me.membership);
        setMemberships(me.memberships);
        setStatus("authenticated");
      } catch {
        if (!cancelled) clearSession();
      }
    })();

    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [clearSession]);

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
      login,
      register,
      selectMembership,
      logout,
    }),
    [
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
