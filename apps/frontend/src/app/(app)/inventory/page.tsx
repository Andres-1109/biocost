"use client";

import Link from "next/link";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  AlertTriangle,
  History,
  ListOrdered,
  SlidersHorizontal,
} from "lucide-react";
import { useAuth } from "@/components/auth/auth-provider";
import { EmptyState } from "@/components/brand/empty-state";
import { PriceHistoryDialog } from "@/components/catalogs/price-history-dialog";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { DataBoundary } from "@/components/ui/data-boundary";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { CATEGORIA_INSUMO_LABEL } from "@/lib/catalogs/types";
import { INVENTORY_QUERY_KEY, inventoryApi } from "@/lib/inventory/api";
import type { InventoryLevel } from "@/lib/inventory/types";
import { AdjustDialog } from "./adjust-dialog";
import { MovementsDialog } from "./movements-dialog";

export default function InventoryPage() {
  const { membership } = useAuth();
  const isAdmin = membership?.role === "ADMIN";

  const [onlyLow, setOnlyLow] = useState(false);
  const [adjusting, setAdjusting] = useState<InventoryLevel | null>(null);
  const [viewing, setViewing] = useState<InventoryLevel | null>(null);
  const [prices, setPrices] = useState<InventoryLevel | null>(null);

  const levels = useQuery({
    queryKey: [...INVENTORY_QUERY_KEY, { onlyLow }],
    queryFn: () => inventoryApi.levels(onlyLow),
  });
  // Count of alerts regardless of the filter, for the banner.
  const lowCount = useQuery({
    queryKey: [...INVENTORY_QUERY_KEY, { onlyLow: true }],
    queryFn: () => inventoryApi.levels(true),
    select: (rows) => rows.length,
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-primary">Inventario</h1>
          <p className="text-sm text-muted-foreground">
            Stock de alimento y químicos de {membership?.companyName}. Las
            compras lo aumentan y los consumos de cada ciclo lo descuentan
            (primero lo más antiguo).
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Switch
            id="only-low"
            checked={onlyLow}
            onCheckedChange={setOnlyLow}
          />
          <Label htmlFor="only-low">Solo stock bajo</Label>
        </div>
      </div>

      {lowCount.data ? (
        <Alert variant="destructive">
          <AlertTriangle />
          <AlertTitle>
            {lowCount.data === 1
              ? "1 insumo con stock bajo"
              : `${lowCount.data} insumos con stock bajo`}
          </AlertTitle>
          <AlertDescription>
            Están por debajo del umbral de alerta definido en el catálogo.
          </AlertDescription>
        </Alert>
      ) : null}

      <Card>
        <CardContent>
          <DataBoundary
            isLoading={levels.isLoading}
            error={levels.error}
            onRetry={() => void levels.refetch()}
          >
            {levels.data?.length === 0 ? (
              <EmptyState
                title={
                  onlyLow
                    ? "Ningún insumo con stock bajo"
                    : "Aún no hay insumos"
                }
                description={
                  onlyLow
                    ? "Todo está por encima de su umbral de alerta."
                    : "Crea tus insumos en Catálogos; el stock llegará con las compras."
                }
                action={
                  onlyLow ? undefined : (
                    <Button render={<Link href="/catalogs" />}>
                      Ir a Catálogos
                    </Button>
                  )
                }
              />
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Insumo</TableHead>
                    <TableHead>Categoría</TableHead>
                    <TableHead className="text-right">Stock</TableHead>
                    <TableHead className="text-right">Alerta bajo</TableHead>
                    <TableHead />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {levels.data?.map((level) => (
                    <TableRow key={level.insumoId}>
                      <TableCell className="font-medium">
                        {level.nombre}
                      </TableCell>
                      <TableCell>
                        {CATEGORIA_INSUMO_LABEL[level.categoriaPadre]}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        <span className="inline-flex items-center gap-2">
                          {level.bajoStock ? (
                            <Badge variant="destructive">
                              <AlertTriangle />
                              Stock bajo
                            </Badge>
                          ) : null}
                          <span
                            className={
                              level.stock < 0 ? "text-destructive" : undefined
                            }
                          >
                            {level.stock} {level.unidadMedidaDefault}
                          </span>
                        </span>
                      </TableCell>
                      <TableCell className="text-right tabular-nums text-muted-foreground">
                        {level.umbralAlerta === null
                          ? "—"
                          : `${level.umbralAlerta} ${level.unidadMedidaDefault}`}
                      </TableCell>
                      <TableCell className="space-x-1 text-right whitespace-nowrap">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => setViewing(level)}
                        >
                          <ListOrdered data-icon="inline-start" />
                          Movimientos
                        </Button>
                        {isAdmin ? (
                          <>
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => setPrices(level)}
                            >
                              <History data-icon="inline-start" />
                              Precios
                            </Button>
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => setAdjusting(level)}
                            >
                              <SlidersHorizontal data-icon="inline-start" />
                              Ajustar
                            </Button>
                          </>
                        ) : null}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </DataBoundary>
        </CardContent>
      </Card>

      <AdjustDialog level={adjusting} onClose={() => setAdjusting(null)} />
      <MovementsDialog level={viewing} onClose={() => setViewing(null)} />
      <PriceHistoryDialog
        endpoint="insumos"
        item={prices ? { id: prices.insumoId, nombre: prices.nombre } : null}
        onClose={() => setPrices(null)}
      />
    </div>
  );
}
