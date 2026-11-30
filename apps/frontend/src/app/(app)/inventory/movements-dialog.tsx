"use client";

import { useQuery } from "@tanstack/react-query";
import { ArrowDownLeft, ArrowUpRight, SlidersHorizontal } from "lucide-react";
import { EmptyState } from "@/components/brand/empty-state";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { DataBoundary } from "@/components/ui/data-boundary";
import { formatDate, formatMoney } from "@/lib/cycles/format";
import { inventoryApi } from "@/lib/inventory/api";
import type { InventoryLevel, MovementType } from "@/lib/inventory/types";
import { cn } from "@/lib/utils";

/**
 * Each movement type has its own icon, color and label, so a manual
 * adjustment can never be mistaken for a purchase or a consumption (HU-21).
 */
const STYLE: Record<
  MovementType,
  { label: string; icon: typeof ArrowUpRight; className: string }
> = {
  COMPRA: {
    label: "Compra",
    icon: ArrowDownLeft,
    className: "border-emerald-300 bg-emerald-50 text-emerald-800",
  },
  CONSUMO: {
    label: "Consumo",
    icon: ArrowUpRight,
    className: "border-sign-blue/40 bg-bubble text-primary",
  },
  AJUSTE: {
    label: "Ajuste manual",
    icon: SlidersHorizontal,
    className: "border-amber-300 bg-amber-50 text-amber-900 border-dashed",
  },
};

export function MovementsDialog({
  level,
  onClose,
}: {
  level: InventoryLevel | null;
  onClose: () => void;
}) {
  const movements = useQuery({
    queryKey: ["inventory", "movements", level?.insumoId],
    queryFn: () => inventoryApi.movements(level!.insumoId),
    enabled: level !== null,
  });

  return (
    <Dialog open={level !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Movimientos · {level?.nombre}</DialogTitle>
          <DialogDescription>
            Compras y consumos mueven el inventario con su costo; los ajustes
            manuales solo corrigen el conteo.
          </DialogDescription>
        </DialogHeader>
        <DataBoundary
          isLoading={movements.isLoading}
          error={movements.error}
          onRetry={() => void movements.refetch()}
        >
          {movements.data?.length === 0 ? (
            <EmptyState
              title="Sin movimientos"
              description="Las compras, consumos y ajustes de este insumo aparecerán aquí."
            />
          ) : (
            <ul className="max-h-[60vh] space-y-2 overflow-y-auto pr-1">
              {movements.data?.map((m) => {
                const style = STYLE[m.tipo];
                const Icon = style.icon;
                return (
                  <li
                    key={`${m.tipo}-${m.id}`}
                    data-tipo={m.tipo}
                    className={cn(
                      "flex items-start gap-3 rounded-lg border p-3 text-sm",
                      style.className,
                    )}
                  >
                    <Icon className="mt-0.5 size-4 shrink-0" aria-hidden />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <span className="font-medium">{style.label}</span>
                        <span className="font-semibold tabular-nums">
                          {m.cantidad > 0 ? "+" : ""}
                          {m.cantidad} {level?.unidadMedidaDefault}
                        </span>
                      </div>
                      <p className="truncate">{m.detalle}</p>
                      <p className="text-xs opacity-80">
                        {formatDate(m.fecha)}
                        {m.registradoPor ? ` · ${m.registradoPor}` : ""}
                        {m.precioUnitario !== null
                          ? ` · ${formatMoney(m.precioUnitario)} / ${level?.unidadMedidaDefault}`
                          : ""}
                        {m.costo !== null
                          ? ` · costo ${formatMoney(m.costo)}`
                          : ""}
                      </p>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </DataBoundary>
      </DialogContent>
    </Dialog>
  );
}
