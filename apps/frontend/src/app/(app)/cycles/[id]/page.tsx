"use client";

import { useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, Fish, Plus } from "lucide-react";
import { useAuth } from "@/components/auth/auth-provider";
import { useQueueOwner } from "@/components/pwa/sync-manager";
import { EmptyState } from "@/components/brand/empty-state";
import { ExportButtons } from "@/components/dashboard/export-buttons";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { DataBoundary } from "@/components/ui/data-boundary";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { httpClient, type ApiSuccess } from "@/lib/http-client";
import { formatDate, formatMoney } from "@/lib/cycles/format";
import type { Cycle } from "@/lib/cycles/types";
import { fishQueryKey, fishStockApi } from "@/lib/inventory/api";
import { isConsumo } from "@/lib/offline/db";
import { useOwnerQueue } from "@/lib/offline/queue";
import { FinancialSnapshot } from "../close-cycle-dialog";
import { ConsumptionDialog } from "./consumption-dialog";
import { MortalityForm } from "./mortality-form";

/** Cycle detail: live fish stock (HU-36), mortality (HU-37), consumptions. */
export default function CycleDetailPage() {
  const { id } = useParams<{ id: string }>();

  const cycle = useQuery({
    queryKey: ["cycles", id],
    queryFn: () =>
      httpClient
        .get<ApiSuccess<Cycle>>(`/cycles/${id}`)
        .then(({ data }) => data.data),
  });
  const stock = useQuery({
    queryKey: [...fishQueryKey(id), "stock"],
    queryFn: () => fishStockApi.forCycle(id),
  });
  const losses = useQuery({
    queryKey: [...fishQueryKey(id), "losses"],
    queryFn: () => fishStockApi.losses(id),
  });
  const consumptions = useQuery({
    queryKey: [...fishQueryKey(id), "consumptions"],
    queryFn: () => fishStockApi.consumptions(id),
  });

  const active = cycle.data?.status === "ACTIVO";
  const [consuming, setConsuming] = useState(false);
  // Consumptions registered offline for this cycle, not yet on the server.
  const queued = (useOwnerQueue(useQueueOwner()) ?? [])
    .filter(isConsumo)
    .filter((item) => item.cycleId === id);
  // Reports are financial: same rule as the dashboard (HU-08).
  const { membership } = useAuth();
  const canExport =
    membership?.role === "ADMIN" || (membership?.puedeVerDashboard ?? false);

  return (
    <div className="space-y-6">
      <Button variant="ghost" size="sm" render={<Link href="/cycles" />}>
        <ArrowLeft data-icon="inline-start" />
        Ciclos
      </Button>

      <DataBoundary
        isLoading={cycle.isLoading}
        error={cycle.error}
        onRetry={() => void cycle.refetch()}
      >
        {cycle.data ? (
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-xl font-semibold text-primary">
              {cycle.data.name}
            </h1>
            <Badge variant={active ? "default" : "secondary"}>
              {active ? "Activo" : "Cerrado"}
            </Badge>
            <span className="text-sm text-muted-foreground">
              {cycle.data.farmName} · sembrado el{" "}
              {formatDate(cycle.data.fechaSiembra)}
              {cycle.data.fechaCosecha
                ? ` · cosechado el ${formatDate(cycle.data.fechaCosecha)}`
                : ""}
            </span>
            {canExport ? (
              <div className="ml-auto">
                <ExportButtons cycleId={id} cycleName={cycle.data.name} />
              </div>
            ) : null}
          </div>
        ) : null}
      </DataBoundary>

      {cycle.data && !active ? (
        <Card>
          <CardHeader>
            <CardTitle>Resultado del ciclo</CardTitle>
            <CardDescription>
              Calculado al cerrar el ciclo, el{" "}
              {formatDate(cycle.data.fechaCosecha)}.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <FinancialSnapshot cycle={cycle.data} />
          </CardContent>
        </Card>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-[1fr_22rem]">
        <Card>
          <CardHeader>
            <CardTitle>Existencias de peces</CardTitle>
            <CardDescription>
              Aumentan con la compra de alevinos y bajan con ventas y pérdidas.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <DataBoundary
              isLoading={stock.isLoading}
              error={stock.error}
              onRetry={() => void stock.refetch()}
            >
              {stock.data?.existencias.length === 0 ? (
                <EmptyState
                  title="Aún no hay peces registrados"
                  description="Las existencias aparecen al registrar la compra de alevinos del ciclo, en el módulo de transacciones."
                />
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Especie</TableHead>
                      <TableHead className="text-right">
                        Peces actuales
                      </TableHead>
                      <TableHead className="text-right">Pérdidas</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {stock.data?.existencias.map((line) => (
                      <TableRow key={line.especieId}>
                        <TableCell className="font-medium">
                          <span className="inline-flex items-center gap-2">
                            <Fish className="size-4 text-primary" aria-hidden />
                            {line.especieNombre}
                          </span>
                        </TableCell>
                        <TableCell className="text-right text-base font-semibold tabular-nums">
                          {line.cantidadActual.toLocaleString("es-CO")}
                        </TableCell>
                        <TableCell className="text-right tabular-nums text-muted-foreground">
                          {line.perdidasTotales.toLocaleString("es-CO")}
                        </TableCell>
                      </TableRow>
                    ))}
                    <TableRow>
                      <TableCell className="font-medium">Total</TableCell>
                      <TableCell className="text-right font-semibold tabular-nums">
                        {stock.data?.total.toLocaleString("es-CO")}
                      </TableCell>
                      <TableCell />
                    </TableRow>
                  </TableBody>
                </Table>
              )}
            </DataBoundary>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Registrar mortalidad</CardTitle>
            <CardDescription>
              No afecta el dinero del ciclo; solo descuenta peces.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {!active ? (
              <Alert>
                <AlertDescription>
                  El ciclo está cerrado; no admite nuevos registros.
                </AlertDescription>
              </Alert>
            ) : stock.data && stock.data.existencias.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                Disponible cuando el ciclo tenga peces registrados.
              </p>
            ) : stock.data && cycle.data ? (
              <MortalityForm
                cycleId={id}
                fechaSiembra={cycle.data.fechaSiembra}
                existencias={stock.data.existencias}
              />
            ) : null}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Historial de pérdidas</CardTitle>
        </CardHeader>
        <CardContent>
          <DataBoundary
            isLoading={losses.isLoading}
            error={losses.error}
            onRetry={() => void losses.refetch()}
          >
            {losses.data?.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                Sin pérdidas registradas.
              </p>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Fecha</TableHead>
                    <TableHead>Especie</TableHead>
                    <TableHead className="text-right">Peces</TableHead>
                    <TableHead>Motivo</TableHead>
                    <TableHead>Registró</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {losses.data?.map((loss) => (
                    <TableRow key={loss.id}>
                      <TableCell>{formatDate(loss.fecha)}</TableCell>
                      <TableCell>{loss.especieNombre}</TableCell>
                      <TableCell className="text-right tabular-nums">
                        {loss.cantidad}
                      </TableCell>
                      <TableCell className="max-w-xs truncate">
                        {loss.motivo}
                      </TableCell>
                      <TableCell>{loss.registradoPor ?? "—"}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </DataBoundary>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Consumo de insumos</CardTitle>
          <CardDescription>
            Costeado con el precio real de cada lote, del más antiguo al más
            reciente.
          </CardDescription>
          {active && cycle.data ? (
            <CardAction>
              <Button size="sm" onClick={() => setConsuming(true)}>
                <Plus data-icon="inline-start" />
                Registrar consumo
              </Button>
            </CardAction>
          ) : null}
        </CardHeader>
        <CardContent className="space-y-4">
          {queued.length ? (
            <ul className="divide-y rounded-md border" data-testid="queued-consumos">
              {queued.map((item) => (
                <li
                  key={item.offlineUuid}
                  className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2 text-sm"
                >
                  <span>{formatDate(item.payload.fecha)}</span>
                  <span className="font-medium">
                    {item.display.insumoNombre}
                  </span>
                  <span className="tabular-nums">
                    {item.payload.cantidad.toLocaleString("es-CO")}{" "}
                    {item.display.unidad}
                  </span>
                  {item.status === "RECHAZADA" ? (
                    <span className="flex flex-wrap items-center gap-2">
                      <Badge variant="destructive">Rechazado</Badge>
                      <span className="text-destructive">
                        {item.rejectionReason}{" "}
                        <Link href="/transactions" className="underline">
                          Revisar
                        </Link>
                      </span>
                    </span>
                  ) : (
                    <Badge variant="secondary">
                      Pendiente de sincronizar
                    </Badge>
                  )}
                </li>
              ))}
            </ul>
          ) : null}
          <DataBoundary
            isLoading={consumptions.isLoading}
            error={consumptions.error}
            onRetry={() => void consumptions.refetch()}
          >
            {consumptions.data?.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                {active
                  ? "Sin consumos registrados. Registra el alimento y los químicos que usa el ciclo para que su costo sea real."
                  : "Sin consumos registrados."}
              </p>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Fecha</TableHead>
                    <TableHead>Insumo</TableHead>
                    <TableHead className="text-right">Cantidad</TableHead>
                    <TableHead className="text-right">Costo</TableHead>
                    <TableHead>Lotes</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {consumptions.data?.map((c) => (
                    <TableRow key={c.id}>
                      <TableCell>{formatDate(c.fecha)}</TableCell>
                      <TableCell>{c.insumoNombre}</TableCell>
                      <TableCell className="text-right tabular-nums">
                        {c.cantidad} {c.unidad}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {formatMoney(c.costoCalculado)}
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        {c.loteBreakdown
                          .map(
                            (d) =>
                              `${d.cantidad} × ${formatMoney(d.precioUnitario)}${d.faltante ? " (sin lote)" : ""}`,
                          )
                          .join(" + ")}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </DataBoundary>
        </CardContent>
      </Card>

      {cycle.data ? (
        <ConsumptionDialog
          open={consuming}
          onClose={() => setConsuming(false)}
          cycleId={id}
          cycleName={cycle.data.name}
          fechaSiembra={cycle.data.fechaSiembra}
        />
      ) : null}
    </div>
  );
}
