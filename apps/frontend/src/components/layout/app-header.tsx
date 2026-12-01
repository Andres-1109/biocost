"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import {
  Building2,
  Check,
  ChevronDown,
  LogOut,
  Settings,
  UserRound,
} from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/components/auth/auth-provider";
import { ROLE_LABEL } from "@/components/auth/membership-list";
import { InstallButton } from "@/components/pwa/install-button";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { getErrorMessage } from "@/lib/http-client";

const NAV = [
  { href: "/dashboard", label: "Dashboard" },
  { href: "/companies", label: "Empresa" },
  { href: "/farms", label: "Granjas" },
  { href: "/cycles", label: "Ciclos" },
  { href: "/transactions", label: "Transacciones" },
  { href: "/inventory", label: "Inventario" },
  { href: "/catalogs", label: "Catálogos" },
  { href: "/operators", label: "Operadores", adminOnly: true },
  { href: "/audit", label: "Auditoría", adminOnly: true },
];

export function AppHeader() {
  const pathname = usePathname();
  const router = useRouter();
  const { user, membership, memberships, selectMembership, logout } = useAuth();
  const [switching, setSwitching] = useState(false);
  const isAdmin = membership?.role === "ADMIN";

  async function switchCompany(membershipId: string) {
    if (membershipId === membership?.membershipId) return;
    setSwitching(true);
    try {
      await selectMembership(membershipId);
      router.push("/dashboard");
    } catch (e) {
      toast.error(getErrorMessage(e, "No fue posible cambiar de empresa"));
    } finally {
      setSwitching(false);
    }
  }

  async function handleLogout() {
    await logout();
    router.replace("/login");
  }

  return (
    <header className="border-b bg-card">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2">
        <Link href="/dashboard" aria-label="Biocost" className="shrink-0">
          <Image
            src="/brand/biocost-logo.png"
            alt="Biocost"
            width={2318}
            height={464}
            priority
            className="h-10 w-auto"
          />
        </Link>

        {/* Active company + switcher */}
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <Button
                variant="outline"
                className="max-w-64"
                disabled={switching}
                aria-label="Cambiar de empresa"
              />
            }
          >
            <Building2 data-icon="inline-start" className="text-primary" />
            <span className="truncate">{membership?.companyName}</span>
            {memberships.length > 1 ? <ChevronDown /> : null}
          </DropdownMenuTrigger>
          <DropdownMenuContent className="w-64">
            <DropdownMenuGroup>
              <DropdownMenuLabel>
                {memberships.length > 1 ? "Cambiar de empresa" : "Tu empresa"}
              </DropdownMenuLabel>
              {memberships.map((m) => (
                <DropdownMenuItem
                  key={m.membershipId}
                  onClick={() => void switchCompany(m.membershipId)}
                >
                  <span className="min-w-0 flex-1 truncate">
                    {m.companyName}
                  </span>
                  <span className="text-xs text-muted-foreground">
                    {ROLE_LABEL[m.role]}
                  </span>
                  {m.membershipId === membership?.membershipId ? (
                    <Check className="text-primary" />
                  ) : null}
                </DropdownMenuItem>
              ))}
            </DropdownMenuGroup>
          </DropdownMenuContent>
        </DropdownMenu>

        <nav className="order-last -mx-1 flex w-full gap-1 overflow-x-auto pb-1 text-sm">
          {NAV.filter((item) => !item.adminOnly || isAdmin).map(
            ({ href, label }) => {
              const active = pathname.startsWith(href);
              return (
                <Link
                  key={href}
                  href={href}
                  aria-current={active ? "page" : undefined}
                  className={`shrink-0 rounded-md px-3 py-1.5 font-medium transition ${
                    active
                      ? "bg-primary text-primary-foreground"
                      : "text-fish-charcoal-soft hover:bg-bubble hover:text-primary"
                  }`}
                >
                  {label}
                </Link>
              );
            },
          )}
        </nav>

        <div className="ml-auto">
          <InstallButton />
        </div>

        {/* User menu */}
        <DropdownMenu>
          <DropdownMenuTrigger
            render={<Button variant="ghost" aria-label="Menú de usuario" />}
          >
            <UserRound data-icon="inline-start" />
            <span className="hidden max-w-40 truncate sm:inline">
              {user?.name}
            </span>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-56">
            <DropdownMenuGroup>
              <DropdownMenuLabel>
                <span className="block truncate">{user?.name}</span>
                <span className="block truncate text-xs font-normal text-muted-foreground">
                  {user?.email}
                </span>
              </DropdownMenuLabel>
            </DropdownMenuGroup>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={() => router.push("/settings")}>
              <Settings />
              Ajustes y contraseña
            </DropdownMenuItem>
            <DropdownMenuItem
              variant="destructive"
              onClick={() => void handleLogout()}
            >
              <LogOut />
              Cerrar sesión
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </header>
  );
}
