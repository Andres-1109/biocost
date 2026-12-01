import { Suspense } from "react";
import { RequireAuth } from "@/components/auth/route-guards";
import { FishSpinner } from "@/components/brand/fish-spinner";
import { AppHeader } from "@/components/layout/app-header";
import { OfflineBanner } from "@/components/pwa/offline-banner";
import { SyncManager } from "@/components/pwa/sync-manager";

/**
 * Every authenticated screen (Stage 4 onward) lives inside this layout.
 * The shell reads the URL (usePathname), which dynamic routes such as
 * /cycles/[id] only know at request time, so it streams inside Suspense.
 */
export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense
      fallback={
        <div className="flex flex-1 items-center justify-center py-24">
          <FishSpinner />
        </div>
      }
    >
      <RequireAuth>
        <AppHeader />
        <OfflineBanner />
        <SyncManager />
        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6">
          {children}
        </main>
      </RequireAuth>
    </Suspense>
  );
}
