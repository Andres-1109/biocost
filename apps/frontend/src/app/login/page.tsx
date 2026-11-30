import Image from "next/image";
import { BubbleBackground } from "@/components/brand/bubble-background";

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
        <div className="rounded-b-xl border border-t-0 border-fish-light bg-white p-6 shadow-sm">
          <h1 className="text-xl font-semibold text-primary-dark">
            Iniciar sesión
          </h1>
          <p className="mt-2 text-sm text-fish-charcoal-soft">
            El formulario de acceso llega en la Etapa 3.
          </p>
        </div>
      </div>
    </main>
  );
}
