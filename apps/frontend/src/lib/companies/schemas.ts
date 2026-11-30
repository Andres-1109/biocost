import { z } from "zod";

// These mirror apps/backend/src/modules/companies/dto/update-company.dto.ts.
const optionalText = (max: number) => z.string().trim().max(max);

export const companySchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Ingresa el nombre de la empresa")
    .max(150, "Máximo 150 caracteres"),
  nit: z
    .string()
    .trim()
    .refine(
      (value) => value === "" || /^[0-9][0-9.-]{3,18}[0-9]$/.test(value),
      "Solo números, puntos y guion (5 a 20 caracteres)",
    ),
  address: optionalText(255),
  phone: z
    .string()
    .trim()
    .refine(
      (value) => value === "" || /^[0-9+()\-\s]{6,30}$/.test(value),
      "Solo números, espacios, +, ( ) y guion",
    ),
});

export const farmSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Ingresa el nombre de la finca")
    .max(120, "Máximo 120 caracteres"),
  location: z
    .string()
    .trim()
    .min(1, "Ingresa la ubicación")
    .max(255, "Máximo 255 caracteres"),
});
