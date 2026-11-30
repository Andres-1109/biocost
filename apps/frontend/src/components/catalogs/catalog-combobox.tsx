"use client";

import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from "@/components/ui/combobox";
import { catalogApi } from "@/lib/catalogs/api";
import type { CatalogEndpoint, CatalogItem } from "@/lib/catalogs/types";
import { useDebouncedValue } from "@/lib/use-debounced-value";

interface CreateOption {
  kind: "create";
  id: string;
  nombre: string;
}

type Option<T> = T | CreateOption;

const isCreate = <T,>(option: Option<T>): option is CreateOption =>
  (option as CreateOption).kind === "create";

interface CatalogComboboxProps<T extends CatalogItem> {
  endpoint: CatalogEndpoint;
  value: T | null;
  onChange: (item: T | null) => void;
  /**
   * Enables the inline "Crear «…»" option. Receives the typed name and
   * returns the created item (or null if the user cancelled).
   */
  onCreate?: (nombre: string) => Promise<T | null>;
  /** Extra search filters, e.g. { categoriaPadre: "ALIMENTO" }. */
  params?: Record<string, string>;
  placeholder?: string;
  id?: string;
  disabled?: boolean;
  invalid?: boolean;
  /** Optional secondary text per result (unit, category…). */
  describe?: (item: T) => string | null;
}

/**
 * Searchable, deduplicated catalog select (INSTRUCTIONS.md 4.3): the server
 * matches case/accent/spacing-insensitively and by similarity, so near-
 * duplicates surface before anyone creates a second copy. The "create" option
 * only appears when no entry has the same normalized name.
 */
export function CatalogCombobox<T extends CatalogItem>({
  endpoint,
  value,
  onChange,
  onCreate,
  params,
  placeholder = "Buscar…",
  id,
  disabled,
  invalid,
  describe,
}: CatalogComboboxProps<T>) {
  const [input, setInput] = useState(value?.nombre ?? "");
  const [open, setOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const query = useDebouncedValue(input.trim(), 250);
  const api = useMemo(() => catalogApi<T>(endpoint), [endpoint]);

  const search = useQuery({
    queryKey: ["catalog-search", endpoint, params ?? {}, query],
    queryFn: () => api.search(query, params),
    enabled: open,
    staleTime: 10_000,
  });

  const exact = search.data?.exactMatch ?? null;
  const results = search.data?.results ?? [];
  const typed = input.trim();
  // Don't offer "create" when the typed text is the current selection.
  const offerCreate =
    !!onCreate &&
    typed.length > 0 &&
    query === typed &&
    !search.isFetching &&
    exact === null &&
    typed !== value?.nombre;

  const items: Option<T>[] = [
    ...results,
    ...(offerCreate
      ? [{ kind: "create" as const, id: `create:${typed}`, nombre: typed }]
      : []),
  ];

  async function handleValueChange(option: Option<T> | null) {
    if (!option) {
      onChange(null);
      return;
    }
    if (!isCreate(option)) {
      onChange(option);
      return;
    }
    if (!onCreate) return;
    setCreating(true);
    try {
      const created = await onCreate(option.nombre);
      if (created) {
        onChange(created);
        setInput(created.nombre);
      }
    } finally {
      setCreating(false);
    }
  }

  return (
    <Combobox<Option<T>>
      items={items}
      filter={null}
      value={value}
      onValueChange={(option) => void handleValueChange(option)}
      inputValue={input}
      onInputValueChange={setInput}
      open={open}
      onOpenChange={setOpen}
      itemToStringLabel={(option) => option.nombre}
      isItemEqualToValue={(a, b) => a.id === b.id}
      disabled={disabled || creating}
    >
      <ComboboxInput
        id={id}
        placeholder={placeholder}
        aria-invalid={invalid ? true : undefined}
        className="w-full"
        showClear={!!value}
      />
      <ComboboxContent>
        <ComboboxEmpty>
          {search.isFetching
            ? "Buscando…"
            : exact && !exact.isActive
              ? `«${exact.nombre}» existe pero está desactivado. Un administrador puede reactivarlo.`
              : typed
                ? "Sin coincidencias"
                : "Escribe para buscar"}
        </ComboboxEmpty>
        <ComboboxList>
          {(option: Option<T>) =>
            isCreate(option) ? (
              <ComboboxItem key={option.id} value={option}>
                <Plus className="text-primary" />
                <span>
                  Crear «<strong>{option.nombre}</strong>»
                </span>
              </ComboboxItem>
            ) : (
              <ComboboxItem key={option.id} value={option}>
                <span className="min-w-0 flex-1 truncate">{option.nombre}</span>
                {describe?.(option) ? (
                  <span className="text-xs text-muted-foreground">
                    {describe(option)}
                  </span>
                ) : null}
              </ComboboxItem>
            )
          }
        </ComboboxList>
      </ComboboxContent>
    </Combobox>
  );
}
