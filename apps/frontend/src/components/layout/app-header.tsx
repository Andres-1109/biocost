"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";

const NAV = [
  { href: "/dashboard", label: "Dashboard" },
  { href: "/companies", label: "Empresas" },
  { href: "/farms", label: "Granjas" },
  { href: "/cycles", label: "Ciclos" },
  { href: "/transactions", label: "Transacciones" },
  { href: "/inventory", label: "Inventario" },
  { href: "/settings", label: "Ajustes" },
];

export function AppHeader() {
  const pathname = usePathname();

  return (
    <header className="border-b border-fish-light bg-white">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-6 gap-y-2 px-4 py-2">
        <Link href="/dashboard" aria-label="Biocost">
          <Image
            src="/brand/biocost-logo.png"
            alt="Biocost"
            width={2318}
            height={464}
            priority
            className="h-10 w-auto"
          />
        </Link>
        <nav className="flex flex-wrap gap-1 text-sm">
          {NAV.map(({ href, label }) => {
            const active = pathname.startsWith(href);
            return (
              <Link
                key={href}
                href={href}
                aria-current={active ? "page" : undefined}
                className={`rounded-md px-3 py-1.5 font-medium transition ${
                  active
                    ? "bg-primary text-primary-foreground"
                    : "text-fish-charcoal-soft hover:bg-bubble hover:text-primary"
                }`}
              >
                {label}
              </Link>
            );
          })}
        </nav>
      </div>
    </header>
  );
}
