"use client";

import Link from "next/link";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ArrowDown, ArrowUp, ArrowUpDown, Plus } from "lucide-react";
import { useAuth } from "@/components/auth/auth-provider";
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
import { farmsApi } from "@/lib/companies/api";
import { cyclesApi } from "@/lib/cycles/api";
import { formatDate, formatMoney, formatPercent } from "@/lib/cycles/format";
import type {
  Cycle,
  CycleFilters,
  CycleSortField,
  CycleStatus,
} from "@/lib/cycles/types";
import { CloseCycleDialog } from "./close-cycle-dialog";
import { CYCLES_QUERY_KEY, CreateCycleDialog } from "./create-cycle-dialog";

const ALL = "ALL";

const STATUS_ITEMS = [
  { value: ALL, label: "Todos los estados" },
  { value: "ACTIVO", label: "Activos" },
  { value: "CERRADO", label: "Cerrados" },
];

const COLUMNS: { label: string; sort?: CycleSortField; align?: "right" }[] = [
  { label: "Ciclo", sort: "name" },
  { label: "Finca", sort: "farm" },
  { label: "Siembra", sort: "fechaSiembra" },
  { label: "Cosecha", sort: "fechaCosecha" },
  { label: "Estado", sort: "status" },
  { label: "Ingresos", align: "right" },
  { label: "Egresos", align: "right" },
  { label: "Utilidad", sort: "utilidadNeta", align: "right" },
  { label: "Margen", align: "right" },
];

/** Money cell: "—" while active, a "Pendiente" badge for closed-but-uncalculated. */
function Money({
  cycle,
  value,
  format,
}: {
  cycle: Cycle;
  value: number | null;
  format: (n: number) => string;
}) {
  if (value !== null) return <>{format(value)}</>;
  if (cycle.financialsPending) {
    return <Badge variant="outline">Pendiente</Badge>;
  }
  return <span className="text-muted-foreground">—</span>;
}

export default function CyclesPage() {
  const { membership } = useAuth();
  const isAdmin = membership?.role === "ADMIN";

  const [filters, setFilters] = useState<CycleFilters>({
    sortBy: "fechaSiembra",
    order: "desc",
  });
  const [createOpen, setCreateOpen] = useState(false);
  const [toClose, setToClose] = useState<Cycle | null>(null);

  const cycles = useQuery({
    queryKey: [...CYCLES_QUERY_KEY, filters],
    queryFn: () => cyclesApi.list(filters),
  });
  // Include deactivated farms so old cycles can still be filtered by them.
  const farms = useQuery({
    queryKey: ["farms", { showInactive: true }],
    queryFn: () => farmsApi.list(true),
  });

  const hasFilters = !!(
    filters.farmId ||
    filters.status ||
    filters.from ||
    filters.to
  );

  const setFilter = <K extends keyof CycleFilters>(
    key: K,
    value: CycleFilters[K] | undefined,
  ) => setFilters((current) => ({ ...current, [key]: value || undefined }));

  function toggleSort(field: CycleSortField) {
    setFilters((current) => ({
      ...current,
      sortBy: field,
      order:
        current.sortBy === field && current.order === "asc" ? "desc" : "asc",
    }));
  }

  const farmItems = [
    { value: ALL, label: "Todas las fincas" },
    ...(farms.data ?? []).map((farm) => ({
      value: farm.id,
      label: farm.isActive ? farm.name : `${farm.name} (desactivada)`,
    })),
  ];

  const newCycleButton = (
    <Button onClick={() => setCreateOpen(true)}>
      <Plus data-icon="inline-start" />
      Nuevo ciclo
    </Button>
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-primary">Ciclos</h1>
          <p className="text-sm text-muted-foreground">
            Compara los ciclos de producción de {membership?.companyName}.
          </p>
        </div>
        {newCycleButton}
      </div>

      <Card>
        <CardContent className="flex flex-wrap items-end gap-4">
          <div className="space-y-1.5">
            <Label htmlFor="filter-farm">Finca</Label>
            <Select
              value={filters.farmId ?? ALL}
              onValueChange={(value) =>
                setFilter(
                  "farmId",
                  value === ALL ? undefined : (value ?? undefined),
                )
              }
              items={farmItems}
            >
              <SelectTrigger id="filter-farm" className="w-52">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {farmItems.map((item) => (
                  <SelectItem key={item.value} value={item.value}>
                    {item.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="filter-status">Estado</Label>
            <Select
              value={filters.status ?? ALL}
              onValueChange={(value) =>
                setFilter(
                  "status",
                  value === ALL ? undefined : (value as CycleStatus),
                )
              }
              items={STATUS_ITEMS}
            >
              <SelectTrigger id="filter-status" className="w-44">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {STATUS_ITEMS.map((item) => (
                  <SelectItem key={item.value} value={item.value}>
                    {item.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="filter-from">Sembrados desde</Label>
            <Input
              id="filter-from"
              type="date"
              value={filters.from ?? ""}
              max={filters.to}
              onChange={(e) => setFilter("from", e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="filter-to">hasta</Label>
            <Input
              id="filter-to"
              type="date"
              value={filters.to ?? ""}
              min={filters.from}
              onChange={(e) => setFilter("to", e.target.value)}
            />
          </div>

          {hasFilters ? (
            <Button
              variant="ghost"
              onClick={() =>
                setFilters((current) => ({
                  sortBy: current.sortBy,
                  order: current.order,
                }))
              }
            >
              Limpiar filtros
            </Button>
          ) : null}
        </CardContent>
      </Card>

      <Card>
        <CardContent>
          <DataBoundary
            isLoading={cycles.isLoading}
            error={cycles.error}
            onRetry={() => void cycles.refetch()}
          >
            {cycles.data && cycles.data.length === 0 ? (
              <EmptyState
                title={
                  hasFilters
                    ? "Ningún ciclo coincide con los filtros"
                    : "Aún no hay ciclos"
                }
                description={
                  hasFilters
                    ? "Prueba con otro rango de fechas o quita algún filtro."
                    : "Crea el primer ciclo de producción para empezar a registrar costos e ingresos."
                }
                action={hasFilters ? undefined : newCycleButton}
              />
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    {COLUMNS.map(({ label, sort, align }) => {
                      const active = sort && filters.sortBy === sort;
                      const Icon = !active
                        ? ArrowUpDown
                        : filters.order === "asc"
                          ? ArrowUp
                          : ArrowDown;
                      return (
                        <TableHead
                          key={label}
                          className={align === "right" ? "text-right" : ""}
                          aria-sort={
                            active
                              ? filters.order === "asc"
                                ? "ascending"
                                : "descending"
                              : undefined
                          }
                        >
                          {sort ? (
                            <button
                              type="button"
                              onClick={() => toggleSort(sort)}
                              className="inline-flex items-center gap-1 font-medium hover:text-primary"
                            >
                              {label}
                              <Icon
                                className={`size-3.5 ${active ? "text-primary" : "text-muted-foreground"}`}
                                aria-hidden
                              />
                            </button>
                          ) : (
                            label
                          )}
                        </TableHead>
                      );
                    })}
                    {isAdmin ? <TableHead /> : null}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {cycles.data?.map((cycle) => (
                    <TableRow key={cycle.id}>
                      <TableCell className="font-medium">
                        <Link
                          href={`/cycles/${cycle.id}`}
                          className="text-primary hover:underline"
                        >
                          {cycle.name}
                        </Link>
                      </TableCell>
                      <TableCell>{cycle.farmName}</TableCell>
                      <TableCell>{formatDate(cycle.fechaSiembra)}</TableCell>
                      <TableCell>{formatDate(cycle.fechaCosecha)}</TableCell>
                      <TableCell>
                        <Badge
                          variant={
                            cycle.status === "ACTIVO" ? "default" : "secondary"
                          }
                        >
                          {cycle.status === "ACTIVO" ? "Activo" : "Cerrado"}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right">
                        <Money
                          cycle={cycle}
                          value={cycle.totalIngresos}
                          format={formatMoney}
                        />
                      </TableCell>
                      <TableCell className="text-right">
                        <Money
                          cycle={cycle}
                          value={cycle.totalEgresos}
                          format={formatMoney}
                        />
                      </TableCell>
                      <TableCell className="text-right">
                        <Money
                          cycle={cycle}
                          value={cycle.utilidadNeta}
                          format={formatMoney}
                        />
                      </TableCell>
                      <TableCell className="text-right">
                        <Money
                          cycle={cycle}
                          value={cycle.margen}
                          format={formatPercent}
                        />
                      </TableCell>
                      {isAdmin ? (
                        <TableCell className="text-right">
                          {cycle.status === "ACTIVO" ? (
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => setToClose(cycle)}
                            >
                              Cerrar
                            </Button>
                          ) : null}
                        </TableCell>
                      ) : null}
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </DataBoundary>
        </CardContent>
      </Card>

      <CreateCycleDialog open={createOpen} onOpenChange={setCreateOpen} />
      <CloseCycleDialog cycle={toClose} onClose={() => setToClose(null)} />
    </div>
  );
}
