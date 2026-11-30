"use client";

import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import type { z } from "zod";
import { useAuth } from "@/components/auth/auth-provider";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { DataBoundary } from "@/components/ui/data-boundary";
import { FileUpload } from "@/components/ui/file-upload";
import { FormField } from "@/components/ui/form-field";
import { companiesApi } from "@/lib/companies/api";
import { companySchema } from "@/lib/companies/schemas";
import type { Company } from "@/lib/companies/types";
import { getErrorMessage } from "@/lib/http-client";
import type { UploadedFile } from "@/lib/uploads";

type Values = z.infer<typeof companySchema>;

export const COMPANY_QUERY_KEY = ["company"];

const toValues = (company: Company): Values => ({
  name: company.name,
  nit: company.nit ?? "",
  address: company.address ?? "",
  phone: company.phone ?? "",
});

function ReadOnlyProfile({ company }: { company: Company }) {
  const rows: [string, string | null][] = [
    ["Nombre", company.name],
    ["NIT", company.nit],
    ["Dirección", company.address],
    ["Teléfono", company.phone],
  ];
  return (
    <dl className="space-y-3 text-sm">
      {rows.map(([label, value]) => (
        <div key={label}>
          <dt className="text-muted-foreground">{label}</dt>
          <dd className="font-medium">{value || "—"}</dd>
        </div>
      ))}
    </dl>
  );
}

function CompanyForm({ company }: { company: Company }) {
  const queryClient = useQueryClient();
  // undefined = logo untouched, null = removed, object = newly uploaded.
  const [logo, setLogo] = useState<UploadedFile | null | undefined>(undefined);
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isDirty },
  } = useForm<Values>({
    resolver: zodResolver(companySchema),
    defaultValues: toValues(company),
  });

  const mutation = useMutation({
    mutationFn: (values: Values) =>
      companiesApi.updateMine({
        name: values.name,
        // Empty string clears the field on the server.
        nit: values.nit || null,
        address: values.address || null,
        phone: values.phone || null,
        ...(logo !== undefined ? { logoUrl: logo?.key ?? null } : {}),
      }),
    onSuccess: (updated) => {
      queryClient.setQueryData(COMPANY_QUERY_KEY, updated);
      reset(toValues(updated));
      setLogo(undefined);
      toast.success("Perfil de la empresa actualizado");
    },
    onError: (e) => toast.error(getErrorMessage(e)),
  });

  const logoPreview = logo === undefined ? company.logoUrl : logo?.previewUrl;
  const changed = isDirty || logo !== undefined;

  return (
    <form
      onSubmit={handleSubmit((values) => mutation.mutate(values))}
      className="space-y-4"
      noValidate
    >
      <FormField
        id="company-name"
        label="Nombre de la empresa"
        autoComplete="organization"
        error={errors.name?.message}
        {...register("name")}
      />
      <FormField
        id="company-nit"
        label="NIT"
        placeholder="900.123.456-7"
        hint="Opcional. Se guarda cifrado."
        error={errors.nit?.message}
        {...register("nit")}
      />
      <FormField
        id="company-address"
        label="Dirección"
        autoComplete="street-address"
        error={errors.address?.message}
        {...register("address")}
      />
      <FormField
        id="company-phone"
        label="Teléfono"
        type="tel"
        autoComplete="tel"
        error={errors.phone?.message}
        {...register("phone")}
      />
      <FileUpload
        label="Logo de la empresa"
        purpose="COMPANY_LOGO"
        value={logoPreview}
        onChange={setLogo}
        disabled={mutation.isPending}
      />
      <div className="flex gap-2">
        <Button type="submit" disabled={!changed || mutation.isPending}>
          {mutation.isPending ? "Guardando…" : "Guardar cambios"}
        </Button>
        {changed ? (
          <Button
            type="button"
            variant="ghost"
            disabled={mutation.isPending}
            onClick={() => {
              reset(toValues(company));
              setLogo(undefined);
            }}
          >
            Descartar
          </Button>
        ) : null}
      </div>
    </form>
  );
}

export default function CompanyPage() {
  const { membership } = useAuth();
  const isAdmin = membership?.role === "ADMIN";
  const company = useQuery({
    queryKey: COMPANY_QUERY_KEY,
    queryFn: companiesApi.getMine,
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-primary">Empresa</h1>
        <p className="text-sm text-muted-foreground">
          {isAdmin
            ? "Datos de tu empresa y su logo."
            : "Datos de la empresa. Solo un administrador puede editarlos."}
        </p>
      </div>

      <Card className="max-w-xl">
        <CardHeader>
          <CardTitle>Perfil</CardTitle>
          <CardDescription>
            El logo se guarda en un almacenamiento privado.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <DataBoundary
            isLoading={company.isLoading}
            error={company.error}
            onRetry={() => void company.refetch()}
          >
            {company.data ? (
              isAdmin ? (
                // Remount when the server copy changes so the form resets.
                <CompanyForm
                  key={company.data.updatedAt}
                  company={company.data}
                />
              ) : (
                <div className="space-y-4">
                  {company.data.logoUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element -- signed storage URL
                    <img
                      src={company.data.logoUrl}
                      alt={`Logo de ${company.data.name}`}
                      className="h-20 w-auto rounded-md border object-contain"
                    />
                  ) : null}
                  <ReadOnlyProfile company={company.data} />
                </div>
              )
            ) : null}
          </DataBoundary>
        </CardContent>
      </Card>
    </div>
  );
}
