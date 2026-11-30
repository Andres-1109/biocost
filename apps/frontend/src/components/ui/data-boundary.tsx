"use client";

import type { ReactNode } from "react";
import { FishSpinner } from "@/components/brand/fish-spinner";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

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
      <Card role="alert" className="mx-auto max-w-md text-center">
        <CardContent className="flex flex-col items-center gap-4">
          <p className="font-medium">{errorMessage(error)}</p>
          {onRetry ? <Button onClick={onRetry}>Reintentar</Button> : null}
        </CardContent>
      </Card>
    );
  }

  return <>{children}</>;
}
