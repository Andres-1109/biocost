"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import type { z } from "zod";
import { useAuth } from "@/components/auth/auth-provider";
import { GuestOnly } from "@/components/auth/route-guards";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { loginSchema } from "@/lib/auth/schemas";
import { getErrorMessage } from "@/lib/http-client";

type Values = z.infer<typeof loginSchema>;

/** Only same-site relative paths, so `next` can't redirect off-site. */
function safeNext(next: string | null): string {
  return next && next.startsWith("/") && !next.startsWith("//")
    ? next
    : "/dashboard";
}

export function LoginForm() {
  const { login } = useAuth();
  const router = useRouter();
  const next = safeNext(useSearchParams().get("next"));
  const [error, setError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<Values>({ resolver: zodResolver(loginSchema) });

  const onSubmit = handleSubmit(async (values) => {
    setError(null);
    try {
      const result = await login(values.email, values.password);
      router.replace(
        result.requiresMembershipSelection
          ? `/select-membership?next=${encodeURIComponent(next)}`
          : next,
      );
    } catch (e) {
      setError(getErrorMessage(e, "No fue posible iniciar sesión"));
    }
  });

  return (
    <GuestOnly>
      <form onSubmit={onSubmit} className="space-y-4" noValidate>
        <h1 className="text-xl font-semibold text-primary">Iniciar sesión</h1>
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
        <FormField
          id="password"
          label="Contraseña"
          type="password"
          autoComplete="current-password"
          error={errors.password?.message}
          {...register("password")}
        />
        <Button
          type="submit"
          size="lg"
          className="w-full"
          disabled={isSubmitting}
        >
          {isSubmitting ? "Ingresando…" : "Entrar"}
        </Button>
        <div className="flex flex-wrap justify-between gap-2 text-sm">
          <Link
            href="/forgot-password"
            className="text-primary hover:underline"
          >
            ¿Olvidaste tu contraseña?
          </Link>
          <Link href="/register" className="text-primary hover:underline">
            Crear cuenta
          </Link>
        </div>
      </form>
    </GuestOnly>
  );
}
