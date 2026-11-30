"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import type { z } from "zod";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { authApi } from "@/lib/auth/auth-api";
import { resetPasswordSchema } from "@/lib/auth/schemas";
import { getErrorMessage } from "@/lib/http-client";

type Values = z.infer<typeof resetPasswordSchema>;

export function ResetPasswordForm() {
  const token = useSearchParams().get("token");
  const [done, setDone] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<Values>({ resolver: zodResolver(resetPasswordSchema) });

  const onSubmit = handleSubmit(async ({ password }) => {
    if (!token) return;
    setError(null);
    try {
      setDone((await authApi.resetPassword(token, password)).message);
    } catch (e) {
      setError(getErrorMessage(e));
    }
  });

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold text-primary">Nueva contraseña</h1>

      {!token ? (
        <Alert variant="destructive">
          <AlertDescription>
            El enlace está incompleto. Solicita uno nuevo.
          </AlertDescription>
        </Alert>
      ) : done ? (
        <Alert>
          <AlertDescription>{done}</AlertDescription>
        </Alert>
      ) : (
        <form onSubmit={onSubmit} className="space-y-4" noValidate>
          {error ? (
            <Alert variant="destructive">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          ) : null}
          <FormField
            id="password"
            label="Nueva contraseña"
            type="password"
            autoComplete="new-password"
            hint="Mínimo 8 caracteres, con letras y números"
            error={errors.password?.message}
            {...register("password")}
          />
          <FormField
            id="confirmPassword"
            label="Confirmar contraseña"
            type="password"
            autoComplete="new-password"
            error={errors.confirmPassword?.message}
            {...register("confirmPassword")}
          />
          <Button
            type="submit"
            size="lg"
            className="w-full"
            disabled={isSubmitting}
          >
            {isSubmitting ? "Guardando…" : "Guardar contraseña"}
          </Button>
        </form>
      )}

      <div className="flex justify-between text-sm">
        <Link href="/login" className="text-primary hover:underline">
          Iniciar sesión
        </Link>
        {!done ? (
          <Link
            href="/forgot-password"
            className="text-primary hover:underline"
          >
            Pedir otro enlace
          </Link>
        ) : null}
      </div>
    </div>
  );
}
