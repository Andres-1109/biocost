"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import type { z } from "zod";
import { useAuth } from "@/components/auth/auth-provider";
import { GuestOnly } from "@/components/auth/route-guards";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { registerSchema } from "@/lib/auth/schemas";
import { getErrorMessage } from "@/lib/http-client";

type Values = z.infer<typeof registerSchema>;

export default function RegisterPage() {
  const { register: registerAccount } = useAuth();
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<Values>({ resolver: zodResolver(registerSchema) });

  const onSubmit = handleSubmit(
    async ({ name, email, password, companyName }) => {
      setError(null);
      try {
        await registerAccount({ name, email, password, companyName });
        router.replace("/dashboard");
      } catch (e) {
        setError(getErrorMessage(e, "No fue posible crear la cuenta"));
      }
    },
  );

  return (
    <GuestOnly>
      <form onSubmit={onSubmit} className="space-y-4" noValidate>
        <div>
          <h1 className="text-xl font-semibold text-primary">Crear cuenta</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Registra tu empresa; quedarás como su administrador.
          </p>
        </div>
        {error ? (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        ) : null}
        <FormField
          id="companyName"
          label="Nombre de la empresa"
          autoComplete="organization"
          error={errors.companyName?.message}
          {...register("companyName")}
        />
        <FormField
          id="name"
          label="Tu nombre"
          autoComplete="name"
          error={errors.name?.message}
          {...register("name")}
        />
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
          {isSubmitting ? "Creando cuenta…" : "Crear cuenta"}
        </Button>
        <p className="text-center text-sm text-muted-foreground">
          ¿Ya tienes cuenta?{" "}
          <Link href="/login" className="text-primary hover:underline">
            Inicia sesión
          </Link>
        </p>
      </form>
    </GuestOnly>
  );
}
