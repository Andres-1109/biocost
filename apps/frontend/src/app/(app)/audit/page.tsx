"use client";

import { Fragment, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChevronDown, ChevronRight } from "lucide-react";
import { RequireAdmin } from "@/components/auth/route-guards";
import { EmptyState } from "@/components/brand/empty-state";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { DataBoundary } from "@/components/ui/data-boundary";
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  ACTION_LABEL,
  auditApi,
  entityLabel,
  type AuditAction,
  type AuditEntry,
  type AuditFilters,
} from "@/lib/audit/api";
import { membershipsApi } from "@/lib/auth/auth-api";
import { formatMoney } from "@/lib/cycles/format";
import { CATEGORIES } from "@/lib/transactions/categories";
import type { TransactionCategory } from "@/lib/transactions/types";
import { OfflineRejectionsAdmin } from "../transactions/offline-rejections-admin";
import { ValueDiff } from "./value-diff";

const PAGE = 50;
const ALL = "__all__";

const dateTime = new Intl.DateTimeFormat("es-CO", {
  dateStyle: "medium",
  timeStyle: "medium",
  timeZone: "America/Bogota",
});

const ACTION_VARIANT: Record<
  AuditAction,
  "default" | "secondary" | "destructive" | "outline"
> = {
  CREATE: "default",
  UPDATE: "secondary",
  DELETE: "destructive",
  ADJUST: "outline",
};

/** A short, readable hint of what the entry is about. */
function summary(entry: AuditEntry): string {
  const v = entry.newValue ?? entry.previousValue ?? {};
  const categoria = v.categoria as TransactionCategory | undefined;
  if (categoria && CATEGORIES[categoria]) {
    const monto = Number(v.monto);
    return Number.isFinite(monto)
      ? `${CATEGORIES[categoria].label} · ${formatMoney(monto)}`
      : CATEGORIES[categoria].label;
  }
  if (entry.entityName === "ConsumoInventario" && v.cantidad !== undefined) {
    return `${Number(v.cantidad).toLocaleString("es-CO")} consumidos · costo ${formatMoney(Number(v.costoCalculado))}`;
  }
  const pick = ["name", "nombre", "motivo", "email"].find(
    (k) => typeof v[k] === "string",
  );
  return pick ? String(v[pick]) : `${entry.entityId.slice(0, 8)}…`;
}

function AuditTrail() {
  const [filters, setFilters] = useState<AuditFilters>({
    limit: PAGE,
    offset: 0,
  });
  const [open, setOpen] = useState<string | null>(null);
  const set = <K extends keyof AuditFilters>(
    key: K,
    value: AuditFilters[K] | undefined,
  ) => setFilters((f) => ({ ...f, [key]: value || undefined, offset: 0 }));

  const page = useQuery({
    queryKey: ["audit-log", filters],
    queryFn: () => auditApi.list(filters),
  });
  const members = useQuery({
    queryKey: ["memberships"],
    queryFn: membershipsApi.list,
  });

  const userItems = [
    { value: ALL, label: "Todos los usuarios" },
    ...(members.data ?? []).map((m) => ({ value: m.userId, label: m.name })),
  ];
  const actionItems = [
    { value: ALL, label: "Todas las acciones" },
    ...(Object.keys(ACTION_LABEL) as AuditAction[]).map((a) => ({
      value: a,
      label: ACTION_LABEL[a],
    })),
  ];
  const entityItems = [
    { value: ALL, label: "Todas las entidades" },
    ...(page.data?.entityNames ?? []).map((e) => ({
      value: e,
      label: entityLabel(e),
    })),
  ];
  const hasFilters = !!(
    filters.userId ||
    filters.action ||
    filters.entityName ||
    filters.from ||
    filters.to
  );
  const total = page.data?.total ?? 0;

  const select = (
    id: string,
    label: string,
    items: { value: string; label: string }[],
    value: string | undefined,
    onChange: (v: string | undefined) => void,
  ) => (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Select
        value={value ?? ALL}
        onValueChange={(v) => onChange(!v || v === ALL ? undefined : v)}
        items={items}
      >
        <SelectTrigger id={id} className="w-48">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {items.map((i) => (
            <SelectItem key={i.value} value={i.value}>
              {i.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );

  return (
    <div className="space-y-4">
      <Card>
        <CardContent className="flex flex-wrap items-end gap-4">
          {select("audit-user", "Usuario", userItems, filters.userId, (v) =>
            set("userId", v),
          )}
          {select("audit-action", "Acción", actionItems, filters.action, (v) =>
            set("action", v as AuditAction | undefined),
          )}
          {select(
            "audit-entity",
            "Entidad",
            entityItems,
            filters.entityName,
            (v) => set("entityName", v),
          )}
          <div className="space-y-1.5">
            <Label htmlFor="audit-from">Desde</Label>
            <Input
              id="audit-from"
              type="date"
              value={filters.from ?? ""}
              max={filters.to}
              onChange={(e) => set("from", e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="audit-to">Hasta</Label>
            <Input
              id="audit-to"
              type="date"
              value={filters.to ?? ""}
              min={filters.from}
              onChange={(e) => set("to", e.target.value)}
            />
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
            isLoading={page.isLoading}
            error={page.error}
            onRetry={() => void page.refetch()}
          >
            {page.data?.items.length === 0 ? (
              <EmptyState
                title={
                  hasFilters
                    ? "Ningún registro coincide"
                    : "Aún no hay registros"
                }
                description={
                  hasFilters
                    ? "Prueba con otros filtros."
                    : "Cada creación, cambio, eliminación y ajuste queda registrado aquí."
                }
              />
            ) : (
              <>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="w-8" />
                      <TableHead>Fecha y hora</TableHead>
                      <TableHead>Usuario</TableHead>
                      <TableHead>Acción</TableHead>
                      <TableHead>Entidad</TableHead>
                      <TableHead>Registro</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {page.data?.items.map((entry) => {
                      const expanded = open === entry.id;
                      return (
                        <Fragment key={entry.id}>
                          <TableRow
                            className="cursor-pointer"
                            data-state={expanded ? "selected" : undefined}
                            onClick={() => setOpen(expanded ? null : entry.id)}
                          >
                            <TableCell>
                              <Button
                                variant="ghost"
                                size="icon-sm"
                                aria-expanded={expanded}
                                aria-label={
                                  expanded ? "Ocultar cambios" : "Ver cambios"
                                }
                              >
                                {expanded ? <ChevronDown /> : <ChevronRight />}
                              </Button>
                            </TableCell>
                            <TableCell className="whitespace-nowrap tabular-nums">
                              {dateTime.format(new Date(entry.timestamp))}
                            </TableCell>
                            <TableCell>
                              {entry.userName ?? (
                                <span className="text-muted-foreground">
                                  Sistema
                                </span>
                              )}
                            </TableCell>
                            <TableCell>
                              <Badge variant={ACTION_VARIANT[entry.action]}>
                                {ACTION_LABEL[entry.action]}
                              </Badge>
                            </TableCell>
                            <TableCell>
                              {entityLabel(entry.entityName)}
                            </TableCell>
                            <TableCell className="max-w-xs truncate text-muted-foreground">
                              {summary(entry)}
                            </TableCell>
                          </TableRow>
                          {expanded ? (
                            <TableRow className="hover:bg-transparent">
                              <TableCell
                                colSpan={6}
                                className="whitespace-normal"
                              >
                                <ValueDiff entry={entry} />
                              </TableCell>
                            </TableRow>
                          ) : null}
                        </Fragment>
                      );
                    })}
                  </TableBody>
                </Table>
                {total > PAGE ? (
                  <div className="mt-4 flex items-center justify-between text-sm">
                    <span className="text-muted-foreground">
                      {filters.offset + 1}–
                      {Math.min(filters.offset + PAGE, total)} de {total}
                    </span>
                    <div className="flex gap-2">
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
    </div>
  );
}

/** HU-32: admin-only audit trail, plus the offline sync rejections (HU-30). */
export default function AuditPage() {
  return (
    <RequireAdmin>
      <div className="space-y-6">
        <div>
          <h1 className="text-xl font-semibold text-primary">Auditoría</h1>
          <p className="text-sm text-muted-foreground">
            Quién cambió qué y cuándo, con los valores antes y después de cada
            cambio.
          </p>
        </div>
        <Tabs defaultValue="bitacora">
          <TabsList>
            <TabsTrigger value="bitacora">Bitácora</TabsTrigger>
            <TabsTrigger value="rechazos">Rechazos sin conexión</TabsTrigger>
          </TabsList>
          <TabsContent value="bitacora" className="mt-4">
            <AuditTrail />
          </TabsContent>
          <TabsContent value="rechazos" className="mt-4">
            <OfflineRejectionsAdmin showEmpty />
          </TabsContent>
        </Tabs>
      </div>
    </RequireAdmin>
  );
}
