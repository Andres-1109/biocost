"use client";

import Link from "next/link";
import { useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import type { z } from "zod";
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
import { farmsApi } from "@/lib/companies/api";
import { cyclesApi } from "@/lib/cycles/api";
import { today } from "@/lib/cycles/format";
import { createCycleSchema } from "@/lib/cycles/schemas";
import { getErrorMessage } from "@/lib/http-client";

type Values = z.infer<typeof createCycleSchema>;

export const CYCLES_QUERY_KEY = ["cycles"];

export function CreateCycleDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        {/* Remounted on every open so the form always starts clean. */}
        {open ? <CreateCycleForm onDone={() => onOpenChange(false)} /> : null}
      </DialogContent>
    </Dialog>
  );
}

function CreateCycleForm({ onDone }: { onDone: () => void }) {
  const queryClient = useQueryClient();
  const [serverError, setServerError] = useState<string | null>(null);

  // Only active farms can receive new cycles.
  const farms = useQuery({
    queryKey: ["farms", { showInactive: false }],
    queryFn: () => farmsApi.list(false),
  });

  const {
    register,
    control,
    handleSubmit,
    formState: { errors },
  } = useForm<Values>({
    resolver: zodResolver(createCycleSchema),
    defaultValues: { farmId: "", name: "", fechaSiembra: today() },
  });

  const mutation = useMutation({
    mutationFn: cyclesApi.create,
    onSuccess: (cycle) => {
      toast.success(`Ciclo «${cycle.name}» creado`);
      void queryClient.invalidateQueries({ queryKey: CYCLES_QUERY_KEY });
      onDone();
    },
    onError: (e) => setServerError(getErrorMessage(e)),
  });

  const hasNoFarms = farms.isSuccess && farms.data.length === 0;

  return (
    <form
      onSubmit={handleSubmit((values) => {
        setServerError(null);
        mutation.mutate(values);
      })}
      className="space-y-4"
      noValidate
    >
      <DialogHeader>
        <DialogTitle>Nuevo ciclo</DialogTitle>
        <DialogDescription>
          Un ciclo va desde la siembra hasta la cosecha de un estanque. Puedes
          tener varios ciclos activos a la vez.
        </DialogDescription>
      </DialogHeader>

      {serverError ? (
        <Alert variant="destructive">
          <AlertDescription>{serverError}</AlertDescription>
        </Alert>
      ) : null}

      {hasNoFarms ? (
        <Alert>
          <AlertDescription>
            Primero crea una finca en{" "}
            <Link href="/farms" className="font-medium text-primary underline">
              Granjas
            </Link>
            .
          </AlertDescription>
        </Alert>
      ) : null}

      <div className="space-y-1.5">
        <Label htmlFor="cycle-farm">Finca</Label>
        <Controller
          control={control}
          name="farmId"
          render={({ field }) => (
            <Select
              value={field.value || null}
              onValueChange={(value) => field.onChange(value ?? "")}
              items={(farms.data ?? []).map((farm) => ({
                value: farm.id,
                label: farm.name,
              }))}
            >
              <SelectTrigger
                id="cycle-farm"
                className="w-full"
                aria-invalid={errors.farmId ? true : undefined}
              >
                <SelectValue placeholder="Selecciona una finca" />
              </SelectTrigger>
              <SelectContent>
                {farms.data?.map((farm) => (
                  <SelectItem key={farm.id} value={farm.id}>
                    {farm.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        />
        {errors.farmId ? (
          <p className="text-xs text-destructive">{errors.farmId.message}</p>
        ) : null}
      </div>

      <FormField
        id="cycle-name"
        label="Nombre del ciclo"
        autoComplete="off"
        placeholder="Ciclo 2026-1"
        error={errors.name?.message}
        {...register("name")}
      />
      <FormField
        id="cycle-siembra"
        label="Fecha de siembra"
        type="date"
        error={errors.fechaSiembra?.message}
        {...register("fechaSiembra")}
      />

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          Cancelar
        </Button>
        <Button type="submit" disabled={mutation.isPending || hasNoFarms}>
          {mutation.isPending ? "Creando…" : "Crear ciclo"}
        </Button>
      </DialogFooter>
    </form>
  );
}
