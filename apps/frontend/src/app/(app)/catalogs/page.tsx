"use client";

import { CatalogManager } from "@/components/catalogs/catalog-manager";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  CATEGORIA_INSUMO_LABEL,
  CATEGORIA_SERVICIO_LABEL,
  UNIDADES_MEDIDA,
  type CategoriaInsumo,
  type CategoriaServicio,
  type Especie,
  type Insumo,
  type Proveedor,
  type TipoServicio,
  type UnidadMedida,
} from "@/lib/catalogs/types";

const PHONE = /^[0-9+()\-\s]{6,30}$/;
const orNull = (value: string | undefined) => value?.trim() || null;

const threshold = (value: string) =>
  /^\d+(\.\d{1,3})?$/.test(value) ? null : "Número positivo, hasta 3 decimales";

function ProveedoresTab() {
  return (
    <CatalogManager<Proveedor>
      endpoint="proveedores"
      noun="proveedor"
      plural="Proveedores"
      description="Quién te vende alimento, químicos o alevinos, y quién presta servicios de mano de obra o mantenimiento."
      fields={[
        { name: "personaContacto", label: "Persona de contacto", kind: "text" },
        {
          name: "telefono",
          label: "Teléfono",
          kind: "tel",
          validate: (v) =>
            PHONE.test(v) ? null : "Solo números, espacios, +, ( ) y guion",
        },
        { name: "direccion", label: "Dirección", kind: "text" },
      ]}
      defaults={{ personaContacto: "", telefono: "", direccion: "" }}
      toForm={(p) => ({
        personaContacto: p.personaContacto ?? "",
        telefono: p.telefono ?? "",
        direccion: p.direccion ?? "",
      })}
      toBody={(v) => ({
        personaContacto: orNull(v.personaContacto),
        telefono: orNull(v.telefono),
        direccion: orNull(v.direccion),
      })}
      columns={[
        { header: "Contacto", cell: (p) => p.personaContacto ?? "—" },
        { header: "Teléfono", cell: (p) => p.telefono ?? "—" },
      ]}
      describe={(p) => p.personaContacto}
    />
  );
}

function InsumosTab() {
  return (
    <CatalogManager<Insumo>
      endpoint="insumos"
      noun="insumo"
      plural="Insumos"
      description="Alimento y químicos que compras para el inventario de la empresa. El umbral activa la alerta de stock bajo."
      fields={[
        {
          name: "categoriaPadre",
          label: "Categoría",
          kind: "select",
          required: true,
          options: Object.entries(CATEGORIA_INSUMO_LABEL).map(
            ([value, label]) => ({ value, label }),
          ),
        },
        {
          name: "unidadMedidaDefault",
          label: "Unidad de medida",
          kind: "select",
          required: true,
          options: UNIDADES_MEDIDA.map((u) => ({ value: u, label: u })),
        },
        {
          name: "umbralAlerta",
          label: "Alerta de stock bajo (opcional)",
          kind: "number",
          hint: "Avisa cuando el stock quede por debajo de este valor",
          validate: threshold,
        },
      ]}
      defaults={{
        categoriaPadre: "",
        unidadMedidaDefault: "kg",
        umbralAlerta: "",
      }}
      toForm={(i) => ({
        categoriaPadre: i.categoriaPadre,
        unidadMedidaDefault: i.unidadMedidaDefault,
        umbralAlerta:
          i.umbralAlerta === null ? "" : String(Number(i.umbralAlerta)),
      })}
      toBody={(v) => ({
        categoriaPadre: v.categoriaPadre as CategoriaInsumo,
        unidadMedidaDefault: v.unidadMedidaDefault as UnidadMedida,
        umbralAlerta: v.umbralAlerta?.trim() ? Number(v.umbralAlerta) : null,
      })}
      columns={[
        {
          header: "Categoría",
          cell: (i) => (
            <Badge variant="secondary">
              {CATEGORIA_INSUMO_LABEL[i.categoriaPadre]}
            </Badge>
          ),
        },
        { header: "Unidad", cell: (i) => i.unidadMedidaDefault },
        {
          header: "Alerta bajo",
          className: "text-right",
          cell: (i) =>
            i.umbralAlerta === null
              ? "—"
              : `${Number(i.umbralAlerta)} ${i.unidadMedidaDefault}`,
        },
      ]}
      describe={(i) =>
        `${CATEGORIA_INSUMO_LABEL[i.categoriaPadre]} · ${i.unidadMedidaDefault}`
      }
      hasPriceHistory
    />
  );
}

function EspeciesTab() {
  return (
    <CatalogManager<Especie>
      endpoint="especies"
      noun="especie"
      plural="Especies"
      description="Especies de peces que siembras (por ejemplo, «Mojarra roja»). Se usan en alevinos, ventas y mortalidad."
      fields={[]}
      defaults={{}}
      toForm={() => ({})}
      toBody={() => ({})}
      columns={[]}
      hasPriceHistory
    />
  );
}

function TiposServicioTab() {
  return (
    <CatalogManager<TipoServicio>
      endpoint="tipos-servicio"
      noun="tipo de servicio"
      plural="Tipos de servicio"
      description="Agrupa trabajos idénticos de mano de obra o mantenimiento (por ejemplo, «Apretar malla») para comparar su precio en el tiempo."
      fields={[
        {
          name: "categoriaPadre",
          label: "Categoría",
          kind: "select",
          required: true,
          options: Object.entries(CATEGORIA_SERVICIO_LABEL).map(
            ([value, label]) => ({ value, label }),
          ),
        },
      ]}
      defaults={{ categoriaPadre: "" }}
      toForm={(t) => ({ categoriaPadre: t.categoriaPadre })}
      toBody={(v) => ({
        categoriaPadre: v.categoriaPadre as CategoriaServicio,
      })}
      columns={[
        {
          header: "Categoría",
          cell: (t) => (
            <Badge variant="secondary">
              {CATEGORIA_SERVICIO_LABEL[t.categoriaPadre]}
            </Badge>
          ),
        },
      ]}
      describe={(t) => CATEGORIA_SERVICIO_LABEL[t.categoriaPadre]}
      hasPriceHistory
    />
  );
}

export default function CatalogsPage() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-primary">Catálogos</h1>
        <p className="text-sm text-muted-foreground">
          Listas compartidas que usan las compras, el inventario y los ciclos.
        </p>
      </div>
      <Tabs defaultValue="proveedores">
        <TabsList className="flex-wrap">
          <TabsTrigger value="proveedores">Proveedores</TabsTrigger>
          <TabsTrigger value="insumos">Insumos</TabsTrigger>
          <TabsTrigger value="especies">Especies</TabsTrigger>
          <TabsTrigger value="tipos-servicio">Tipos de servicio</TabsTrigger>
        </TabsList>
        <TabsContent value="proveedores" className="pt-4">
          <ProveedoresTab />
        </TabsContent>
        <TabsContent value="insumos" className="pt-4">
          <InsumosTab />
        </TabsContent>
        <TabsContent value="especies" className="pt-4">
          <EspeciesTab />
        </TabsContent>
        <TabsContent value="tipos-servicio" className="pt-4">
          <TiposServicioTab />
        </TabsContent>
      </Tabs>
    </div>
  );
}
