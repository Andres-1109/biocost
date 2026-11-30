"use client";

import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import type { z } from "zod";
import { useAuth } from "@/components/auth/auth-provider";
import { ROLE_LABEL } from "@/components/auth/membership-list";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { FormField } from "@/components/ui/form-field";
import { authApi } from "@/lib/auth/auth-api";
import { changePasswordSchema } from "@/lib/auth/schemas";
import { getErrorMessage } from "@/lib/http-client";

type Values = z.infer<typeof changePasswordSchema>;

export default function SettingsPage() {
  const { user, membership } = useAuth();
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<Values>({ resolver: zodResolver(changePasswordSchema) });

  const onSubmit = handleSubmit(async (values) => {
    try {
      const { message } = await authApi.changePassword(
        values.currentPassword,
        values.newPassword,
      );
      toast.success(message);
      reset();
    } catch (e) {
      toast.error(getErrorMessage(e, "No fue posible cambiar la contraseña"));
    }
  });

  return (
    <div className="space-y-6">
      <h1 className="text-xl font-semibold text-primary">Ajustes</h1>

      <div className="grid gap-6 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Perfil</CardTitle>
          </CardHeader>
          <CardContent>
            <dl className="space-y-3 text-sm">
              <div>
                <dt className="text-muted-foreground">Nombre</dt>
                <dd className="font-medium">{user?.name}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Correo</dt>
                <dd className="font-medium">{user?.email}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Empresa activa</dt>
                <dd className="font-medium">
                  {membership?.companyName} ·{" "}
                  {membership ? ROLE_LABEL[membership.role] : ""}
                </dd>
              </div>
            </dl>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Cambiar contraseña</CardTitle>
            <CardDescription>
              Cerraremos tus sesiones abiertas en otros dispositivos.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={onSubmit} className="space-y-4" noValidate>
              <FormField
                id="currentPassword"
                label="Contraseña actual"
                type="password"
                autoComplete="current-password"
                error={errors.currentPassword?.message}
                {...register("currentPassword")}
              />
              <FormField
                id="newPassword"
                label="Nueva contraseña"
                type="password"
                autoComplete="new-password"
                hint="Mínimo 8 caracteres, con letras y números"
                error={errors.newPassword?.message}
                {...register("newPassword")}
              />
              <FormField
                id="confirmPassword"
                label="Confirmar nueva contraseña"
                type="password"
                autoComplete="new-password"
                error={errors.confirmPassword?.message}
                {...register("confirmPassword")}
              />
              <Button type="submit" disabled={isSubmitting}>
                {isSubmitting ? "Guardando…" : "Cambiar contraseña"}
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
