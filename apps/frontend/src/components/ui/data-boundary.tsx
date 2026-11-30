"use client";

import type { ReactNode } from "react";
import { FishSpinner } from "@/components/brand/fish-spinner";

interface DataBoundaryProps {
  isLoading: boolean;
  error?: unknown;
  onRetry?: () => void;
  children: ReactNode;
}

function errorMessage(error: unknown): string {
  if (typeof error === "object" && error !== null) {
    const e = error as {
      response?: { data?: { message?: string } };
      message?: string;
    };
    return e.response?.data?.message ?? e.message ?? "Ocurrió un error";
  }
  return "Ocurrió un error";
}

/** Shared loading/error wrapper for every data-fetching screen. */
export function DataBoundary({
  isLoading,
  error,
  onRetry,
  children,
}: DataBoundaryProps) {
  if (isLoading) {
    return (
      <div className="flex min-h-48 items-center justify-center">
        <FishSpinner />
      </div>
    );
  }

  if (error) {
    return (
      <div
        role="alert"
        className="mx-auto max-w-md rounded-lg border border-fish bg-white p-6 text-center"
      >
        <p className="font-medium text-fish-charcoal">{errorMessage(error)}</p>
        {onRetry ? (
          <button
            type="button"
            onClick={onRetry}
            className="mt-4 rounded-md bg-primary-dark px-4 py-2 text-sm font-medium text-white transition hover:bg-primary hover:scale-[1.02]"
          >
            Reintentar
          </button>
        ) : null}
      </div>
    );
  }

  return <>{children}</>;
}
