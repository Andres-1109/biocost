"use client";

import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQueryClient } from "@tanstack/react-query";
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
import { farmsApi } from "@/lib/companies/api";
import { farmSchema } from "@/lib/companies/schemas";
import type { Farm } from "@/lib/companies/types";
import { getErrorMessage } from "@/lib/http-client";

type Values = z.infer<typeof farmSchema>;

export const FARMS_QUERY_KEY = ["farms"];

interface FarmFormDialogProps {
  /** Farm being edited, or null to create. */
  farm: Farm | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function FarmFormDialog({
  farm,
  open,
  onOpenChange,
}: FarmFormDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        {/* Remounted per farm/open so the form always starts clean. */}
        {open ? (
          <FarmForm
            key={farm?.id ?? "new"}
            farm={farm}
            onDone={() => onOpenChange(false)}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function FarmForm({ farm, onDone }: { farm: Farm | null; onDone: () => void }) {
  const queryClient = useQueryClient();
  const [serverError, setServerError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<Values>({
    resolver: zodResolver(farmSchema),
    defaultValues: { name: farm?.name ?? "", location: farm?.location ?? "" },
  });

  const mutation = useMutation({
    mutationFn: (values: Values) =>
      farm ? farmsApi.update(farm.id, values) : farmsApi.create(values),
    onSuccess: (saved) => {
      toast.success(
        farm
          ? `Finca «${saved.name}» actualizada`
          : `Finca «${saved.name}» creada`,
      );
      void queryClient.invalidateQueries({ queryKey: FARMS_QUERY_KEY });
      onDone();
    },
    onError: (e) => setServerError(getErrorMessage(e)),
  });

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
        <DialogTitle>{farm ? "Editar finca" : "Nueva finca"}</DialogTitle>
        <DialogDescription>
          Una finca agrupa tus estanques; los ciclos de producción se crean
          sobre ella.
        </DialogDescription>
      </DialogHeader>

      {serverError ? (
        <Alert variant="destructive">
          <AlertDescription>{serverError}</AlertDescription>
        </Alert>
      ) : null}

      <FormField
        id="farm-name"
        label="Nombre"
        autoFocus
        autoComplete="off"
        error={errors.name?.message}
        {...register("name")}
      />
      <FormField
        id="farm-location"
        label="Ubicación"
        autoComplete="off"
        placeholder="Tasajera, Magdalena"
        error={errors.location?.message}
        {...register("location")}
      />

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          Cancelar
        </Button>
        <Button type="submit" disabled={mutation.isPending}>
          {mutation.isPending ? "Guardando…" : "Guardar"}
        </Button>
      </DialogFooter>
    </form>
  );
}
