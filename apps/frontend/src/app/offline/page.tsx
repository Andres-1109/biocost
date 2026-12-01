import Link from "next/link";
import { WifiOff } from "lucide-react";
import { BubbleBackground } from "@/components/brand/bubble-background";
import { Button } from "@/components/ui/button";

/** Served by the service worker for screens never opened while online. */
export default function OfflinePage() {
  return (
    <main className="relative flex min-h-screen items-center justify-center overflow-hidden bg-linear-to-b from-bubble to-white px-4">
      <BubbleBackground />
      <div className="relative max-w-md space-y-4 text-center">
        <WifiOff className="mx-auto size-10 text-primary" aria-hidden />
        <h1 className="text-xl font-semibold text-primary">
          Esta pantalla no está disponible sin conexión
        </h1>
        <p className="text-sm text-muted-foreground">
          Todavía no se había abierto con internet en este dispositivo. Puedes
          seguir registrando transacciones: se guardan aquí y se sincronizan
          solas al volver la conexión.
        </p>
        <div className="flex flex-wrap justify-center gap-2">
          <Button render={<Link href="/transactions" />}>
            Ir a transacciones
          </Button>
          <Button variant="outline" render={<Link href="/inventory" />}>
            Ver inventario
          </Button>
        </div>
      </div>
    </main>
  );
}
