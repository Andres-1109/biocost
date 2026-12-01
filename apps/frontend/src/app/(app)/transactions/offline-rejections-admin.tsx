"use client";

import { useQuery } from "@tanstack/react-query";
import { TriangleAlert } from "lucide-react";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { formatDate, formatMoney } from "@/lib/cycles/format";
import {
  TRANSACTIONS_QUERY_KEY,
  transactionsApi,
} from "@/lib/transactions/api";
import { CATEGORIES } from "@/lib/transactions/categories";

const dateTime = new Intl.DateTimeFormat("es-CO", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "America/Bogota",
});

/**
 * Admin view of offline transactions the server refused at sync time
 * (HU-30): a trace kept server-side so nothing is lost if the operator's
 * device is. They were never applied — no total includes them.
 */
export function OfflineRejectionsAdmin({
  showEmpty = false,
}: {
  /** In the audit screen an empty list is shown as such, not hidden. */
  showEmpty?: boolean;
}) {
  const rejections = useQuery({
    queryKey: [...TRANSACTIONS_QUERY_KEY, "offline-rejections"],
    queryFn: transactionsApi.offlineRejections,
  });
  const items = rejections.data ?? [];
  if (items.length === 0) {
    return showEmpty && rejections.isSuccess ? (
      <Card>
        <CardContent>
          <p className="text-sm text-muted-foreground">
            Ninguna transacción registrada sin conexión ha sido rechazada al
            sincronizar.
          </p>
        </CardContent>
      </Card>
    ) : null;
  }

  return (
    <Card data-testid="offline-rejections-admin">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <TriangleAlert className="size-4 text-destructive" aria-hidden />
          Rechazadas al sincronizar desde sin conexión
        </CardTitle>
        <CardDescription>
          Registros que un operador hizo sin conexión y el servidor no aceptó
          (por ejemplo, el ciclo ya estaba cerrado). No se aplicaron ni cuentan
          en ningún total: si el gasto o la venta sí ocurrió, regístralo de
          nuevo donde corresponda.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <ul className="divide-y">
          {items.map((r) => {
            const type = CATEGORIES[r.categoria].type;
            return (
              <li
                key={r.id}
                className="flex flex-wrap items-start gap-x-4 gap-y-1 py-3"
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <p className="text-sm">
                    <span className="font-medium">{r.categoriaLabel}</span>
                    <span className="text-muted-foreground">
                      {" · "}
                      {formatDate(r.fecha)}
                      {" · "}
                      {r.cycleName ?? "Sin ciclo"}
                      {" · registró "}
                      {r.registradoPor ?? "—"}
                    </span>
                  </p>
                  {r.descripcion ? (
                    <p className="text-xs text-muted-foreground">
                      {r.descripcion}
                    </p>
                  ) : null}
                  <p className="text-sm text-destructive">{r.reason}</p>
                  <p className="text-xs text-muted-foreground">
                    Rechazada el {dateTime.format(new Date(r.rejectedAt))}
                  </p>
                </div>
                <span className="font-medium tabular-nums whitespace-nowrap text-muted-foreground line-through decoration-1">
                  {type === "INGRESO" ? "+" : "−"}
                  {formatMoney(r.monto)}
                </span>
              </li>
            );
          })}
        </ul>
      </CardContent>
    </Card>
  );
}
