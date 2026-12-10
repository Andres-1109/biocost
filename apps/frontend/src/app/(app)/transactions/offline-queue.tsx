"use client";

import { useState } from "react";
import { CloudOff, RefreshCw, Trash2, TriangleAlert } from "lucide-react";
import { useQueueOwner } from "@/components/pwa/sync-manager";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { formatDate, formatMoney } from "@/lib/cycles/format";
import { useConnectivity } from "@/lib/offline/connectivity";
import { isConsumo, type QueuedItem } from "@/lib/offline/db";
import { discardQueued, useOwnerQueue } from "@/lib/offline/queue";
import { retryNow } from "@/lib/offline/sync";
import { CATEGORIES } from "@/lib/transactions/categories";

/** What a queued item shows, whether it is a transaction or a consumption. */
function describe(item: QueuedItem) {
  if (isConsumo(item)) {
    return {
      label: "Consumo de insumo",
      fecha: item.payload.fecha,
      context: [item.display.cycleName, item.display.insumoNombre],
      descripcion: null,
      amount: `${item.payload.cantidad.toLocaleString("es-CO")} ${item.display.unidad}`,
    };
  }
  const category = CATEGORIES[item.payload.categoria];
  return {
    label: category.label,
    fecha: item.payload.fecha!,
    context: [item.display.cycleName ?? "Inventario", item.display.detalle],
    descripcion: item.payload.descripcion ?? null,
    amount: `${category.type === "INGRESO" ? "+" : "−"}${formatMoney(item.payload.monto!)}`,
  };
}

const time = new Intl.DateTimeFormat("es-CO", {
  timeStyle: "short",
  timeZone: "America/Bogota",
});

/**
 * HU-29/30: what this operator registered offline on this device and the
 * server hasn't accepted yet — pending items, and rejected ones with the
 * server's reason (kept until their creator discards them).
 */
export function OfflineQueue() {
  const owner = useQueueOwner();
  const queue = useOwnerQueue(owner);
  const { offline } = useConnectivity();
  const [toDiscard, setToDiscard] = useState<QueuedItem | null>(null);

  if (!queue?.length) return null;
  const rejected = queue.some((i) => i.status === "RECHAZADA");

  return (
    <Card data-testid="offline-queue">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <CloudOff className="size-4 text-primary" aria-hidden />
          Registradas sin conexión
        </CardTitle>
        <CardDescription>
          Guardadas en este dispositivo.{" "}
          {rejected
            ? "Las rechazadas no se aplicaron: revisa el motivo y regístralas de nuevo si corresponde."
            : "Se envían solas cuando hay conexión."}
        </CardDescription>
      </CardHeader>
      <CardContent>
        {/* A list rather than a table: the rejection reason must be readable
            on a phone without scrolling sideways. */}
        <ul className="divide-y">
          {queue.map((item) => {
            const view = describe(item);
            return (
              <li
                key={item.offlineUuid}
                data-status={item.status}
                className="flex flex-wrap items-start gap-x-4 gap-y-2 py-3"
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <p className="text-sm">
                    <span className="font-medium">{view.label}</span>
                    <span className="text-muted-foreground">
                      {" · "}
                      {formatDate(view.fecha)}
                      {" · "}
                      {view.context.filter(Boolean).join(" · ")}
                    </span>
                  </p>
                  {view.descripcion ? (
                    <p className="text-xs text-muted-foreground">
                      {view.descripcion}
                    </p>
                  ) : null}
                  {item.status === "RECHAZADA" ? (
                    <div className="space-y-1">
                      <Badge variant="destructive">
                        <TriangleAlert data-icon="inline-start" />
                        Rechazada
                      </Badge>
                      <p className="text-sm text-destructive">
                        {item.rejectionReason}
                      </p>
                    </div>
                  ) : (
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant="secondary">Pendiente</Badge>
                      {item.lastError ? (
                        <span className="text-xs text-muted-foreground">
                          {item.lastError}; reintento a las{" "}
                          {time.format(new Date(item.nextAttemptAt))}
                        </span>
                      ) : null}
                    </div>
                  )}
                </div>
                <div className="flex items-center gap-1">
                  <span className="mr-2 font-medium tabular-nums whitespace-nowrap">
                    {view.amount}
                  </span>
                  {item.status === "PENDIENTE" && owner && !offline ? (
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label="Reintentar ahora"
                      onClick={() => void retryNow(owner, item.offlineUuid)}
                    >
                      <RefreshCw />
                    </Button>
                  ) : null}
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label={
                      item.status === "RECHAZADA" ? "Descartar" : "Eliminar"
                    }
                    onClick={() => setToDiscard(item)}
                  >
                    <Trash2 className="text-destructive" />
                  </Button>
                </div>
              </li>
            );
          })}
        </ul>
      </CardContent>

      <AlertDialog
        open={toDiscard !== null}
        onOpenChange={(open) => !open && setToDiscard(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {toDiscard?.status === "RECHAZADA"
                ? "¿Descartar el registro rechazado?"
                : "¿Eliminar el registro sin sincronizar?"}
            </AlertDialogTitle>
            <AlertDialogDescription>
              Solo existe en este dispositivo: el servidor nunca lo recibió, así
              que eliminarlo no afecta nada en el servidor.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => {
                if (toDiscard) void discardQueued(toDiscard.offlineUuid);
                setToDiscard(null);
              }}
            >
              Eliminar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  );
}
