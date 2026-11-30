"use client";

import Link from "next/link";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import type { z } from "zod";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { authApi } from "@/lib/auth/auth-api";
import { forgotPasswordSchema } from "@/lib/auth/schemas";
import { getErrorMessage } from "@/lib/http-client";

type Values = z.infer<typeof forgotPasswordSchema>;

export default function ForgotPasswordPage() {
  const [sentMessage, setSentMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<Values>({ resolver: zodResolver(forgotPasswordSchema) });

  const onSubmit = handleSubmit(async ({ email }) => {
    setError(null);
    try {
      setSentMessage((await authApi.forgotPassword(email)).message);
    } catch (e) {
      setError(getErrorMessage(e));
    }
  });

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-semibold text-primary">
          Recuperar contraseña
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Te enviaremos un enlace válido por 30 minutos.
        </p>
      </div>

      {sentMessage ? (
        <Alert>
          <AlertDescription>{sentMessage}</AlertDescription>
        </Alert>
      ) : (
        <form onSubmit={onSubmit} className="space-y-4" noValidate>
          {error ? (
            <Alert variant="destructive">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          ) : null}
          <FormField
            id="email"
            label="Correo electrónico"
            type="email"
            autoComplete="email"
            error={errors.email?.message}
            {...register("email")}
          />
          <Button
            type="submit"
            size="lg"
            className="w-full"
            disabled={isSubmitting}
          >
            {isSubmitting ? "Enviando…" : "Enviar enlace"}
          </Button>
        </form>
      )}

      <Link
        href="/login"
        className="block text-center text-sm text-primary hover:underline"
      >
        Volver a iniciar sesión
      </Link>
    </div>
  );
}
