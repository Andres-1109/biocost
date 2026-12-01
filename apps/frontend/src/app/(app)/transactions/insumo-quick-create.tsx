"use client";

import { useState } from "react";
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
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { catalogApi } from "@/lib/catalogs/api";
import {
  CATEGORIA_INSUMO_LABEL,
  UNIDADES_MEDIDA,
  type CategoriaInsumo,
  type Insumo,
  type UnidadMedida,
} from "@/lib/catalogs/types";
import { getErrorMessage } from "@/lib/http-client";

export interface QuickCreateRequest {
  nombre: string;
  categoria: CategoriaInsumo;
  resolve: (insumo: Insumo | null) => void;
}

const UNIT_ITEMS = UNIDADES_MEDIDA.map((u) => ({ value: u, label: u }));

/**
 * Inline "add new product" from the purchase form (INSTRUCTIONS.md 4.3): an
 * insumo also needs its unit, so creation asks for it in a small modal and
 * hands the new insumo back to the combobox.
 */
export function InsumoQuickCreate({
  request,
  onDone,
}: {
  request: QuickCreateRequest | null;
  onDone: () => void;
}) {
  return (
    <Dialog
      open={request !== null}
      onOpenChange={(open) => {
        if (!open) {
          request?.resolve(null);
          onDone();
        }
      }}
    >
      <DialogContent>
        {request ? (
          <QuickCreateForm
            key={request.nombre}
            request={request}
            onDone={onDone}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function QuickCreateForm({
  request,
  onDone,
}: {
  request: QuickCreateRequest;
  onDone: () => void;
}) {
  const [unidad, setUnidad] = useState<UnidadMedida>("kg");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    setSaving(true);
    setError(null);
    try {
      const insumo = await catalogApi<Insumo>("insumos").create({
        nombre: request.nombre,
        categoriaPadre: request.categoria,
        unidadMedidaDefault: unidad,
      });
      request.resolve(insumo);
      onDone();
    } catch (e) {
      setError(getErrorMessage(e));
      setSaving(false);
    }
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle>Nuevo insumo: «{request.nombre}»</DialogTitle>
        <DialogDescription>
          Categoría: {CATEGORIA_INSUMO_LABEL[request.categoria]}. Elige la
          unidad en la que lo compras y lo consumes.
        </DialogDescription>
      </DialogHeader>
      {error ? (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}
      <div className="space-y-1.5">
        <Label htmlFor="quick-unidad">Unidad de medida</Label>
        <Select
          value={unidad}
          onValueChange={(v) => setUnidad((v as UnidadMedida) ?? "kg")}
          items={UNIT_ITEMS}
        >
          <SelectTrigger id="quick-unidad" className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {UNIT_ITEMS.map((u) => (
              <SelectItem key={u.value} value={u.value}>
                {u.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <DialogFooter>
        <Button
          type="button"
          variant="outline"
          onClick={() => {
            request.resolve(null);
            onDone();
          }}
        >
          Cancelar
        </Button>
        <Button type="button" disabled={saving} onClick={() => void save()}>
          {saving ? "Creando…" : "Crear insumo"}
        </Button>
      </DialogFooter>
    </>
  );
}
