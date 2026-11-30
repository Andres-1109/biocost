import { RequireAuth } from "@/components/auth/route-guards";
import { AppHeader } from "@/components/layout/app-header";

/** Every authenticated screen (Stage 4 onward) lives inside this layout. */
export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <RequireAuth>
      <AppHeader />
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6">
        {children}
      </main>
    </RequireAuth>
  );
}
