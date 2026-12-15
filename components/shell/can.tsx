"use client";

import type { ReactElement, ReactNode } from "react";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { labels } from "@/lib/i18n/labels";
import type { Permission } from "@/lib/permissions";
import { useCan } from "@/lib/store/session";

/**
 * Permission gate. Default mode "disable": renders `children(false)` wrapped in a
 * tooltip explaining why. Mode "hide": renders nothing when not allowed.
 */
export function Can({
  perm,
  mode = "disable",
  reason,
  children,
}: {
  perm: Permission;
  mode?: "disable" | "hide";
  reason?: string;
  children: (allowed: boolean) => ReactElement;
}): ReactNode {
  const allowed = useCan(perm);
  if (allowed) return children(true);
  if (mode === "hide") return null;
  return (
    <Tooltip>
      <TooltipTrigger render={<span className="inline-flex" />}>{children(false)}</TooltipTrigger>
      <TooltipContent>{reason ?? labels.common.notAllowed}</TooltipContent>
    </Tooltip>
  );
}
