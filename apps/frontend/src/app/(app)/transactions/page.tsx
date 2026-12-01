"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FileText, Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/components/auth/auth-provider";
import { EmptyState } from "@/components/brand/empty-state";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { DataBoundary } from "@/components/ui/data-boundary";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { cyclesApi } from "@/lib/cycles/api";
import { formatDate, formatMoney } from "@/lib/cycles/format";
import { getErrorMessage } from "@/lib/http-client";
import { INVENTORY_QUERY_KEY } from "@/lib/inventory/api";
import {
  TRANSACTIONS_QUERY_KEY,
  transactionsApi,
} from "@/lib/transactions/api";
import { CATEGORIES } from "@/lib/transactions/categories";
import type {
  Transaction,
  TransactionCategory,
  TransactionFilters,
  TransactionType,
} from "@/lib/transactions/types";
import { useConnectivity } from "@/lib/offline/connectivity";
import { OfflineQueue } from "./offline-queue";
import { OfflineRejectionsAdmin } from "./offline-rejections-admin";
import { TransactionForm } from "./transaction-form";

const ALL = "ALL";
const PAGE = 50;

const TYPE_ITEMS = [
  { value: ALL, label: "Ingresos y egresos" },
  { value: "INGRESO", label: "Ingresos" },
  { value: "EGRESO", label: "Egresos" },
];
const CATEGORY_ITEMS = [
  { value: ALL, label: "Todas las categorías" },
  ...Object.entries(CATEGORIES).map(([value, c]) => ({
    value,
    label: c.label,
  })),
];

/** What the transaction is about, in one line. */
function detail(t: Transaction): string {
  const parts: string[] = [];
  if (t.insumo)
    parts.push(`${t.insumo.nombre} · ${t.cantidad} ${t.unidad ?? ""}`.trim());
  if (t.tipoServicio) parts.push(`${t.tipoServicio.nombre} × ${t.cantidad}`);
  if (t.especie) parts.push(`${t.especie.nombre} · ${t.cantidadPeces} peces`);
  if (t.proveedor) parts.push(t.proveedor.nombre);
  if (!parts.length && t.descripcion) parts.push(t.descripcion);
  return parts.join(" — ");
}

export default function TransactionsPage() {
  const { membership } = useAuth();
  const isAdmin = membership?.role === "ADMIN";
  const queryClient = useQueryClient();
  // Offline only creating is allowed (Section 7): no edit/delete.
  const { offline } = useConnectivity();

  const [filters, setFilters] = useState<TransactionFilters>({
    limit: PAGE,
    offset: 0,
  });
  const [form, setForm] = useState<{ transaction: Transaction | null } | null>(
    null,
  );
  const [toDelete, setToDelete] = useState<Transaction | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const list = useQuery({
    queryKey: [...TRANSACTIONS_QUERY_KEY, filters],
    queryFn: () => transactionsApi.list(filters),
  });
  const cycles = useQuery({
    queryKey: ["cycles", { sortBy: "fechaSiembra", order: "desc" }],
    queryFn: () => cyclesApi.list({ sortBy: "fechaSiembra", order: "desc" }),
  });
  const cycleItems = [
    { value: ALL, label: "Todos los ciclos" },
    ...(cycles.data ?? []).map((c) => ({ value: c.id, label: c.name })),
  ];

  const setFilter = <K extends keyof TransactionFilters>(
    key: K,
    value: TransactionFilters[K] | undefined,
  ) => setFilters((f) => ({ ...f, [key]: value || undefined, offset: 0 }));
  const hasFilters = !!(
    filters.from ||
    filters.to ||
    filters.cycleId ||
    filters.categoria ||
    filters.type
  );

  const remove = useMutation({
    mutationFn: (t: Transaction) => transactionsApi.remove(t.id),
    onSuccess: () => {
      toast.success("Transacción eliminada");
      void queryClient.invalidateQueries({ queryKey: TRANSACTIONS_QUERY_KEY });
      void queryClient.invalidateQueries({ queryKey: INVENTORY_QUERY_KEY });
      void queryClient.invalidateQueries({ queryKey: ["fish-stock"] });
      setToDelete(null);
    },
    // e.g. a purchase whose lot was already consumed: explain in place.
    onError: (e) => setDeleteError(getErrorMessage(e)),
  });

  const total = list.data?.total ?? 0;
  const newButton = (
    <Button onClick={() => setForm({ transaction: null })}>
      <Plus data-icon="inline-start" />
      Nueva transacción
    </Button>
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-primary">Transacciones</h1>
          <p className="text-sm text-muted-foreground">
            Ingresos y egresos de {membership?.companyName}. Las compras de
            alimento y químicos van al inventario, no a un ciclo.
          </p>
        </div>
        {newButton}
      </div>

      <OfflineQueue />
      {isAdmin ? <OfflineRejectionsAdmin /> : null}

      {list.data?.soloPropias ? (
        <Alert>
          <AlertTitle>Solo ves tus registros</AlertTitle>
          <AlertDescription>
            Un administrador puede darte acceso para ver todas las transacciones
            de la empresa.
          </AlertDescription>
        </Alert>
      ) : null}

      <Card>
        <CardContent className="flex flex-wrap items-end gap-4">
          <div className="space-y-1.5">
            <Label htmlFor="f-from">Desde</Label>
            <Input
              id="f-from"
              type="date"
              value={filters.from ?? ""}
              max={filters.to}
              onChange={(e) => setFilter("from", e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="f-to">Hasta</Label>
            <Input
              id="f-to"
              type="date"
              value={filters.to ?? ""}
              min={filters.from}
              onChange={(e) => setFilter("to", e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="f-cycle">Ciclo</Label>
            <Select
              value={filters.cycleId ?? ALL}
              onValueChange={(v) =>
                setFilter("cycleId", v === ALL ? undefined : (v ?? undefined))
              }
              items={cycleItems}
            >
              <SelectTrigger id="f-cycle" className="w-48">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {cycleItems.map((i) => (
                  <SelectItem key={i.value} value={i.value}>
                    {i.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="f-cat">Categoría</Label>
            <Select
              value={filters.categoria ?? ALL}
              onValueChange={(v) =>
                setFilter(
                  "categoria",
                  v === ALL ? undefined : (v as TransactionCategory),
                )
              }
              items={CATEGORY_ITEMS}
            >
              <SelectTrigger id="f-cat" className="w-52">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {CATEGORY_ITEMS.map((i) => (
                  <SelectItem key={i.value} value={i.value}>
                    {i.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="f-type">Tipo</Label>
            <Select
              value={filters.type ?? ALL}
              onValueChange={(v) =>
                setFilter(
                  "type",
                  v === ALL ? undefined : (v as TransactionType),
                )
              }
              items={TYPE_ITEMS}
            >
              <SelectTrigger id="f-type" className="w-44">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {TYPE_ITEMS.map((i) => (
                  <SelectItem key={i.value} value={i.value}>
                    {i.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          {hasFilters ? (
            <Button
              variant="ghost"
              onClick={() => setFilters({ limit: PAGE, offset: 0 })}
            >
              Limpiar filtros
            </Button>
          ) : null}
        </CardContent>
      </Card>

      <Card>
        <CardContent>
          <DataBoundary
            isLoading={list.isLoading}
            error={list.error}
            onRetry={() => void list.refetch()}
          >
            {list.data?.items.length === 0 ? (
              <EmptyState
                title={
                  hasFilters
                    ? "Ninguna transacción coincide"
                    : "Aún no hay transacciones"
                }
                description={
                  hasFilters
                    ? "Prueba con otros filtros."
                    : "Registra compras, gastos y ventas para conocer el costo real de cada ciclo."
                }
                action={hasFilters ? undefined : newButton}
              />
            ) : (
              <>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Fecha</TableHead>
                      <TableHead>Categoría</TableHead>
                      <TableHead>Detalle</TableHead>
                      <TableHead>Ciclo</TableHead>
                      <TableHead className="text-right">Monto</TableHead>
                      <TableHead>Registró</TableHead>
                      <TableHead />
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {list.data?.items.map((t) => (
                      <TableRow key={t.id}>
                        <TableCell className="whitespace-nowrap">
                          {formatDate(t.fecha)}
                        </TableCell>
                        <TableCell>
                          <span className="flex flex-col gap-1">
                            <span className="font-medium">
                              {CATEGORIES[t.categoria].label}
                            </span>
                            <Badge
                              variant={
                                t.type === "INGRESO" ? "default" : "secondary"
                              }
                              className="w-fit"
                            >
                              {t.type === "INGRESO" ? "Ingreso" : "Egreso"}
                            </Badge>
                          </span>
                        </TableCell>
                        <TableCell className="max-w-xs">
                          <span className="line-clamp-2 text-sm">
                            {detail(t)}
                          </span>
                        </TableCell>
                        <TableCell className="whitespace-nowrap">
                          {t.cycleName ?? (
                            <span className="text-muted-foreground">
                              Inventario
                            </span>
                          )}
                        </TableCell>
                        <TableCell
                          className={`text-right font-medium tabular-nums whitespace-nowrap ${t.type === "INGRESO" ? "text-emerald-700" : ""}`}
                        >
                          {t.type === "INGRESO" ? "+" : "−"}
                          {formatMoney(t.monto)}
                        </TableCell>
                        <TableCell className="whitespace-nowrap">
                          {t.registradoPor ?? "—"}
                        </TableCell>
                        <TableCell className="space-x-1 text-right whitespace-nowrap">
                          {t.facturaUrl ? (
                            <Button
                              variant="ghost"
                              size="icon-sm"
                              aria-label="Ver factura"
                              render={
                                <a
                                  href={t.facturaUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                />
                              }
                            >
                              <FileText />
                            </Button>
                          ) : null}
                          {isAdmin ? (
                            <>
                              <Button
                                variant="ghost"
                                size="icon-sm"
                                aria-label="Editar"
                                disabled={offline}
                                title={
                                  offline
                                    ? "Editar requiere conexión"
                                    : undefined
                                }
                                onClick={() => setForm({ transaction: t })}
                              >
                                <Pencil />
                              </Button>
                              <Button
                                variant="ghost"
                                size="icon-sm"
                                aria-label="Eliminar"
                                disabled={offline}
                                title={
                                  offline
                                    ? "Eliminar requiere conexión"
                                    : undefined
                                }
                                onClick={() => {
                                  setDeleteError(null);
                                  setToDelete(t);
                                }}
                              >
                                <Trash2 className="text-destructive" />
                              </Button>
                            </>
                          ) : null}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
                {total > PAGE ? (
                  <div className="mt-4 flex items-center justify-between text-sm">
                    <span className="text-muted-foreground">
                      {filters.offset + 1}–
                      {Math.min(filters.offset + PAGE, total)} de {total}
                    </span>
                    <div className="space-x-2">
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={filters.offset === 0}
                        onClick={() =>
                          setFilters((f) => ({
                            ...f,
                            offset: Math.max(0, f.offset - PAGE),
                          }))
                        }
                      >
                        Anterior
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={filters.offset + PAGE >= total}
                        onClick={() =>
                          setFilters((f) => ({ ...f, offset: f.offset + PAGE }))
                        }
                      >
                        Siguiente
                      </Button>
                    </div>
                  </div>
                ) : null}
              </>
            )}
          </DataBoundary>
        </CardContent>
      </Card>

      <Dialog
        open={form !== null}
        onOpenChange={(open) => !open && setForm(null)}
      >
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
          {form ? (
            <TransactionForm
              key={form.transaction?.id ?? "new"}
              transaction={form.transaction}
              onDone={() => setForm(null)}
            />
          ) : null}
        </DialogContent>
      </Dialog>

      <AlertDialog
        open={toDelete !== null}
        onOpenChange={(open) => !open && setToDelete(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Eliminar esta transacción?</AlertDialogTitle>
            <AlertDialogDescription>
              {toDelete
                ? `${CATEGORIES[toDelete.categoria].label} por ${formatMoney(toDelete.monto)} del ${formatDate(toDelete.fecha)}.`
                : null}{" "}
              Se revierte su efecto (stock de insumos o existencias de peces) y
              queda en el registro de auditoría.
            </AlertDialogDescription>
          </AlertDialogHeader>
          {deleteError ? (
            <Alert variant="destructive" role="alert">
              <AlertTitle>No se pudo eliminar</AlertTitle>
              <AlertDescription>{deleteError}</AlertDescription>
            </Alert>
          ) : null}
          <AlertDialogFooter>
            <AlertDialogCancel>
              {deleteError ? "Entendido" : "Cancelar"}
            </AlertDialogCancel>
            {deleteError ? null : (
              <Button
                variant="destructive"
                disabled={remove.isPending}
                onClick={() => toDelete && remove.mutate(toDelete)}
              >
                {remove.isPending ? "Eliminando…" : "Eliminar"}
              </Button>
            )}
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
