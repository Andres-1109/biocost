"use client";

import { useState } from "react";
import { Controller, useForm, useWatch } from "react-hook-form";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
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
import { fishQueryKey, fishStockApi } from "@/lib/inventory/api";
import type { FishStockLine } from "@/lib/inventory/types";

interface Values {
  especieId: string;
  cantidad: string;
  motivo: string;
  fecha: string;
}

/**
 * HU-37. The server is the authority on "not enough fish" (it also guards
 * concurrent writes); its rejection is shown in a prominent alert, not a
 * toast that disappears.
 */
export function MortalityForm({
  cycleId,
  fechaSiembra,
  existencias,
}: {
  cycleId: string;
  fechaSiembra: string;
  existencias: FishStockLine[];
}) {
  const queryClient = useQueryClient();
  const [rejection, setRejection] = useState<string | null>(null);
  const {
    register,
    control,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<Values>({
    defaultValues: {
      especieId: existencias.length === 1 ? existencias[0].especieId : "",
      cantidad: "",
      motivo: "",
      fecha: today(),
    },
  });

  const especieId = useWatch({ control, name: "especieId" });
  const selected = existencias.find((e) => e.especieId === especieId);

  const mutation = useMutation({
    mutationFn: (v: Values) =>
      fishStockApi.recordLoss(cycleId, {
        especieId: v.especieId,
        cantidad: Number(v.cantidad),
        motivo: v.motivo.trim(),
        fecha: v.fecha,
      }),
    onSuccess: ({ cantidadResultante }) => {
      toast.success(`Pérdida registrada. Quedan ${cantidadResultante} peces.`);
      reset({ especieId: "", cantidad: "", motivo: "", fecha: today() });
      void queryClient.invalidateQueries({ queryKey: fishQueryKey(cycleId) });
    },
    onError: (e) => setRejection(getErrorMessage(e)),
  });

  const items = existencias.map((e) => ({
    value: e.especieId,
    label: `${e.especieNombre} (${e.cantidadActual} peces)`,
  }));

  return (
    <form
      onSubmit={handleSubmit((v) => {
        setRejection(null);
        mutation.mutate(v);
      })}
      className="space-y-4"
      noValidate
    >
      {rejection ? (
        <Alert variant="destructive" role="alert">
          <AlertTitle>No se registró la pérdida</AlertTitle>
          <AlertDescription>{rejection}</AlertDescription>
        </Alert>
      ) : null}

      <div className="space-y-1.5">
        <Label htmlFor="loss-especie">Especie</Label>
        <Controller
          control={control}
          name="especieId"
          rules={{ required: "Selecciona la especie" }}
          render={({ field }) => (
            <Select
              value={field.value || null}
              onValueChange={(v) => field.onChange(v ?? "")}
              items={items}
            >
              <SelectTrigger
                id="loss-especie"
                className="w-full"
                aria-invalid={errors.especieId ? true : undefined}
              >
                <SelectValue placeholder="Selecciona la especie" />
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
        {errors.especieId ? (
          <p className="text-xs text-destructive">{errors.especieId.message}</p>
        ) : null}
      </div>

      <FormField
        id="loss-cantidad"
        label="Cantidad de peces"
        type="number"
        inputMode="numeric"
        min="1"
        step="1"
        hint={
          selected ? `Hay ${selected.cantidadActual} en el ciclo` : undefined
        }
        error={errors.cantidad?.message}
        {...register("cantidad", {
          validate: (v) =>
            /^\d+$/.test(v.trim()) && Number(v) > 0
              ? true
              : "Ingresa un número entero mayor que cero",
        })}
      />

      <div className="space-y-1.5">
        <Label htmlFor="loss-motivo">Motivo</Label>
        <Textarea
          id="loss-motivo"
          rows={2}
          placeholder="Ej.: baja de oxígeno, depredación, enfermedad…"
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
        id="loss-fecha"
        label="Fecha"
        type="date"
        min={fechaSiembra}
        max={today()}
        {...register("fecha")}
      />

      <Button type="submit" variant="destructive" disabled={mutation.isPending}>
        {mutation.isPending ? "Registrando…" : "Registrar pérdida"}
      </Button>
    </form>
  );
}
