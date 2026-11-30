"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { useAuth } from "@/components/auth/auth-provider";
import { MembershipList } from "@/components/auth/membership-list";
import { FishSpinner } from "@/components/brand/fish-spinner";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { getErrorMessage } from "@/lib/http-client";

/**
 * Shown only when login returns several active memberships. The selection
 * token lives in memory, so a reload sends the user back to login.
 */
export function SelectMembership() {
  const { pendingSelection, selectMembership, status } = useAuth();
  const router = useRouter();
  const next = useSearchParams().get("next");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (status === "authenticated" && !busy) router.replace("/dashboard");
    else if (status === "unauthenticated" && !pendingSelection) {
      router.replace("/login");
    }
  }, [status, pendingSelection, busy, router]);

  if (!pendingSelection) {
    return (
      <div className="flex justify-center py-8">
        <FishSpinner />
      </div>
    );
  }

  async function choose(membershipId: string) {
    setBusy(true);
    setError(null);
    try {
      await selectMembership(membershipId);
      router.replace(
        next?.startsWith("/") && !next.startsWith("//") ? next : "/dashboard",
      );
    } catch (e) {
      setError(getErrorMessage(e, "No fue posible entrar a esa empresa"));
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-semibold text-primary">
          Elige una empresa
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Tu usuario tiene acceso a varias empresas. Puedes cambiar luego desde
          el menú superior.
        </p>
      </div>
      {error ? (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}
      <MembershipList
        memberships={pendingSelection.memberships}
        onSelect={choose}
        disabled={busy}
      />
      <Link
        href="/login"
        className="block text-center text-sm text-primary hover:underline"
      >
        Usar otra cuenta
      </Link>
    </div>
  );
}
