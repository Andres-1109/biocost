"use client";

import { useEffect, useId, useRef, useState } from "react";
import { isAxiosError } from "axios";
import { FileText, Upload, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { cn } from "@/lib/utils";
import {
  UPLOAD_RULES,
  uploadFile,
  validateFile,
  type UploadPurpose,
  type UploadedFile,
} from "@/lib/uploads";

interface FileUploadProps {
  purpose: UploadPurpose;
  /**
   * Signed preview URL of the currently stored file (the API resolves stored
   * keys into these), or null when there is none.
   */
  value?: string | null;
  /** Called with the uploaded file, or null when the user removes it. */
  onChange: (file: UploadedFile | null) => void;
  label?: string;
  disabled?: boolean;
  className?: string;
}

type State =
  | { status: "idle" }
  | { status: "uploading"; progress: number; name: string }
  | { status: "error"; message: string };

function uploadErrorMessage(error: unknown): string {
  if (isAxiosError(error)) {
    const apiMessage = (error.response?.data as { message?: string })?.message;
    if (apiMessage) return apiMessage;
    if (!error.response)
      return "Sin conexión. Revisa tu red e intenta de nuevo.";
  }
  return "No se pudo subir el archivo. Intenta de nuevo.";
}

// Signed URLs carry a query string, so test the path only.
function isImageUrl(url: string): boolean {
  try {
    return /\.(png|jpe?g|webp)$/i.test(new URL(url).pathname);
  } catch {
    return false;
  }
}

/**
 * Generic upload field: presigned URL from the backend, direct PUT to storage,
 * progress and errors. Reused for company logos (Stage 4) and invoices (Stage 7).
 */
export function FileUpload({
  purpose,
  value,
  onChange,
  label,
  disabled,
  className,
}: FileUploadProps) {
  const inputId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const [state, setState] = useState<State>({ status: "idle" });
  const rule = UPLOAD_RULES[purpose];

  useEffect(() => () => abortRef.current?.abort(), []);

  async function handleFile(file: File) {
    const invalid = validateFile(file, purpose);
    if (invalid) {
      setState({ status: "error", message: invalid });
      return;
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setState({ status: "uploading", progress: 0, name: file.name });

    try {
      const uploaded = await uploadFile(file, purpose, {
        signal: controller.signal,
        onProgress: (progress) =>
          setState({ status: "uploading", progress, name: file.name }),
      });
      setState({ status: "idle" });
      onChange(uploaded);
    } catch (error) {
      if (controller.signal.aborted) return;
      setState({ status: "error", message: uploadErrorMessage(error) });
    } finally {
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  const uploading = state.status === "uploading";

  return (
    <div className={cn("space-y-2", className)}>
      {label ? (
        <label htmlFor={inputId} className="block text-sm font-medium">
          {label}
        </label>
      ) : null}

      {value && !uploading ? (
        <div className="flex items-center gap-3 rounded-lg border bg-card p-2">
          {isImageUrl(value) ? (
            // eslint-disable-next-line @next/next/no-img-element -- signed storage URL
            <img
              src={value}
              alt=""
              className="size-12 rounded-md border object-contain"
            />
          ) : (
            <FileText className="size-8 text-primary" aria-hidden />
          )}
          <a
            href={value}
            target="_blank"
            rel="noopener noreferrer"
            className="min-w-0 flex-1 truncate text-sm text-primary underline-offset-4 hover:underline"
          >
            Ver archivo
          </a>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label="Quitar archivo"
            disabled={disabled}
            onClick={() => onChange(null)}
          >
            <X />
          </Button>
        </div>
      ) : null}

      <input
        ref={inputRef}
        id={inputId}
        type="file"
        accept={rule.contentTypes.join(",")}
        className="sr-only"
        disabled={disabled || uploading}
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) void handleFile(file);
        }}
      />

      {uploading ? (
        <div
          className="space-y-1.5 rounded-lg border bg-card p-3"
          aria-live="polite"
        >
          <div className="flex justify-between gap-2 text-sm">
            <span className="truncate">{state.name}</span>
            <span className="tabular-nums text-muted-foreground">
              {state.progress}%
            </span>
          </div>
          <Progress value={state.progress} aria-label="Progreso de subida" />
          <Button
            type="button"
            variant="ghost"
            size="xs"
            onClick={() => {
              abortRef.current?.abort();
              setState({ status: "idle" });
            }}
          >
            Cancelar
          </Button>
        </div>
      ) : (
        <Button
          type="button"
          variant="outline"
          disabled={disabled}
          onClick={() => inputRef.current?.click()}
        >
          <Upload data-icon="inline-start" />
          {value ? "Reemplazar archivo" : "Seleccionar archivo"}
        </Button>
      )}

      <p className="text-xs text-muted-foreground">
        {rule.formats} · máximo {rule.maxBytes / (1024 * 1024)} MB
      </p>

      {state.status === "error" ? (
        <p role="alert" className="text-sm text-destructive">
          {state.message}
        </p>
      ) : null}
    </div>
  );
}
