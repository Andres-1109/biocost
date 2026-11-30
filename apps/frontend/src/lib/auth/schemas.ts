import { z } from "zod";

// Mirrors the backend rule in apps/backend/src/modules/auth/password.ts.
export const passwordSchema = z
  .string()
  .regex(
    /^(?=.*[A-Za-z])(?=.*\d).{8,72}$/,
    "Entre 8 y 72 caracteres, con letras y números",
  );

const email = z.email("Correo no válido").trim().toLowerCase();

export const loginSchema = z.object({
  email,
  password: z.string().min(1, "Ingresa tu contraseña"),
});

export const registerSchema = z
  .object({
    name: z.string().trim().min(1, "Ingresa tu nombre").max(120),
    companyName: z
      .string()
      .trim()
      .min(1, "Ingresa el nombre de tu empresa")
      .max(150),
    email,
    password: passwordSchema,
    confirmPassword: z.string(),
  })
  .refine((v) => v.password === v.confirmPassword, {
    path: ["confirmPassword"],
    message: "Las contraseñas no coinciden",
  });

export const forgotPasswordSchema = z.object({ email });

export const resetPasswordSchema = z
  .object({ password: passwordSchema, confirmPassword: z.string() })
  .refine((v) => v.password === v.confirmPassword, {
    path: ["confirmPassword"],
    message: "Las contraseñas no coinciden",
  });

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, "Ingresa tu contraseña actual"),
    newPassword: passwordSchema,
    confirmPassword: z.string(),
  })
  .refine((v) => v.newPassword === v.confirmPassword, {
    path: ["confirmPassword"],
    message: "Las contraseñas no coinciden",
  })
  .refine((v) => v.newPassword !== v.currentPassword, {
    path: ["newPassword"],
    message: "Debe ser diferente a la actual",
  });

export const createOperatorSchema = z
  .object({
    email,
    isNewUser: z.boolean(),
    name: z.string().trim().max(120).optional(),
    password: z.string().optional(),
  })
  .superRefine((v, ctx) => {
    if (!v.isNewUser) return;
    if (!v.name) {
      ctx.addIssue({
        code: "custom",
        path: ["name"],
        message: "Ingresa el nombre",
      });
    }
    if (!passwordSchema.safeParse(v.password ?? "").success) {
      ctx.addIssue({
        code: "custom",
        path: ["password"],
        message: "Entre 8 y 72 caracteres, con letras y números",
      });
    }
  });
