import { z } from "zod";

const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Ingresa una fecha válida");

export const createCycleSchema = z.object({
  farmId: z.string().min(1, "Selecciona una finca"),
  name: z
    .string()
    .trim()
    .min(1, "Ingresa el nombre del ciclo")
    .max(120, "Máximo 120 caracteres"),
  fechaSiembra: isoDate,
});

export const closeCycleSchema = z.object({ fechaCosecha: isoDate });
