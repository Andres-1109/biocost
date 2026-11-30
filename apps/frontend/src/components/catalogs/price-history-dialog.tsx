"use client";

import { useQuery } from "@tanstack/react-query";
import { LineChart } from "lucide-react";
import { EmptyState } from "@/components/brand/empty-state";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { DataBoundary } from "@/components/ui/data-boundary";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { catalogApi } from "@/lib/catalogs/api";
import type {
  CatalogEndpoint,
  InsumoPriceHistory,
  PriceHistoryPending,
} from "@/lib/catalogs/types";
import { formatDate, formatMoney } from "@/lib/cycles/format";

interface PriceHistoryDialogProps {
  endpoint: CatalogEndpoint;
  item: { id: string; nombre: string } | null;
  onClose: () => void;
}

/**
 * HU-19/34/38. Insumos show their purchase lots; especies and tipos de
 * servicio read from transactions, so until those exist the server answers
 * "not available yet" and this dialog says so plainly.
 */
export function PriceHistoryDialog({
  endpoint,
  item,
  onClose,
}: PriceHistoryDialogProps) {
  const history = useQuery({
    queryKey: ["price-history", endpoint, item?.id],
    queryFn: () =>
      catalogApi(endpoint).priceHistory<
        InsumoPriceHistory | PriceHistoryPending
      >(item!.id),
    enabled: item !== null,
  });

  return (
    <Dialog open={item !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Historial de precios · {item?.nombre}</DialogTitle>
          <DialogDescription>
            Compara cuánto pagaste en cada compra y a qué proveedor.
          </DialogDescription>
        </DialogHeader>
        <DataBoundary
          isLoading={history.isLoading}
          error={history.error}
          onRetry={() => void history.refetch()}
        >
          {history.data && !history.data.available ? (
            <Alert>
              <LineChart />
              <AlertTitle>Aún no disponible</AlertTitle>
              <AlertDescription>{history.data.reason}</AlertDescription>
            </Alert>
          ) : history.data?.available && history.data.entries.length === 0 ? (
            <EmptyState
              title="Sin compras registradas"
              description="Cada compra de este insumo aparecerá aquí con su precio unitario."
            />
          ) : history.data?.available ? (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Fecha de compra</TableHead>
                  <TableHead>Proveedor</TableHead>
                  <TableHead className="text-right">Cantidad</TableHead>
                  <TableHead className="text-right">
                    Precio / {history.data.unidad}
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {history.data.entries.map((entry) => (
                  <TableRow key={entry.loteId}>
                    <TableCell>{formatDate(entry.fechaCompra)}</TableCell>
                    <TableCell>{entry.proveedorNombre}</TableCell>
                    <TableCell className="text-right tabular-nums">
                      {entry.cantidadComprada}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {formatMoney(entry.precioUnitario)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          ) : null}
        </DataBoundary>
      </DialogContent>
    </Dialog>
  );
}
