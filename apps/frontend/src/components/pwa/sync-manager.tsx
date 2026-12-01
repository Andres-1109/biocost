"use client";

import { useEffect, useMemo } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { useAuth } from "@/components/auth/auth-provider";
import { INVENTORY_QUERY_KEY } from "@/lib/inventory/api";
import type { QueueOwner } from "@/lib/offline/queue";
import { onSyncResult, requestSync, stopSync } from "@/lib/offline/sync";
import { TRANSACTIONS_QUERY_KEY } from "@/lib/transactions/api";

/** The active user + company whose offline queue this session syncs. */
export function useQueueOwner(): QueueOwner | null {
  const { user, membership } = useAuth();
  return useMemo(
    () =>
      user && membership
        ? {
            userId: user.id,
            membershipId: membership.membershipId,
            companyId: membership.companyId,
          }
        : null,
    [user, membership],
  );
}

/**
 * Drives the offline queue (HU-29/30): flushes on app load, when the
 * connection returns and on backoff timers; reports what happened.
 */
export function SyncManager() {
  const owner = useQueueOwner();
  const { offlineSession } = useAuth();
  const queryClient = useQueryClient();

  useEffect(() => {
    // An offline session has no token yet: wait until it's validated.
    if (!owner || offlineSession) return;
    const sync = () => void requestSync(owner);
    sync();
    window.addEventListener("online", sync);
    const unsubscribe = onSyncResult((result) => {
      if (result.synced.length) {
        toast.success(
          result.synced.length === 1
            ? "1 transacción sin conexión quedó sincronizada"
            : `${result.synced.length} transacciones sin conexión quedaron sincronizadas`,
        );
        void queryClient.invalidateQueries({
          queryKey: TRANSACTIONS_QUERY_KEY,
        });
        void queryClient.invalidateQueries({ queryKey: INVENTORY_QUERY_KEY });
        void queryClient.invalidateQueries({ queryKey: ["fish-stock"] });
      }
      if (result.rejected.length) {
        toast.error(
          result.rejected.length === 1
            ? "El servidor rechazó 1 transacción registrada sin conexión"
            : `El servidor rechazó ${result.rejected.length} transacciones registradas sin conexión`,
          {
            description: "Revisa el motivo en Transacciones.",
            duration: 10_000,
          },
        );
      }
      if (result.unauthorized) {
        toast.error("Tu sesión expiró", {
          description:
            "Inicia sesión de nuevo para sincronizar las transacciones pendientes.",
        });
      }
    });
    return () => {
      window.removeEventListener("online", sync);
      unsubscribe();
      stopSync();
    };
  }, [owner, offlineSession, queryClient]);

  return null;
}
