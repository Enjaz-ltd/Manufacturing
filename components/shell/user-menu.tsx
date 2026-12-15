"use client";

import { useRouter } from "next/navigation";
import { LogOut, RotateCcw, UserRound } from "lucide-react";
import type { ReactNode } from "react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { labels, type RoleId } from "@/lib/i18n/labels";
import { ROLE_IDS, useSession } from "@/lib/store/session";
import { toast } from "sonner";

export function UserAvatar({ name, className = "size-8" }: { name: string; className?: string }) {
  const initials = name
    .replace(/^م\.\s*/, "")
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0])
    .join("");
  return (
    <span className={`relative inline-flex ${className} items-center justify-center rounded-full bg-brand-gradient text-xs font-semibold text-brand-foreground`}>
      {initials}
      <span className="absolute -bottom-0.5 -end-0.5 size-2.5 rounded-full border-2 border-background bg-success" />
    </span>
  );
}

/** Topbar user area: name + role, role switcher, reset data, logout. */
export function UserMenu({ onResetData, extraItems }: { onResetData?: () => void; extraItems?: ReactNode }) {
  const router = useRouter();
  const user = useSession((s) => s.user);
  const setRole = useSession((s) => s.setRole);

  return (
    <DropdownMenu>
      <DropdownMenuTrigger className="flex items-center gap-2 rounded-md px-1.5 py-1 hover:bg-accent">
        <UserAvatar name={user.name} />
        <span className="hidden flex-col items-start leading-tight sm:flex">
          <span className="text-[13px] font-medium">{user.name}</span>
          <span className="text-[11px] text-muted-foreground">{labels.roles[user.role]}</span>
        </span>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-60">
        <DropdownMenuGroup>
          <DropdownMenuLabel className="flex items-center gap-2">
            <UserRound className="size-4" />
            <span className="truncate">{user.username}</span>
          </DropdownMenuLabel>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuGroup>
          <DropdownMenuLabel>{labels.common.switchRole}</DropdownMenuLabel>
          <DropdownMenuRadioGroup
            value={user.role}
            onValueChange={(v) => {
              setRole(v as RoleId);
              toast.success(`${labels.common.switchRole}: ${labels.roles[v as RoleId]}`);
            }}
          >
            {ROLE_IDS.map((r) => (
              <DropdownMenuRadioItem key={r} value={r}>
                {labels.roles[r]}
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        {extraItems}
        {onResetData && (
          <DropdownMenuItem onClick={onResetData}>
            <RotateCcw />
            {labels.common.resetData}
          </DropdownMenuItem>
        )}
        <DropdownMenuItem variant="destructive" onClick={() => router.push("/login")}>
          <LogOut />
          {labels.common.logout}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
