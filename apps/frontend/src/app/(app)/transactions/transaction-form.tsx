"use client";

import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import axios from "axios";
import { CloudOff } from "lucide-react";
import { toast } from "sonner";
import { CatalogCombobox } from "@/components/catalogs/catalog-combobox";
import { useQueueOwner } from "@/components/pwa/sync-manager";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { FileUpload } from "@/components/ui/file-upload";
import { FormField } from "@/components/ui/form-field";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { catalogApi } from "@/lib/catalogs/api";
import type {
  CatalogItem,
  Especie,
  Insumo,
  Proveedor,
  TipoServicio,
} from "@/lib/catalogs/types";
import { cyclesApi } from "@/lib/cycles/api";
import { formatMoney, today } from "@/lib/cycles/format";
import { getErrorMessage } from "@/lib/http-client";
import { INVENTORY_QUERY_KEY } from "@/lib/inventory/api";
import { useConnectivity } from "@/lib/offline/connectivity";
import { enqueueTransaction } from "@/lib/offline/queue";
import { requestSync } from "@/lib/offline/sync";
import {
  TRANSACTIONS_QUERY_KEY,
  transactionsApi,
} from "@/lib/transactions/api";
import {
  CATEGORIES,
  EGRESO_CATEGORIES,
  INGRESO_CATEGORIES,
} from "@/lib/transactions/categories";
import type {
  Transaction,
  TransactionCategory,
  TransactionInput,
} from "@/lib/transactions/types";
import type { UploadedFile } from "@/lib/uploads";
import {
  InsumoQuickCreate,
  type QuickCreateRequest,
} from "./insumo-quick-create";

/** Catalog refs arrive as {id, nombre}; the combobox only needs those. */
const asItem = <T extends CatalogItem>(
  ref: { id: string; nombre: string } | null,
) => ref as unknown as T | null;

const VENTA_UNIDADES = [
  { value: "kg", label: "Por kilo" },
  { value: "unidad", label: "Por unidad" },
];

const QTY = /^\d+(\.\d{1,3})?$/;
const MONEY = /^\d+(\.\d{1,2})?$/;

interface Values {
  categoria: TransactionCategory | "";
  cycleId: string;
  insumo: Insumo | null;
  proveedor: Proveedor | null;
  especie: Especie | null;
  tipoServicio: TipoServicio | null;
  cantidadPeces: string;
  cantidad: string;
  unidad: string;
  monto: string;
  fecha: string;
  descripcion: string;
}

const fromTransaction = (t: Transaction): Values => ({
  categoria: t.categoria,
  cycleId: t.cycleId ?? "",
  insumo: asItem<Insumo>(t.insumo),
  proveedor: asItem<Proveedor>(t.proveedor),
  especie: asItem<Especie>(t.especie),
  tipoServicio: asItem<TipoServicio>(t.tipoServicio),
  cantidadPeces: t.cantidadPeces?.toString() ?? "",
  cantidad: t.cantidad?.toString() ?? "",
  unidad: t.unidad ?? "",
  monto: t.monto.toString(),
  fecha: t.fecha,
  descripcion: t.descripcion ?? "",
});

const EMPTY: Values = {
  categoria: "",
  cycleId: "",
  insumo: null,
  proveedor: null,
  especie: null,
  tipoServicio: null,
  cantidadPeces: "",
  cantidad: "",
  unidad: "",
  monto: "",
  fecha: today(),
  descripcion: "",
};

/**
 * One form for every category (HU-14/15/20): the fields shown and required
 * follow CATEGORIES, mirroring the backend rules. Catalog fields reuse the
 * deduplicated typeahead with inline creation.
 */
export function TransactionForm({
  transaction,
  onDone,
}: {
  /** Null to create; a transaction to edit (admin only). */
  transaction: Transaction | null;
  onDone: () => void;
}) {
  const queryClient = useQueryClient();
  const editing = transaction !== null;
  const [values, setValues] = useState<Values>(
    transaction ? fromTransaction(transaction) : EMPTY,
  );
  // undefined = unchanged, null = removed, object = newly uploaded.
  const [factura, setFactura] = useState<UploadedFile | null | undefined>(
    undefined,
  );
  const [errors, setErrors] = useState<Partial<Record<keyof Values, string>>>(
    {},
  );
  const [serverError, setServerError] = useState<string | null>(null);
  const [quickInsumo, setQuickInsumo] = useState<QuickCreateRequest | null>(
    null,
  );
  // Offline (HU-29): creates go to the local queue; edits need the server.
  const { offline } = useConnectivity();
  const owner = useQueueOwner();
  // Idempotency key for this submission, online or queued (HU-30).
  const [offlineUuid] = useState(() => crypto.randomUUID());

  const config = values.categoria ? CATEGORIES[values.categoria] : null;
  const set = <K extends keyof Values>(key: K, value: Values[K]) =>
    setValues((v) => ({ ...v, [key]: value }));

  const cycles = useQuery({
    queryKey: ["cycles", { status: "ACTIVO", sortBy: "name", order: "asc" }],
    queryFn: () =>
      cyclesApi.list({ status: "ACTIVO", sortBy: "name", order: "asc" }),
  });
  const cycleItems = useMemo(
    () =>
      (cycles.data ?? []).map((c) => ({
        value: c.id,
        label: `${c.name} · ${c.farmName}`,
      })),
    [cycles.data],
  );

  function changeCategory(categoria: TransactionCategory) {
    // Category-specific fields don't carry over between categories.
    setValues((v) => ({
      ...EMPTY,
      categoria,
      cycleId: v.cycleId,
      monto: v.monto,
      fecha: v.fecha,
      descripcion: v.descripcion,
    }));
    setErrors({});
  }

  function validate(): boolean {
    const e: Partial<Record<keyof Values, string>> = {};
    if (!config) e.categoria = "Selecciona la categoría";
    if (config?.cycle === "required" && !values.cycleId)
      e.cycleId = "Selecciona el ciclo";
    if (config?.insumo === "required" && !values.insumo)
      e.insumo = "Selecciona el insumo";
    if (config?.proveedor === "required" && !values.proveedor)
      e.proveedor = "Selecciona el proveedor";
    if (config?.especie === "required" && !values.especie)
      e.especie = "Selecciona la especie";
    if (config?.tipoServicio === "required" && !values.tipoServicio)
      e.tipoServicio = "Selecciona el tipo de servicio";
    if (
      config?.cantidadPeces === "required" &&
      !/^[1-9]\d*$/.test(values.cantidadPeces)
    ) {
      e.cantidadPeces = "Número entero de peces, mayor que cero";
    }
    if (
      (config?.cantidad === "required" ||
        (config?.cantidad === "optional" && values.cantidad)) &&
      !(QTY.test(values.cantidad) && Number(values.cantidad) > 0)
    ) {
      e.cantidad = "Cantidad mayor que cero, hasta 3 decimales";
    }
    if (!(MONEY.test(values.monto) && Number(values.monto) > 0)) {
      e.monto = "Monto mayor que cero, hasta 2 decimales";
    }
    if (!values.fecha) e.fecha = "Indica la fecha";
    else if (values.fecha > today()) e.fecha = "No puede estar en el futuro";
    setErrors(e);
    return Object.keys(e).length === 0;
  }

  function body(): TransactionInput {
    const c = config!;
    const b: TransactionInput = {
      monto: Number(values.monto),
      fecha: values.fecha,
      descripcion: values.descripcion.trim() || null,
    };
    if (!editing) b.categoria = values.categoria as TransactionCategory;
    if (c.cycle === "required") b.cycleId = values.cycleId;
    if (c.insumo !== "hidden") b.insumoId = values.insumo?.id ?? null;
    if (c.proveedor !== "hidden") b.proveedorId = values.proveedor?.id ?? null;
    if (c.especie !== "hidden") b.especieId = values.especie?.id ?? null;
    if (c.tipoServicio !== "hidden")
      b.tipoServicioId = values.tipoServicio?.id ?? null;
    if (c.cantidadPeces !== "hidden")
      b.cantidadPeces = Number(values.cantidadPeces);
    if (c.cantidad !== "hidden")
      b.cantidad = values.cantidad ? Number(values.cantidad) : null;
    if (c.ventaUnidad) b.unidad = values.unidad || null;
    if (factura !== undefined) b.facturaUrl = factura?.key ?? null;
    return b;
  }

  /** Stores the transaction in the offline queue (IndexedDB). */
  async function enqueue() {
    const payload = body() as Parameters<typeof enqueueTransaction>[2];
    await enqueueTransaction(owner!, offlineUuid, payload, {
      cycleName:
        cycleItems.find((c) => c.value === payload.cycleId)?.label ?? null,
      detalle:
        values.insumo?.nombre ??
        values.especie?.nombre ??
        values.tipoServicio?.nombre ??
        null,
    });
    return null;
  }

  const mutation = useMutation({
    mutationFn: async () => {
      if (editing) return transactionsApi.update(transaction.id, body());
      if (offline) return enqueue();
      try {
        // The same key the queue would use: if the response is lost and the
        // queue resends, the server returns this one instead of duplicating.
        return await transactionsApi.create({ ...body(), offlineUuid });
      } catch (error) {
        if (axios.isAxiosError(error) && !error.response) {
          const queued = await enqueue();
          void requestSync(owner!);
          return queued;
        }
        throw error;
      }
    },
    onSuccess: (saved) => {
      if (!saved) {
        toast.success("Guardada sin conexión", {
          description:
            "Se sincronizará sola cuando vuelva la conexión. La ves en Transacciones como pendiente.",
        });
        onDone();
        return;
      }
      toast.success(
        editing
          ? "Transacción actualizada"
          : `${CATEGORIES[saved.categoria].label} por ${formatMoney(saved.monto)} registrada`,
      );
      void queryClient.invalidateQueries({ queryKey: TRANSACTIONS_QUERY_KEY });
      // Purchases move stock; alevinos/ventas move fish.
      void queryClient.invalidateQueries({ queryKey: INVENTORY_QUERY_KEY });
      void queryClient.invalidateQueries({ queryKey: ["fish-stock"] });
      onDone();
    },
    onError: (e) => setServerError(getErrorMessage(e)),
  });

  const unitLabel =
    config?.insumo !== "hidden"
      ? (values.insumo?.unidadMedidaDefault ?? "unidad del insumo")
      : config?.tipoServicio !== "hidden"
        ? "unidades de trabajo"
        : values.unidad || "kg";

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        setServerError(null);
        if (validate()) mutation.mutate();
      }}
      className="space-y-4"
      noValidate
    >
      <DialogHeader>
        <DialogTitle>
          {editing ? "Editar transacción" : "Nueva transacción"}
        </DialogTitle>
        <DialogDescription>
          {config?.help ??
            "Elige la categoría para ver los datos que necesita."}
        </DialogDescription>
      </DialogHeader>

      {offline ? (
        <Alert role="status">
          <CloudOff />
          <AlertDescription>
            {editing
              ? "Sin conexión: editar transacciones requiere conexión."
              : "Sin conexión: se guardará en este dispositivo y se sincronizará sola. Las facturas y los productos nuevos se agregan con conexión."}
          </AlertDescription>
        </Alert>
      ) : null}

      {serverError ? (
        <Alert variant="destructive" role="alert">
          <AlertDescription>{serverError}</AlertDescription>
        </Alert>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5 sm:col-span-2">
          <Label htmlFor="tx-categoria">Categoría</Label>
          <Select
            value={values.categoria || null}
            onValueChange={(v) => v && changeCategory(v as TransactionCategory)}
            disabled={editing}
            items={Object.entries(CATEGORIES).map(([value, c]) => ({
              value,
              label: c.label,
            }))}
          >
            <SelectTrigger
              id="tx-categoria"
              className="w-full"
              aria-invalid={errors.categoria ? true : undefined}
            >
              <SelectValue placeholder="Selecciona la categoría" />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                <SelectLabel>Egresos</SelectLabel>
                {EGRESO_CATEGORIES.map((c) => (
                  <SelectItem key={c} value={c}>
                    {CATEGORIES[c].label}
                  </SelectItem>
                ))}
              </SelectGroup>
              <SelectGroup>
                <SelectLabel>Ingresos</SelectLabel>
                {INGRESO_CATEGORIES.map((c) => (
                  <SelectItem key={c} value={c}>
                    {CATEGORIES[c].label}
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
          {errors.categoria ? (
            <p className="text-xs text-destructive">{errors.categoria}</p>
          ) : null}
        </div>

        {config?.cycle === "required" ? (
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="tx-ciclo">Ciclo</Label>
            <Select
              value={values.cycleId || null}
              onValueChange={(v) => set("cycleId", v ?? "")}
              items={cycleItems}
            >
              <SelectTrigger
                id="tx-ciclo"
                className="w-full"
                aria-invalid={errors.cycleId ? true : undefined}
              >
                <SelectValue placeholder="Selecciona un ciclo activo" />
              </SelectTrigger>
              <SelectContent>
                {cycleItems.map((c) => (
                  <SelectItem key={c.value} value={c.value}>
                    {c.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {errors.cycleId ? (
              <p className="text-xs text-destructive">{errors.cycleId}</p>
            ) : null}
            {cycles.isSuccess && cycleItems.length === 0 ? (
              <p className="text-xs text-muted-foreground">
                No hay ciclos activos: crea uno en Ciclos.
              </p>
            ) : null}
          </div>
        ) : null}

        {config && config.insumo !== "hidden" ? (
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="tx-insumo">Insumo</Label>
            <CatalogCombobox<Insumo>
              id="tx-insumo"
              endpoint="insumos"
              value={values.insumo}
              onChange={(i) => set("insumo", i)}
              params={{ categoriaPadre: config.insumoCategoria! }}
              describe={(i) => i.unidadMedidaDefault}
              placeholder="Busca el producto…"
              invalid={!!errors.insumo}
              onCreate={
                offline
                  ? undefined
                  : (nombre) =>
                      new Promise((resolve) =>
                        setQuickInsumo({
                          nombre,
                          categoria: config.insumoCategoria!,
                          resolve,
                        }),
                      )
              }
            />
            {errors.insumo ? (
              <p className="text-xs text-destructive">{errors.insumo}</p>
            ) : null}
          </div>
        ) : null}

        {config && config.tipoServicio !== "hidden" ? (
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="tx-tipo">Tipo de servicio</Label>
            <CatalogCombobox<TipoServicio>
              id="tx-tipo"
              endpoint="tipos-servicio"
              value={values.tipoServicio}
              onChange={(t) => set("tipoServicio", t)}
              params={{ categoriaPadre: config.tipoServicioCategoria! }}
              placeholder="Ej.: apretar malla, cambio de aceite…"
              invalid={!!errors.tipoServicio}
              onCreate={
                offline
                  ? undefined
                  : (nombre) =>
                      catalogApi<TipoServicio>("tipos-servicio").create({
                        nombre,
                        categoriaPadre: config.tipoServicioCategoria!,
                      })
              }
            />
            {errors.tipoServicio ? (
              <p className="text-xs text-destructive">{errors.tipoServicio}</p>
            ) : null}
          </div>
        ) : null}

        {config && config.especie !== "hidden" ? (
          <div className="space-y-1.5">
            <Label htmlFor="tx-especie">Especie</Label>
            <CatalogCombobox<Especie>
              id="tx-especie"
              endpoint="especies"
              value={values.especie}
              onChange={(e) => set("especie", e)}
              placeholder="Ej.: Mojarra roja"
              invalid={!!errors.especie}
              onCreate={
                offline
                  ? undefined
                  : (nombre) =>
                      catalogApi<Especie>("especies").create({ nombre })
              }
            />
            {errors.especie ? (
              <p className="text-xs text-destructive">{errors.especie}</p>
            ) : null}
          </div>
        ) : null}

        {config && config.proveedor !== "hidden" ? (
          <div className="space-y-1.5">
            <Label htmlFor="tx-proveedor">
              {config.tipoServicio !== "hidden"
                ? "Proveedor o contratista"
                : "Proveedor"}
            </Label>
            <CatalogCombobox<Proveedor>
              id="tx-proveedor"
              endpoint="proveedores"
              value={values.proveedor}
              onChange={(p) => set("proveedor", p)}
              placeholder="Busca el proveedor…"
              invalid={!!errors.proveedor}
              onCreate={
                offline
                  ? undefined
                  : (nombre) =>
                      catalogApi<Proveedor>("proveedores").create({ nombre })
              }
            />
            {errors.proveedor ? (
              <p className="text-xs text-destructive">{errors.proveedor}</p>
            ) : null}
          </div>
        ) : null}

        {config && config.cantidadPeces !== "hidden" ? (
          <FormField
            id="tx-peces"
            label="Cantidad de peces"
            type="number"
            inputMode="numeric"
            min="1"
            step="1"
            value={values.cantidadPeces}
            onChange={(e) => set("cantidadPeces", e.target.value)}
            error={errors.cantidadPeces}
          />
        ) : null}

        {config?.ventaUnidad ? (
          <div className="space-y-1.5">
            <Label htmlFor="tx-venta-unidad">Se cobra</Label>
            <Select
              value={values.unidad || null}
              onValueChange={(v) => set("unidad", v ?? "")}
              items={VENTA_UNIDADES}
            >
              <SelectTrigger id="tx-venta-unidad" className="w-full">
                <SelectValue placeholder="Por kilo o por unidad" />
              </SelectTrigger>
              <SelectContent>
                {VENTA_UNIDADES.map((u) => (
                  <SelectItem key={u.value} value={u.value}>
                    {u.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        ) : null}

        {config && config.cantidad !== "hidden" ? (
          <FormField
            id="tx-cantidad"
            label={`Cantidad (${unitLabel})${config.cantidad === "optional" ? " — opcional" : ""}`}
            type="number"
            inputMode="decimal"
            min="0"
            step="0.001"
            value={values.cantidad}
            onChange={(e) => set("cantidad", e.target.value)}
            error={errors.cantidad}
          />
        ) : null}

        {config ? (
          <>
            <FormField
              id="tx-monto"
              label={
                config.type === "INGRESO"
                  ? "Monto recibido (COP)"
                  : "Monto pagado (COP)"
              }
              type="number"
              inputMode="decimal"
              min="0"
              step="0.01"
              value={values.monto}
              onChange={(e) => set("monto", e.target.value)}
              error={errors.monto}
              hint={
                config.insumo !== "hidden" &&
                values.cantidad &&
                Number(values.cantidad) > 0 &&
                values.monto
                  ? `Precio unitario: ${formatMoney(Number(values.monto) / Number(values.cantidad))} / ${unitLabel}`
                  : undefined
              }
            />
            <FormField
              id="tx-fecha"
              label="Fecha"
              type="date"
              max={today()}
              value={values.fecha}
              onChange={(e) => set("fecha", e.target.value)}
              error={errors.fecha}
            />
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="tx-descripcion">
                {config.tipoServicio !== "hidden"
                  ? "Detalles que afectaron el costo (opcional)"
                  : "Descripción (opcional)"}
              </Label>
              <Textarea
                id="tx-descripcion"
                rows={2}
                placeholder={
                  config.tipoServicio !== "hidden"
                    ? "Ej.: el tornillo no quería salir, se necesitaron 2 horas extra"
                    : undefined
                }
                value={values.descripcion}
                onChange={(e) => set("descripcion", e.target.value)}
              />
            </div>
            <FileUpload
              className="sm:col-span-2"
              label="Factura (opcional)"
              purpose="INVOICE"
              value={
                factura === undefined
                  ? (transaction?.facturaUrl ?? null)
                  : (factura?.previewUrl ?? null)
              }
              onChange={setFactura}
              disabled={mutation.isPending || offline}
            />
          </>
        ) : null}
      </div>

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          Cancelar
        </Button>
        <Button
          type="submit"
          disabled={mutation.isPending || !config || (editing && offline)}
        >
          {mutation.isPending
            ? "Guardando…"
            : editing
              ? "Guardar cambios"
              : offline
                ? "Guardar sin conexión"
                : "Registrar"}
        </Button>
      </DialogFooter>

      <InsumoQuickCreate
        request={quickInsumo}
        onDone={() => setQuickInsumo(null)}
      />
    </form>
  );
}
