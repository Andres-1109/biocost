import Image from "next/image";
import { BubbleBackground } from "@/components/brand/bubble-background";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export default function LoginPage() {
  return (
    <main className="relative flex flex-1 items-center justify-center overflow-hidden bg-linear-to-b from-bubble to-white px-4 py-12">
      <BubbleBackground />
      <div className="relative w-full max-w-md">
        {/* Brand moment: plank-toned band behind the logo */}
        <div className="rounded-t-xl bg-wood px-6 py-5">
          <Image
            src="/brand/biocost-logo.png"
            alt="Biocost"
            width={2318}
            height={464}
            priority
            className="mx-auto h-auto w-full"
          />
        </div>
        <form className="space-y-4 rounded-b-xl border border-t-0 bg-card p-6 shadow-sm">
          <h1 className="text-xl font-semibold text-primary">Iniciar sesión</h1>
          <div className="space-y-2">
            <Label htmlFor="email">Correo electrónico</Label>
            <Input id="email" type="email" autoComplete="email" disabled />
          </div>
          <div className="space-y-2">
            <Label htmlFor="password">Contraseña</Label>
            <Input
              id="password"
              type="password"
              autoComplete="current-password"
              disabled
            />
          </div>
          <Button type="submit" className="w-full" disabled>
            Entrar
          </Button>
          <p className="text-xs text-muted-foreground">
            La autenticación se conecta en la Etapa 3.
          </p>
        </form>
      </div>
    </main>
  );
}
