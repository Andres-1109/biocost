"use client";

import { useState } from "react";
import axios from "axios";
import { Controller, useForm, useWatch } from "react-hook-form";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CloudOff } from "lucide-react";
import { toast } from "sonner";
import { useQueueOwner } from "@/components/pwa/sync-manager";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { FormField } from "@/components/ui/form-field";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { formatMoney, today } from "@/lib/cycles/format";
import { getErrorMessage } from "@/lib/http-client";
import {
  fishQueryKey,
  fishStockApi,
  INVENTORY_QUERY_KEY,
  inventoryApi,
} from "@/lib/inventory/api";
import type { ConsumoResult, InventoryLevel } from "@/lib/inventory/types";
import { useConnectivity } from "@/lib/offline/connectivity";
import { enqueueConsumo } from "@/lib/offline/queue";
import { requestSync } from "@/lib/offline/sync";

const QTY = /^\d+(\.\d{1,3})?$/;
const qty = (n: number) =>
  n.toLocaleString("es-CO", { maximumFractionDigits: 3 });

interface Values {
  insumoId: string;
  cantidad: string;
  fecha: string;
}

/**
 * HU-22 from the cycle detail: an insumo the cycle used, costed FIFO by the
 * server. Offline (HU-29) it goes to the same local queue as transactions,
 * with its offlineUuid as the idempotency key (HU-30).
 */
export function ConsumptionDialog({
  open,
  onClose,
  cycleId,
  cycleName,
  fechaSiembra,
}: {
  open: boolean;
  onClose: () => void;
  cycleId: string;
  cycleName: string;
  fechaSiembra: string;
}) {
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        {/* Mounted per opening: each submission gets its own offlineUuid. */}
        {open ? (
          <ConsumptionForm
            cycleId={cycleId}
            cycleName={cycleName}
            fechaSiembra={fechaSiembra}
            onClose={onClose}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function ConsumptionForm({
  cycleId,
  cycleName,
  fechaSiembra,
  onClose,
}: {
  cycleId: string;
  cycleName: string;
  fechaSiembra: string;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const { offline } = useConnectivity();
  const owner = useQueueOwner();
  const [offlineUuid] = useState(() => crypto.randomUUID());
  const [serverError, setServerError] = useState<string | null>(null);

  // Same cache entry as the Inventario screen: available offline once seen.
  const levels = useQuery({
    queryKey: [...INVENTORY_QUERY_KEY, { onlyLow: false }],
    queryFn: () => inventoryApi.levels(false),
  });
  const insumos = (levels.data ?? []).filter((l) => l.isActive);

  const {
    register,
    control,
    handleSubmit,
    formState: { errors },
  } = useForm<Values>({
    defaultValues: { insumoId: "", cantidad: "", fecha: today() },
  });
  const insumoId = useWatch({ control, name: "insumoId" });
  const cantidad = useWatch({ control, name: "cantidad" });
  const selected = insumos.find((l) => l.insumoId === insumoId);
  const exceeds =
    selected !== undefined &&
    QTY.test(cantidad.trim()) &&
    Number(cantidad) > Math.max(selected.stock, 0);

  async function enqueue(v: Values, level: InventoryLevel) {
    await enqueueConsumo(
      owner!,
      offlineUuid,
      cycleId,
      { insumoId: v.insumoId, cantidad: Number(v.cantidad), fecha: v.fecha },
      {
        cycleName,
        insumoNombre: level.nombre,
        unidad: level.unidadMedidaDefault,
      },
    );
    return null;
  }

  const mutation = useMutation({
    mutationFn: async (v: Values): Promise<ConsumoResult | null> => {
      const level = insumos.find((l) => l.insumoId === v.insumoId)!;
      if (offline) return enqueue(v, level);
      try {
        // The key the queue would use: a lost response never draws twice.
        return await fishStockApi.consume(cycleId, {
          insumoId: v.insumoId,
          cantidad: Number(v.cantidad),
          fecha: v.fecha,
          offlineUuid,
        });
      } catch (error) {
        if (axios.isAxiosError(error) && !error.response) {
          const queued = await enqueue(v, level);
          void requestSync(owner!);
          return queued;
        }
        throw error;
      }
    },
    onSuccess: (result) => {
      if (!result) {
        toast.success("Consumo guardado sin conexión", {
          description:
            "Se sincronizará solo cuando vuelva la conexión. Lo ves en este ciclo como pendiente.",
        });
        onClose();
        return;
      }
      const { consumo, advertencias } = result;
      toast.success(
        `Consumo registrado: ${qty(consumo.cantidad)} ${consumo.unidad} de ${consumo.insumoNombre} por ${formatMoney(consumo.costoCalculado)}`,
      );
      for (const a of advertencias) {
        toast.warning(a.mensaje, { duration: 10_000 });
      }
      void queryClient.invalidateQueries({ queryKey: fishQueryKey(cycleId) });
      void queryClient.invalidateQueries({ queryKey: INVENTORY_QUERY_KEY });
      onClose();
    },
    onError: (e) => setServerError(getErrorMessage(e)),
  });

  const items = insumos.map((l) => ({
    value: l.insumoId,
    label: `${l.nombre} · ${qty(l.stock)} ${l.unidadMedidaDefault}`,
  }));

  return (
    <form
      onSubmit={handleSubmit((v) => {
        setServerError(null);
        mutation.mutate(v);
      })}
      className="space-y-4"
      noValidate
    >
      <DialogHeader>
        <DialogTitle>Registrar consumo</DialogTitle>
        <DialogDescription>
          Alimento o químico que usó «{cycleName}». Se descuenta del inventario
          y se costea con el precio real de cada lote, del más antiguo al más
          reciente.
        </DialogDescription>
      </DialogHeader>

      {offline ? (
        <Alert role="status">
          <CloudOff />
          <AlertDescription>
            Sin conexión: se guardará en este dispositivo y se sincronizará
            solo. El costo se calcula al sincronizar.
          </AlertDescription>
        </Alert>
      ) : null}

      {serverError ? (
        <Alert variant="destructive" role="alert">
          <AlertTitle>No se registró el consumo</AlertTitle>
          <AlertDescription>{serverError}</AlertDescription>
        </Alert>
      ) : null}

      {levels.isError && !levels.data ? (
        <Alert variant="destructive">
          <AlertDescription>
            No se pudo cargar el inventario.{" "}
            <button
              type="button"
              className="font-medium underline"
              onClick={() => void levels.refetch()}
            >
              Reintentar
            </button>
          </AlertDescription>
        </Alert>
      ) : levels.isSuccess && insumos.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          No hay insumos activos. Regístralos con una compra de alimento o
          químicos en Transacciones.
        </p>
      ) : null}

      <div className="space-y-1.5">
        <Label htmlFor="consumo-insumo">Insumo</Label>
        <Controller
          control={control}
          name="insumoId"
          rules={{ required: "Selecciona el insumo" }}
          render={({ field }) => (
            <Select
              value={field.value || null}
              onValueChange={(v) => field.onChange(v ?? "")}
              items={items}
              disabled={levels.isLoading}
            >
              <SelectTrigger
                id="consumo-insumo"
                className="w-full"
                aria-invalid={errors.insumoId ? true : undefined}
              >
                <SelectValue
                  placeholder={
                    levels.isLoading ? "Cargando…" : "Selecciona el insumo"
                  }
                />
              </SelectTrigger>
              <SelectContent>
                {items.map((item) => (
                  <SelectItem key={item.value} value={item.value}>
                    {item.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        />
        {errors.insumoId ? (
          <p className="text-xs text-destructive">{errors.insumoId.message}</p>
        ) : null}
      </div>

      <FormField
        id="consumo-cantidad"
        label={`Cantidad${selected ? ` (${selected.unidadMedidaDefault})` : ""}`}
        type="number"
        inputMode="decimal"
        step="0.001"
        min="0"
        hint={
          selected
            ? `Disponible: ${qty(selected.stock)} ${selected.unidadMedidaDefault}${offline ? " (último dato guardado)" : ""}`
            : undefined
        }
        error={errors.cantidad?.message}
        {...register("cantidad", {
          validate: (v) =>
            QTY.test(v.trim()) && Number(v) > 0
              ? true
              : "Ingresa una cantidad mayor que cero (hasta 3 decimales)",
        })}
      />
      {exceeds ? (
        <p className="text-xs text-amber-700" role="status">
          Supera el stock disponible. Se registrará igual: lo que falte se
          costea al precio de la última compra y el stock quedará en negativo
          hasta que registres la compra.
        </p>
      ) : null}

      <FormField
        id="consumo-fecha"
        label="Fecha"
        type="date"
        min={fechaSiembra}
        max={today()}
        error={errors.fecha?.message}
        {...register("fecha", {
          validate: (v) =>
            !v
              ? "Indica la fecha"
              : v > today()
                ? "No puede estar en el futuro"
                : v < fechaSiembra
                  ? "No puede ser anterior a la siembra del ciclo"
                  : true,
        })}
      />

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose}>
          Cancelar
        </Button>
        <Button
          type="submit"
          disabled={mutation.isPending || !levels.data || !owner}
        >
          {mutation.isPending
            ? "Registrando…"
            : offline
              ? "Guardar sin conexión"
              : "Registrar consumo"}
        </Button>
      </DialogFooter>
    </form>
  );
}
