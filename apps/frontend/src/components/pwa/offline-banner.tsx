"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { CloudOff, RefreshCw, TriangleAlert } from "lucide-react";
import { useAuth } from "@/components/auth/auth-provider";
import { useConnectivity } from "@/lib/offline/connectivity";
import { useOwnerQueue } from "@/lib/offline/queue";
import { onSyncingChange, isSyncing } from "@/lib/offline/sync";
import { useQueueOwner } from "./sync-manager";

const dateTime = new Intl.DateTimeFormat("es-CO", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "America/Bogota",
});

/**
 * HU-28: always-visible offline indicator with the age of the data on
 * screen, plus the state of the offline queue (pending / syncing / rejected).
 */
export function OfflineBanner() {
  const { offline, dataAsOf } = useConnectivity();
  const { offlineSession } = useAuth();
  const queue = useOwnerQueue(useQueueOwner()) ?? [];
  const [syncing, setSyncing] = useState(isSyncing);
  useEffect(() => onSyncingChange(setSyncing), []);

  const pending = queue.filter((i) => i.status === "PENDIENTE").length;
  const rejected = queue.filter((i) => i.status === "RECHAZADA").length;
  const pendingText =
    pending === 1
      ? "1 registro pendiente de sincronizar"
      : `${pending} registros pendientes de sincronizar`;

  if (offline || offlineSession) {
    return (
      <div
        role="status"
        data-testid="offline-banner"
        className="border-b border-amber-300 bg-amber-50 text-amber-950"
      >
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2 text-sm">
          <CloudOff className="size-4 shrink-0" aria-hidden />
          <span className="font-medium">Modo sin conexión</span>
          <span>
            {dataAsOf
              ? `Datos actualizados por última vez: ${dateTime.format(new Date(dataAsOf))}`
              : "Se muestran los últimos datos guardados en este dispositivo."}
          </span>
          <span className="text-amber-900/80">
            {pending
              ? `${pendingText}; se enviarán al volver la conexión.`
              : "Las transacciones y los consumos nuevos se guardan aquí y se sincronizan solos."}
          </span>
        </div>
      </div>
    );
  }

  if (!pending && !rejected) return null;

  return (
    <div
      role="status"
      data-testid="sync-banner"
      className={`border-b ${rejected ? "border-red-200 bg-red-50 text-red-950" : "border-sky-200 bg-bubble text-sky-950"}`}
    >
      <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2 text-sm">
        {pending ? (
          <span className="inline-flex items-center gap-2">
            <RefreshCw
              className={`size-4 ${syncing ? "animate-spin" : ""}`}
              aria-hidden
            />
            {syncing ? `Sincronizando: ${pendingText}…` : pendingText}
          </span>
        ) : null}
        {rejected ? (
          <span className="inline-flex items-center gap-2">
            <TriangleAlert className="size-4" aria-hidden />
            {rejected === 1
              ? "1 registro fue rechazado al sincronizar."
              : `${rejected} registros fueron rechazados al sincronizar.`}
            <Link href="/transactions" className="font-medium underline">
              Ver motivo
            </Link>
          </span>
        ) : null}
      </div>
    </div>
  );
}
