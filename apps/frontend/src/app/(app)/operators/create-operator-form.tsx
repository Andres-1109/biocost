"use client";

import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import type { z } from "zod";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { membershipsApi } from "@/lib/auth/auth-api";
import { createOperatorSchema } from "@/lib/auth/schemas";
import { getErrorMessage } from "@/lib/http-client";

type Values = z.infer<typeof createOperatorSchema>;

export const MEMBERS_QUERY_KEY = ["memberships"];

/**
 * HU-06. An email that already has a Biocost account only gets access to this
 * company (its password is never touched); a new one needs name + initial
 * password.
 */
export function CreateOperatorForm() {
  const queryClient = useQueryClient();
  const {
    register,
    handleSubmit,
    reset,
    control,
    setValue,
    formState: { errors },
  } = useForm<Values>({
    resolver: zodResolver(createOperatorSchema),
    defaultValues: { isNewUser: true },
  });
  const isNewUser = useWatch({ control, name: "isNewUser" });

  const mutation = useMutation({
    mutationFn: (values: Values) =>
      membershipsApi.createOperator({
        email: values.email,
        ...(values.isNewUser
          ? { name: values.name, password: values.password }
          : {}),
      }),
    onSuccess: (member) => {
      toast.success(`${member.name} ahora es operador de la empresa`);
      reset({ email: "", name: "", password: "", isNewUser: true });
      void queryClient.invalidateQueries({ queryKey: MEMBERS_QUERY_KEY });
    },
    onError: (e) => toast.error(getErrorMessage(e)),
  });

  return (
    <form
      onSubmit={handleSubmit((values) => mutation.mutate(values))}
      className="space-y-4"
      noValidate
    >
      <FormField
        id="op-email"
        label="Correo del operador"
        type="email"
        autoComplete="off"
        error={errors.email?.message}
        {...register("email")}
      />

      <div className="flex items-center gap-2">
        <Switch
          id="op-new-user"
          checked={isNewUser}
          onCheckedChange={(checked) => setValue("isNewUser", checked)}
        />
        <Label htmlFor="op-new-user">Es un usuario nuevo en Biocost</Label>
      </div>

      {isNewUser ? (
        <>
          <FormField
            id="op-name"
            label="Nombre"
            autoComplete="off"
            error={errors.name?.message}
            {...register("name")}
          />
          <FormField
            id="op-password"
            label="Contraseña inicial"
            type="password"
            autoComplete="new-password"
            hint="Compártela con el operador; podrá cambiarla en Ajustes"
            error={errors.password?.message}
            {...register("password")}
          />
        </>
      ) : (
        <p className="text-xs text-muted-foreground">
          Si ya tiene cuenta, conservará su contraseña y verá esta empresa en su
          selector.
        </p>
      )}

      <Button type="submit" disabled={mutation.isPending}>
        {mutation.isPending ? "Agregando…" : "Agregar operador"}
      </Button>
    </form>
  );
}
