"use client";

import { useMemo, useState, type ReactNode } from "react";
import { Controller, useForm } from "react-hook-form";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { History, Pencil, Plus } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/components/auth/auth-provider";
import { EmptyState } from "@/components/brand/empty-state";
import { CatalogCombobox } from "@/components/catalogs/catalog-combobox";
import { PriceHistoryDialog } from "@/components/catalogs/price-history-dialog";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { DataBoundary } from "@/components/ui/data-boundary";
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
import { Switch } from "@/components/ui/switch";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { catalogApi, catalogQueryKey } from "@/lib/catalogs/api";
import type { CatalogEndpoint, CatalogItem } from "@/lib/catalogs/types";
import { getErrorMessage } from "@/lib/http-client";

/** One extra form field of a catalog (besides "nombre"). */
export interface CatalogField<T> {
  name: Extract<keyof T, string>;
  label: string;
  kind: "text" | "tel" | "number" | "select";
  options?: { value: string; label: string }[];
  required?: boolean;
  hint?: string;
  /** Returns an error message, or null when valid. */
  validate?: (value: string) => string | null;
}

export interface CatalogColumn<T> {
  header: string;
  cell: (item: T) => ReactNode;
  className?: string;
}

interface CatalogManagerProps<T extends CatalogItem> {
  endpoint: CatalogEndpoint;
  /** Singular noun, lower case: "proveedor". */
  noun: string;
  /** Plural, capitalized: "Proveedores". */
  plural: string;
  description: string;
  fields: CatalogField<T>[];
  columns: CatalogColumn<T>[];
  /** Turns the form strings into the API body (numbers, nulls…). */
  toBody: (values: Record<string, string>) => Record<string, unknown>;
  /** Form defaults for a new item, besides nombre. */
  defaults: Record<string, string>;
  /** Strings for the edit form from an existing item. */
  toForm: (item: T) => Record<string, string>;
  describe?: (item: T) => string | null;
  hasPriceHistory?: boolean;
}

type FormValues = Record<string, string>;

/**
 * Generic list + search/create + edit + (de)activate screen shared by the
 * four catalogs. The top search box is the same deduplicated typeahead the
 * transaction form uses, so a near-duplicate is found before it's created.
 */
export function CatalogManager<T extends CatalogItem>({
  endpoint,
  noun,
  plural,
  description,
  fields,
  columns,
  toBody,
  defaults,
  toForm,
  describe,
  hasPriceHistory,
}: CatalogManagerProps<T>) {
  const { membership } = useAuth();
  const isAdmin = membership?.role === "ADMIN";
  const queryClient = useQueryClient();
  const api = useMemo(() => catalogApi<T>(endpoint), [endpoint]);

  const [showInactive, setShowInactive] = useState(false);
  const [form, setForm] = useState<{ item: T | null; nombre: string } | null>(
    null,
  );
  const [history, setHistory] = useState<T | null>(null);

  const list = useQuery({
    queryKey: [...catalogQueryKey(endpoint), { showInactive }],
    queryFn: () => api.list(showInactive),
  });

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: catalogQueryKey(endpoint) });
    void queryClient.invalidateQueries({
      queryKey: ["catalog-search", endpoint],
    });
  };

  const toggle = useMutation({
    mutationFn: (item: T) => api.setActive(item.id, !item.isActive),
    onSuccess: (item) => {
      toast.success(
        item.isActive
          ? `«${item.nombre}» reactivado`
          : `«${item.nombre}» desactivado`,
      );
      invalidate();
    },
    onError: (e) => toast.error(getErrorMessage(e)),
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <p className="max-w-2xl text-sm text-muted-foreground">{description}</p>
        <div className="flex items-center gap-2">
          <Switch
            id={`${endpoint}-inactive`}
            checked={showInactive}
            onCheckedChange={setShowInactive}
          />
          <Label htmlFor={`${endpoint}-inactive`}>Mostrar desactivados</Label>
        </div>
      </div>

      <div className="max-w-md space-y-1.5">
        <Label htmlFor={`${endpoint}-search`}>Buscar o crear {noun}</Label>
        <CatalogCombobox<T>
          id={`${endpoint}-search`}
          endpoint={endpoint}
          value={null}
          describe={describe}
          placeholder={`Escribe el nombre del ${noun}…`}
          onChange={(item) => {
            if (item && isAdmin) setForm({ item, nombre: item.nombre });
          }}
          onCreate={async (nombre) => {
            setForm({ item: null, nombre });
            return null;
          }}
        />
        <p className="text-xs text-muted-foreground">
          Encuentra nombres parecidos aunque cambien mayúsculas, tildes o
          espacios, para no duplicar.
        </p>
      </div>

      <Card>
        <CardContent>
          <DataBoundary
            isLoading={list.isLoading}
            error={list.error}
            onRetry={() => void list.refetch()}
          >
            {list.data?.length === 0 ? (
              <EmptyState
                title={`Aún no hay ${plural.toLowerCase()}`}
                description={`Créalos desde el buscador o con el botón «Nuevo ${noun}».`}
                action={
                  <Button onClick={() => setForm({ item: null, nombre: "" })}>
                    <Plus data-icon="inline-start" />
                    Nuevo {noun}
                  </Button>
                }
              />
            ) : (
              <>
                <div className="mb-3 flex justify-end">
                  <Button
                    size="sm"
                    onClick={() => setForm({ item: null, nombre: "" })}
                  >
                    <Plus data-icon="inline-start" />
                    Nuevo {noun}
                  </Button>
                </div>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Nombre</TableHead>
                      {columns.map((col) => (
                        <TableHead key={col.header} className={col.className}>
                          {col.header}
                        </TableHead>
                      ))}
                      <TableHead>Estado</TableHead>
                      <TableHead />
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {list.data?.map((item) => (
                      <TableRow
                        key={item.id}
                        className={item.isActive ? undefined : "opacity-60"}
                      >
                        <TableCell className="font-medium">
                          {item.nombre}
                        </TableCell>
                        {columns.map((col) => (
                          <TableCell key={col.header} className={col.className}>
                            {col.cell(item)}
                          </TableCell>
                        ))}
                        <TableCell>
                          {item.isActive ? (
                            <Badge variant="outline">Activo</Badge>
                          ) : (
                            <Badge variant="destructive">Desactivado</Badge>
                          )}
                        </TableCell>
                        <TableCell className="space-x-1 text-right whitespace-nowrap">
                          {hasPriceHistory && isAdmin ? (
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => setHistory(item)}
                            >
                              <History data-icon="inline-start" />
                              Precios
                            </Button>
                          ) : null}
                          {isAdmin && item.isActive ? (
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() =>
                                setForm({ item, nombre: item.nombre })
                              }
                            >
                              <Pencil data-icon="inline-start" />
                              Editar
                            </Button>
                          ) : null}
                          {isAdmin ? (
                            <Button
                              variant={
                                item.isActive ? "destructive" : "outline"
                              }
                              size="sm"
                              disabled={toggle.isPending}
                              onClick={() => toggle.mutate(item)}
                            >
                              {item.isActive ? "Desactivar" : "Reactivar"}
                            </Button>
                          ) : null}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </>
            )}
          </DataBoundary>
        </CardContent>
      </Card>

      <Dialog
        open={form !== null}
        onOpenChange={(open) => !open && setForm(null)}
      >
        <DialogContent>
          {form ? (
            <CatalogForm<T>
              key={form.item?.id ?? `new:${form.nombre}`}
              noun={noun}
              item={form.item}
              initialNombre={form.nombre}
              fields={fields}
              defaults={defaults}
              toForm={toForm}
              onSubmit={(values) =>
                form.item
                  ? api.update(form.item.id, toBody(values) as Partial<T>)
                  : api.create({
                      ...(toBody(values) as Partial<T>),
                      nombre: values.nombre,
                    })
              }
              onDone={(saved) => {
                toast.success(
                  form.item
                    ? `«${saved.nombre}» actualizado`
                    : `«${saved.nombre}» creado`,
                );
                invalidate();
                setForm(null);
              }}
              onCancel={() => setForm(null)}
            />
          ) : null}
        </DialogContent>
      </Dialog>

      {hasPriceHistory ? (
        <PriceHistoryDialog
          // Only insumos, especies and tipos de servicio set hasPriceHistory.
          endpoint={endpoint as Exclude<CatalogEndpoint, "proveedores">}
          item={history}
          onClose={() => setHistory(null)}
        />
      ) : null}
    </div>
  );
}

function CatalogForm<T extends CatalogItem>({
  noun,
  item,
  initialNombre,
  fields,
  defaults,
  toForm,
  onSubmit,
  onDone,
  onCancel,
}: {
  noun: string;
  item: T | null;
  initialNombre: string;
  fields: CatalogField<T>[];
  defaults: Record<string, string>;
  toForm: (item: T) => Record<string, string>;
  onSubmit: (values: FormValues) => Promise<T>;
  onDone: (saved: T) => void;
  onCancel: () => void;
}) {
  const [serverError, setServerError] = useState<string | null>(null);
  const {
    register,
    control,
    handleSubmit,
    formState: { errors },
  } = useForm<FormValues>({
    defaultValues: item
      ? { ...toForm(item), nombre: item.nombre }
      : { ...defaults, nombre: initialNombre },
  });

  const mutation = useMutation({
    mutationFn: onSubmit,
    onSuccess: onDone,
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
        <DialogTitle>{item ? `Editar ${noun}` : `Nuevo ${noun}`}</DialogTitle>
        <DialogDescription>
          Los nombres no se pueden repetir aunque cambien mayúsculas, tildes o
          espacios.
        </DialogDescription>
      </DialogHeader>

      {serverError ? (
        <Alert variant="destructive" role="alert">
          <AlertDescription>{serverError}</AlertDescription>
        </Alert>
      ) : null}

      <FormField
        id="catalog-nombre"
        label="Nombre"
        autoComplete="off"
        autoFocus
        error={errors.nombre?.message}
        {...register("nombre", {
          validate: (v) => (v.trim() ? true : "El nombre es obligatorio"),
        })}
      />

      {fields.map((field) => {
        const rules = {
          validate: (value: string) => {
            if (field.required && !value?.trim()) {
              return `${field.label} es obligatorio`;
            }
            return (value?.trim() && field.validate?.(value.trim())) || true;
          },
        };
        const id = `catalog-${field.name}`;
        if (field.kind === "select") {
          return (
            <div key={field.name} className="space-y-1.5">
              <Label htmlFor={id}>{field.label}</Label>
              <Controller
                control={control}
                name={field.name}
                rules={rules}
                render={({ field: f }) => (
                  <Select
                    value={f.value || null}
                    onValueChange={(v) => f.onChange(v ?? "")}
                    items={field.options}
                  >
                    <SelectTrigger
                      id={id}
                      className="w-full"
                      aria-invalid={errors[field.name] ? true : undefined}
                    >
                      <SelectValue placeholder="Selecciona…" />
                    </SelectTrigger>
                    <SelectContent>
                      {field.options?.map((o) => (
                        <SelectItem key={o.value} value={o.value}>
                          {o.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              />
              {errors[field.name] ? (
                <p className="text-xs text-destructive">
                  {errors[field.name]?.message}
                </p>
              ) : null}
            </div>
          );
        }
        return (
          <FormField
            key={field.name}
            id={id}
            label={field.label}
            type={
              field.kind === "tel"
                ? "tel"
                : field.kind === "number"
                  ? "number"
                  : "text"
            }
            step={field.kind === "number" ? "0.001" : undefined}
            min={field.kind === "number" ? 0 : undefined}
            inputMode={field.kind === "number" ? "decimal" : undefined}
            hint={field.hint}
            autoComplete="off"
            error={errors[field.name]?.message}
            {...register(field.name, rules)}
          />
        );
      })}

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onCancel}>
          Cancelar
        </Button>
        <Button type="submit" disabled={mutation.isPending}>
          {mutation.isPending ? "Guardando…" : "Guardar"}
        </Button>
      </DialogFooter>
    </form>
  );
}
