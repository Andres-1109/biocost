"use client";

import { Building2, ChevronRight } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import type { MembershipSummary } from "@/lib/auth/types";
import { cn } from "@/lib/utils";

export const ROLE_LABEL = { ADMIN: "Administrador", OPERADOR: "Operador" };

interface MembershipListProps {
  memberships: MembershipSummary[];
  onSelect: (membershipId: string) => void;
  disabled?: boolean;
  activeMembershipId?: string;
}

/** Company picker used after login and by the company switcher. */
export function MembershipList({
  memberships,
  onSelect,
  disabled,
  activeMembershipId,
}: MembershipListProps) {
  return (
    <ul className="space-y-2">
      {memberships.map((m) => (
        <li key={m.membershipId}>
          <button
            type="button"
            disabled={disabled}
            onClick={() => onSelect(m.membershipId)}
            className={cn(
              "flex w-full items-center gap-3 rounded-lg border bg-card p-3 text-left transition hover:scale-[1.01] hover:border-sign-blue hover:bg-accent disabled:pointer-events-none disabled:opacity-60",
              m.membershipId === activeMembershipId && "border-sign-blue",
            )}
          >
            <Building2 className="size-5 shrink-0 text-primary" aria-hidden />
            <span className="min-w-0 flex-1">
              <span className="block truncate font-medium">
                {m.companyName}
              </span>
            </span>
            <Badge variant={m.role === "ADMIN" ? "default" : "secondary"}>
              {ROLE_LABEL[m.role]}
            </Badge>
            <ChevronRight
              className="size-4 text-muted-foreground"
              aria-hidden
            />
          </button>
        </li>
      ))}
    </ul>
  );
}
