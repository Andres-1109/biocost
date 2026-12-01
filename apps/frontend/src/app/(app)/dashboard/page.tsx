"use client";

import Link from "next/link";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Lock } from "lucide-react";
import { useAuth } from "@/components/auth/auth-provider";
import { BubbleBackground } from "@/components/brand/bubble-background";
import { EmptyState } from "@/components/brand/empty-state";
import {
  ExpenseDistributionChart,
  IncomeExpenseChart,
  ProfitTrendChart,
} from "@/components/dashboard/charts";
import { ExportButtons } from "@/components/dashboard/export-buttons";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { DataBoundary } from "@/components/ui/data-boundary";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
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
import { formatMoney, formatPercent } from "@/lib/cycles/format";
import { dashboardApi } from "@/lib/dashboard/api";
import type { DashboardFilters, DashboardKpis } from "@/lib/dashboard/types";

const SCOPE_ACTIVE = "scope:ACTIVOS";
const SCOPE_ALL = "scope:TODOS";

function Kpi({
  label,
  value,
  hint,
  tone,
}: {
  label: string;
  value: string;
  hint?: string;
  tone?: "good" | "bad";
}) {
  return (
    <Card size="sm">
      <CardContent className="space-y-1">
        <p className="text-sm text-muted-foreground">{label}</p>
        <p
          className={`text-2xl font-semibold tabular-nums ${
            tone === "bad"
              ? "text-destructive"
              : tone === "good"
                ? "text-emerald-700"
                : ""
          }`}
        >
          {value}
        </p>
        {hint ? <p className="text-xs text-muted-foreground">{hint}</p> : null}
      </CardContent>
    </Card>
  );
}

function KpiGrid({ k }: { k: DashboardKpis }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      <Kpi
        label="Utilidad neta"
        value={formatMoney(k.utilidadNeta)}
        tone={k.utilidadNeta < 0 ? "bad" : "good"}
        hint="Ingresos menos egresos"
      />
      <Kpi
        label="Margen"
        value={k.margen === null ? "—" : formatPercent(k.margen)}
        tone={k.margen === null ? undefined : k.margen < 0 ? "bad" : "good"}
        hint={
          k.margen === null
            ? "Sin ingresos en el periodo"
            : "Utilidad sobre ingresos"
        }
      />
      <Kpi
        label="Costo por kg"
        value={k.costoPorKg === null ? "—" : formatMoney(k.costoPorKg)}
        hint={
          k.costoPorKg === null
            ? "Sin ventas cobradas por kilo"
            : `Egresos sobre ${k.kgVendidos.toLocaleString("es-CO")} kg vendidos`
        }
      />
      <Kpi
        label="Ingresos acumulados"
        value={formatMoney(k.ingresos)}
        hint={`${k.pecesVendidos.toLocaleString("es-CO")} peces vendidos`}
      />
      <Kpi
        label="Egresos acumulados"
        value={formatMoney(k.egresos)}
        hint={`Gastos ${formatMoney(k.egresosDirectos)} + insumos consumidos ${formatMoney(k.costoConsumoInsumos)}`}
      />
      <Kpi
        label="Costo de insumos (FIFO)"
        value={formatMoney(k.costoConsumoInsumos)}
        hint="Alimento y químicos consumidos, al precio real de cada lote"
      />
    </div>
  );
}

export default function DashboardPage() {
  const { membership } = useAuth();
  const canSee =
    membership?.role === "ADMIN" || (membership?.puedeVerDashboard ?? false);

  const [selection, setSelection] = useState(SCOPE_ACTIVE);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");

  const filters: DashboardFilters = {
    ...(selection.startsWith("scope:")
      ? { scope: selection.slice(6) as DashboardFilters["scope"] }
      : { cycleId: selection }),
    from: from || undefined,
    to: to || undefined,
  };

  const cycles = useQuery({
    queryKey: ["cycles", { sortBy: "fechaSiembra", order: "desc" }],
    queryFn: () => cyclesApi.list({ sortBy: "fechaSiembra", order: "desc" }),
    enabled: canSee,
  });
  const dashboard = useQuery({
    queryKey: ["dashboard", filters],
    queryFn: () => dashboardApi.kpis(filters),
    enabled: canSee,
  });

  if (!canSee) {
    return (
      <div className="space-y-6">
        <h1 className="text-xl font-semibold text-primary">Dashboard</h1>
        <Alert>
          <Lock />
          <AlertTitle>No tienes acceso al dashboard</AlertTitle>
          <AlertDescription>
            Un administrador puede habilitarlo desde la pantalla de operadores.
            Mientras tanto puedes registrar transacciones.
          </AlertDescription>
        </Alert>
        <Button render={<Link href="/transactions" />}>
          Ir a transacciones
        </Button>
      </div>
    );
  }

  const selectedCycle = cycles.data?.find((c) => c.id === filters.cycleId);
  const items = [
    { value: SCOPE_ACTIVE, label: "Ciclos activos (consolidado)" },
    { value: SCOPE_ALL, label: "Todos los ciclos (consolidado)" },
    ...(cycles.data ?? []).map((c) => ({
      value: c.id,
      label: `${c.name} · ${c.farmName}${c.status === "CERRADO" ? " (cerrado)" : ""}`,
    })),
  ];
  const data = dashboard.data;
  const hasData =
    !!data && (data.kpis.ingresos !== 0 || data.kpis.egresos !== 0);

  return (
    <div className="space-y-6">
      {/* Brand moment: a calm header with the rising bubbles. */}
      <div className="relative overflow-hidden rounded-xl bg-linear-to-r from-bubble to-white px-5 py-6">
        <BubbleBackground />
        <div className="relative flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-xl font-semibold text-primary">Dashboard</h1>
            <p className="text-sm text-muted-foreground">
              Resultados de {membership?.companyName}: los egresos suman los
              gastos de cada ciclo y el costo real de lo que consumió.
            </p>
          </div>
          {selectedCycle ? (
            <ExportButtons
              cycleId={selectedCycle.id}
              cycleName={selectedCycle.name}
            />
          ) : null}
        </div>
      </div>

      {/* One row of filters drives every KPI and chart below. */}
      <Card>
        <CardContent className="flex flex-wrap items-end gap-4">
          <div className="space-y-1.5">
            <Label htmlFor="dash-scope">Ver</Label>
            <Select
              value={selection}
              onValueChange={(v) => setSelection(v ?? SCOPE_ACTIVE)}
              items={items}
            >
              <SelectTrigger id="dash-scope" className="w-72">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  <SelectLabel>Consolidado</SelectLabel>
                  {items.slice(0, 2).map((i) => (
                    <SelectItem key={i.value} value={i.value}>
                      {i.label}
                    </SelectItem>
                  ))}
                </SelectGroup>
                {items.length > 2 ? (
                  <SelectGroup>
                    <SelectLabel>Un ciclo</SelectLabel>
                    {items.slice(2).map((i) => (
                      <SelectItem key={i.value} value={i.value}>
                        {i.label}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                ) : null}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="dash-from">Desde</Label>
            <Input
              id="dash-from"
              type="date"
              value={from}
              max={to || undefined}
              onChange={(e) => setFrom(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="dash-to">Hasta</Label>
            <Input
              id="dash-to"
              type="date"
              value={to}
              min={from || undefined}
              onChange={(e) => setTo(e.target.value)}
            />
          </div>
          {from || to || selection !== SCOPE_ACTIVE ? (
            <Button
              variant="ghost"
              onClick={() => {
                setSelection(SCOPE_ACTIVE);
                setFrom("");
                setTo("");
              }}
            >
              Limpiar filtros
            </Button>
          ) : null}
          {!selectedCycle ? (
            <p className="text-xs text-muted-foreground">
              Elige un ciclo para exportar su informe en PDF o Excel.
            </p>
          ) : null}
        </CardContent>
      </Card>

      <DataBoundary
        isLoading={dashboard.isLoading}
        error={dashboard.error}
        onRetry={() => void dashboard.refetch()}
      >
        {data ? (
          <div className="space-y-6">
            <KpiGrid k={data.kpis} />

            {!hasData ? (
              <Card>
                <CardContent>
                  <EmptyState
                    title="Sin movimientos en este periodo"
                    description={
                      data.alcance.ciclos === 0
                        ? "No hay ciclos en este alcance. Crea un ciclo o elige «Todos los ciclos»."
                        : "Registra transacciones o consumos para ver los gráficos."
                    }
                  />
                </CardContent>
              </Card>
            ) : (
              <>
                <div className="grid gap-6 lg:grid-cols-2">
                  <Card>
                    <CardHeader>
                      <CardTitle>Ingresos vs egresos por mes</CardTitle>
                    </CardHeader>
                    <CardContent>
                      <IncomeExpenseChart data={data.porMes} />
                    </CardContent>
                  </Card>
                  <Card>
                    <CardHeader>
                      <CardTitle>Evolución de la utilidad</CardTitle>
                      <CardDescription>
                        Utilidad acumulada al cierre de cada mes
                      </CardDescription>
                    </CardHeader>
                    <CardContent>
                      <ProfitTrendChart data={data.porMes} />
                    </CardContent>
                  </Card>
                </div>
                <Card>
                  <CardHeader>
                    <CardTitle>Distribución de egresos por categoría</CardTitle>
                  </CardHeader>
                  <CardContent>
                    {data.egresosPorCategoria.length ? (
                      <ExpenseDistributionChart
                        data={data.egresosPorCategoria}
                      />
                    ) : (
                      <p className="text-sm text-muted-foreground">
                        Sin egresos en el periodo.
                      </p>
                    )}
                  </CardContent>
                </Card>
              </>
            )}

            <Card>
              <CardHeader>
                <CardTitle>Costo total por ciclo</CardTitle>
              </CardHeader>
              <CardContent>
                {data.porCiclo.length === 0 ? (
                  <p className="text-sm text-muted-foreground">
                    No hay ciclos en este alcance.
                  </p>
                ) : (
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Ciclo</TableHead>
                        <TableHead>Finca</TableHead>
                        <TableHead className="text-right">Ingresos</TableHead>
                        <TableHead className="text-right">
                          Costo total
                        </TableHead>
                        <TableHead className="text-right">Utilidad</TableHead>
                        <TableHead className="text-right">Margen</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {data.porCiclo.map((c) => (
                        <TableRow key={c.cycleId}>
                          <TableCell className="font-medium">
                            <Link
                              href={`/cycles/${c.cycleId}`}
                              className="text-primary hover:underline"
                            >
                              {c.name}
                            </Link>{" "}
                            {c.status === "CERRADO" ? (
                              <Badge variant="secondary">Cerrado</Badge>
                            ) : null}
                          </TableCell>
                          <TableCell>{c.farmName}</TableCell>
                          <TableCell className="text-right tabular-nums">
                            {formatMoney(c.ingresos)}
                          </TableCell>
                          <TableCell className="text-right tabular-nums">
                            {formatMoney(c.egresos)}
                          </TableCell>
                          <TableCell
                            className={`text-right tabular-nums ${c.utilidad < 0 ? "text-destructive" : ""}`}
                          >
                            {formatMoney(c.utilidad)}
                          </TableCell>
                          <TableCell className="text-right tabular-nums">
                            {c.margen === null ? "—" : formatPercent(c.margen)}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                )}
              </CardContent>
            </Card>
          </div>
        ) : null}
      </DataBoundary>
    </div>
  );
}
