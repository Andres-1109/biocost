"use client";

import { useEffect, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import { FishSpinner } from "@/components/brand/fish-spinner";
import { useAuth } from "@/components/auth/auth-provider";

function FullScreenSpinner() {
  return (
    <div className="flex flex-1 items-center justify-center py-24">
      <FishSpinner label="Cargando tu sesión…" />
    </div>
  );
}

/** Private screens: redirects to /login when there's no valid session. */
export function RequireAuth({ children }: { children: ReactNode }) {
  const { status } = useAuth();
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    if (status === "unauthenticated") {
      router.replace(`/login?next=${encodeURIComponent(pathname)}`);
    }
  }, [status, router, pathname]);

  if (status !== "authenticated") return <FullScreenSpinner />;
  return <>{children}</>;
}

/** Login/register/etc.: an authenticated user is sent into the app. */
export function GuestOnly({ children }: { children: ReactNode }) {
  const { status } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (status === "authenticated") router.replace("/dashboard");
  }, [status, router]);

  if (status !== "unauthenticated") return <FullScreenSpinner />;
  return <>{children}</>;
}

/** Hides admin-only screens from operators. */
export function RequireAdmin({ children }: { children: ReactNode }) {
  const { membership } = useAuth();
  const router = useRouter();
  const isAdmin = membership?.role === "ADMIN";

  useEffect(() => {
    if (membership && !isAdmin) router.replace("/dashboard");
  }, [membership, isAdmin, router]);

  if (!isAdmin) return <FullScreenSpinner />;
  return <>{children}</>;
}
