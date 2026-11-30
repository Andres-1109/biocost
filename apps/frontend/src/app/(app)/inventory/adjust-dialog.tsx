"use client";

import { useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Alert, AlertDescription } from "@/components/ui/alert";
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
import { Textarea } from "@/components/ui/textarea";
import { today } from "@/lib/cycles/format";
import { getErrorMessage } from "@/lib/http-client";
import { INVENTORY_QUERY_KEY, inventoryApi } from "@/lib/inventory/api";
import type { InventoryLevel } from "@/lib/inventory/types";

const DIRECTIONS = [
  { value: "IN", label: "Entrada (sumar al stock)" },
  { value: "OUT", label: "Salida (restar del stock)" },
];

interface Values {
  direccion: "IN" | "OUT";
  cantidad: string;
  motivo: string;
  fecha: string;
}

/** HU-21: corrects stock only; it never creates a purchase or a cost. */
export function AdjustDialog({
  level,
  onClose,
}: {
  level: InventoryLevel | null;
  onClose: () => void;
}) {
  return (
    <Dialog open={level !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        {level ? (
          <AdjustForm key={level.insumoId} level={level} onClose={onClose} />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function AdjustForm({
  level,
  onClose,
}: {
  level: InventoryLevel;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const [serverError, setServerError] = useState<string | null>(null);
  const {
    register,
    control,
    handleSubmit,
    formState: { errors },
  } = useForm<Values>({
    defaultValues: {
      direccion: "IN",
      cantidad: "",
      motivo: "",
      fecha: today(),
    },
  });

  const mutation = useMutation({
    mutationFn: (v: Values) =>
      inventoryApi.adjust(level.insumoId, {
        cantidad: (v.direccion === "OUT" ? -1 : 1) * Number(v.cantidad),
        motivo: v.motivo.trim(),
        fecha: v.fecha,
      }),
    onSuccess: ({ stockResultante }) => {
      toast.success(
        `Stock de «${level.nombre}» ajustado a ${stockResultante} ${level.unidadMedidaDefault}`,
      );
      void queryClient.invalidateQueries({ queryKey: INVENTORY_QUERY_KEY });
      onClose();
    },
    onError: (e) => setServerError(getErrorMessage(e)),
  });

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
        <DialogTitle>Ajustar «{level.nombre}»</DialogTitle>
        <DialogDescription>
          Stock actual: {level.stock} {level.unidadMedidaDefault}. Un ajuste
          corrige el conteo; no registra una compra ni cambia costos.
        </DialogDescription>
      </DialogHeader>

      {serverError ? (
        <Alert variant="destructive" role="alert">
          <AlertDescription>{serverError}</AlertDescription>
        </Alert>
      ) : null}

      <div className="space-y-1.5">
        <Label htmlFor="adjust-direccion">Tipo de ajuste</Label>
        <Controller
          control={control}
          name="direccion"
          render={({ field }) => (
            <Select
              value={field.value}
              onValueChange={(v) => field.onChange(v ?? "IN")}
              items={DIRECTIONS}
            >
              <SelectTrigger id="adjust-direccion" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {DIRECTIONS.map((d) => (
                  <SelectItem key={d.value} value={d.value}>
                    {d.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        />
      </div>

      <FormField
        id="adjust-cantidad"
        label={`Cantidad (${level.unidadMedidaDefault})`}
        type="number"
        inputMode="decimal"
        step="0.001"
        min="0"
        error={errors.cantidad?.message}
        {...register("cantidad", {
          validate: (v) =>
            /^\d+(\.\d{1,3})?$/.test(v.trim()) && Number(v) > 0
              ? true
              : "Ingresa una cantidad mayor que cero (hasta 3 decimales)",
        })}
      />

      <div className="space-y-1.5">
        <Label htmlFor="adjust-motivo">Motivo</Label>
        <Textarea
          id="adjust-motivo"
          rows={3}
          placeholder="Ej.: conteo físico, merma por humedad, bulto dañado…"
          aria-invalid={errors.motivo ? true : undefined}
          {...register("motivo", {
            validate: (v) => (v.trim() ? true : "El motivo es obligatorio"),
          })}
        />
        {errors.motivo ? (
          <p className="text-xs text-destructive">{errors.motivo.message}</p>
        ) : null}
      </div>

      <FormField
        id="adjust-fecha"
        label="Fecha"
        type="date"
        max={today()}
        {...register("fecha")}
      />

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose}>
          Cancelar
        </Button>
        <Button type="submit" disabled={mutation.isPending}>
          {mutation.isPending ? "Guardando…" : "Guardar ajuste"}
        </Button>
      </DialogFooter>
    </form>
  );
}
