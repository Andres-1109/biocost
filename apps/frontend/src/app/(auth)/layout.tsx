import Image from "next/image";
import { BubbleBackground } from "@/components/brand/bubble-background";

/** Brand moment shared by login, register, and password recovery. */
export default function AuthLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <main className="relative flex flex-1 items-center justify-center overflow-hidden bg-linear-to-b from-bubble to-white px-4 py-12">
      <BubbleBackground />
      <div className="relative w-full max-w-md">
        {/* Plank-toned band behind the logo, echoing the carved sign */}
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
        <div className="rounded-b-xl border border-t-0 bg-card p-6 shadow-sm">
          {children}
        </div>
      </div>
    </main>
  );
}
