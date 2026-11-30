"use client";

import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Hourglass } from "lucide-react";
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
import { cyclesApi } from "@/lib/cycles/api";
import { formatDate, today } from "@/lib/cycles/format";
import type { Cycle } from "@/lib/cycles/types";
import { getErrorMessage } from "@/lib/http-client";
import { CYCLES_QUERY_KEY } from "./create-cycle-dialog";

interface CloseCycleDialogProps {
  /** Cycle to close; null keeps the dialog shut. */
  cycle: Cycle | null;
  onClose: () => void;
}

/**
 * Two steps in one dialog: confirm (with the harvest date), then show the
 * result. The financial figures are "pending" until the transactions module
 * computes the cycle's closing snapshot.
 */
export function CloseCycleDialog({ cycle, onClose }: CloseCycleDialogProps) {
  return (
    <Dialog
      open={cycle !== null}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent>
        {cycle ? (
          <CloseCycleFlow key={cycle.id} cycle={cycle} onClose={onClose} />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function CloseCycleFlow({
  cycle,
  onClose,
}: {
  cycle: Cycle;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const [fechaCosecha, setFechaCosecha] = useState(today());
  const [error, setError] = useState<string | null>(null);
  const [closed, setClosed] = useState<Cycle | null>(null);

  const mutation = useMutation({
    mutationFn: () => cyclesApi.close(cycle.id, fechaCosecha),
    onSuccess: (result) => {
      setClosed(result);
      void queryClient.invalidateQueries({ queryKey: CYCLES_QUERY_KEY });
    },
    onError: (e) => setError(getErrorMessage(e)),
  });

  const dateError =
    fechaCosecha < cycle.fechaSiembra
      ? "No puede ser anterior a la fecha de siembra"
      : fechaCosecha > today()
        ? "No puede estar en el futuro"
        : null;

  if (closed) {
    return (
      <>
        <DialogHeader>
          <DialogTitle>Ciclo «{closed.name}» cerrado</DialogTitle>
          <DialogDescription>
            {closed.farmName} · sembrado el {formatDate(closed.fechaSiembra)} ·
            cosechado el {formatDate(closed.fechaCosecha)}
          </DialogDescription>
        </DialogHeader>

        <Alert>
          <Hourglass />
          <AlertTitle>Resumen financiero pendiente</AlertTitle>
          <AlertDescription>
            Los ingresos, egresos, utilidad neta y margen de este ciclo aún no
            están calculados. Se completarán cuando el registro de transacciones
            esté habilitado.
          </AlertDescription>
        </Alert>

        <dl className="grid grid-cols-2 gap-3 text-sm">
          {["Ingresos", "Egresos", "Utilidad neta", "Margen"].map((label) => (
            <div key={label} className="rounded-lg border p-3">
              <dt className="text-muted-foreground">{label}</dt>
              <dd className="font-medium">Pendiente</dd>
            </div>
          ))}
        </dl>

        <DialogFooter>
          <Button onClick={onClose}>Listo</Button>
        </DialogFooter>
      </>
    );
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle>Cerrar «{cycle.name}»</DialogTitle>
        <DialogDescription>
          {cycle.farmName} · sembrado el {formatDate(cycle.fechaSiembra)}
        </DialogDescription>
      </DialogHeader>

      <Alert variant="destructive">
        <AlertTitle>Esta acción es definitiva</AlertTitle>
        <AlertDescription>
          Un ciclo cerrado no se puede reabrir ni recibir nuevas transacciones.
        </AlertDescription>
      </Alert>

      {error ? (
        <Alert variant="destructive" role="alert">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}

      <FormField
        id="close-fecha"
        label="Fecha de cosecha"
        type="date"
        min={cycle.fechaSiembra}
        max={today()}
        value={fechaCosecha}
        onChange={(event) => setFechaCosecha(event.target.value)}
        error={dateError ?? undefined}
      />

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose}>
          Cancelar
        </Button>
        <Button
          type="button"
          variant="destructive"
          disabled={mutation.isPending || dateError !== null || !fechaCosecha}
          onClick={() => {
            setError(null);
            mutation.mutate();
          }}
        >
          {mutation.isPending ? "Cerrando…" : "Cerrar ciclo"}
        </Button>
      </DialogFooter>
    </>
  );
}
