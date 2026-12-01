"use client";

import { useQuery } from "@tanstack/react-query";
import { EmptyState } from "@/components/brand/empty-state";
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
  EspeciePriceHistory,
  InsumoPriceHistory,
  TipoServicioPriceHistory,
} from "@/lib/catalogs/types";
import { formatDate, formatMoney } from "@/lib/cycles/format";

interface PriceHistoryDialogProps {
  endpoint: Extract<CatalogEndpoint, "insumos" | "especies" | "tipos-servicio">;
  item: { id: string; nombre: string } | null;
  onClose: () => void;
}

/** One normalized row, whatever the source of the price. */
interface Row {
  key: string;
  fecha: string;
  proveedor: string | null;
  cantidad: string;
  total: number | null;
  unitPrice: number;
  note: string | null;
}

type History =
  InsumoPriceHistory | EspeciePriceHistory | TipoServicioPriceHistory;

const COPY: Record<
  PriceHistoryDialogProps["endpoint"],
  { unit: string; empty: string }
> = {
  insumos: {
    unit: "Precio por unidad",
    empty: "Cada compra de este insumo aparecerá aquí con su precio unitario.",
  },
  especies: {
    unit: "Precio por pez",
    empty:
      "Cada compra de alevinos de esta especie aparecerá aquí con su precio por pez.",
  },
  "tipos-servicio": {
    unit: "Precio por unidad de trabajo",
    empty:
      "Cada pago de este servicio aparecerá aquí con su precio por unidad.",
  },
};

function toRows(
  endpoint: PriceHistoryDialogProps["endpoint"],
  data: History,
): Row[] {
  if (endpoint === "insumos") {
    const h = data as InsumoPriceHistory;
    return h.entries.map((e) => ({
      key: e.loteId,
      fecha: e.fechaCompra,
      proveedor: e.proveedorNombre,
      cantidad: `${e.cantidadComprada} ${h.unidad}`,
      total: null,
      unitPrice: e.precioUnitario,
      note: null,
    }));
  }
  if (endpoint === "especies") {
    return (data as EspeciePriceHistory).entries.map((e) => ({
      key: e.transactionId,
      fecha: e.fecha,
      proveedor: e.proveedorNombre,
      cantidad: `${e.cantidadPeces} peces`,
      total: e.monto,
      unitPrice: e.precioPorPez,
      note: e.cycleName,
    }));
  }
  return (data as TipoServicioPriceHistory).entries.map((e) => ({
    key: e.transactionId,
    fecha: e.fecha,
    proveedor: e.proveedorNombre,
    cantidad: `${e.cantidad}${e.unidad ? ` ${e.unidad}` : ""}`,
    total: e.monto,
    unitPrice: e.precioPorUnidad,
    note: e.descripcion,
  }));
}

/**
 * HU-19/34/38: "ayer pagué $60.000/kg, hoy $50.000/kg". Insumos read their
 * purchase lots; especies (alevinos) and tipos de servicio read transactions.
 */
export function PriceHistoryDialog({
  endpoint,
  item,
  onClose,
}: PriceHistoryDialogProps) {
  const history = useQuery({
    queryKey: ["price-history", endpoint, item?.id],
    queryFn: () => catalogApi(endpoint).priceHistory<History>(item!.id),
    enabled: item !== null,
  });
  const rows = history.data ? toRows(endpoint, history.data) : [];
  const showTotal = endpoint !== "insumos";

  return (
    <Dialog open={item !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>Historial de precios · {item?.nombre}</DialogTitle>
          <DialogDescription>
            Compara cuánto pagaste cada vez y a quién, de lo más antiguo a lo
            más reciente.
          </DialogDescription>
        </DialogHeader>
        <DataBoundary
          isLoading={history.isLoading}
          error={history.error}
          onRetry={() => void history.refetch()}
        >
          {history.data && rows.length === 0 ? (
            <EmptyState
              title="Sin registros todavía"
              description={COPY[endpoint].empty}
            />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Fecha</TableHead>
                  <TableHead>Proveedor</TableHead>
                  <TableHead className="text-right">Cantidad</TableHead>
                  {showTotal ? (
                    <TableHead className="text-right">Total</TableHead>
                  ) : null}
                  <TableHead className="text-right">
                    {COPY[endpoint].unit}
                  </TableHead>
                  {showTotal ? <TableHead>Nota</TableHead> : null}
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((row) => (
                  <TableRow key={row.key}>
                    <TableCell className="whitespace-nowrap">
                      {formatDate(row.fecha)}
                    </TableCell>
                    <TableCell>{row.proveedor ?? "—"}</TableCell>
                    <TableCell className="text-right tabular-nums">
                      {row.cantidad}
                    </TableCell>
                    {showTotal ? (
                      <TableCell className="text-right tabular-nums">
                        {row.total === null ? "—" : formatMoney(row.total)}
                      </TableCell>
                    ) : null}
                    <TableCell className="text-right font-medium tabular-nums">
                      {formatMoney(row.unitPrice)}
                    </TableCell>
                    {showTotal ? (
                      <TableCell className="max-w-xs truncate text-muted-foreground">
                        {row.note ?? "—"}
                      </TableCell>
                    ) : null}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </DataBoundary>
      </DialogContent>
    </Dialog>
  );
}
