"use client";

import { Bell, Languages, MessageCircle, Plus, Search } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { labels } from "@/lib/i18n/labels";
import { cn } from "@/lib/utils";
import { CommandPalette } from "./command-palette";
import { ThemeToggle } from "./theme-toggle";

export function Topbar({ userArea, notifications }: { userArea?: ReactNode; notifications?: ReactNode }) {
  const [paletteOpen, setPaletteOpen] = useState(false);

  return (
    <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-4 border-b bg-background/95 px-4 backdrop-blur">
      {/* Start (right in RTL): quick add + search */}
      <div className="flex items-center gap-1.5">
        <IconButton label={labels.common.quickAdd}>
          <Plus className="size-4" />
        </IconButton>
        <button
          type="button"
          onClick={() => setPaletteOpen(true)}
          className="flex h-8 w-56 items-center gap-2 rounded-md px-2 text-sm text-muted-foreground hover:bg-accent"
        >
          <Search className="size-4" />
          <span className="flex-1 text-start">{labels.common.search} ...</span>
          <kbd className="rounded border bg-muted px-1.5 py-0.5 font-mono text-[10px]" dir="ltr">
            {labels.common.searchShortcut}
          </kbd>
        </button>
      </div>

      {/* End (left in RTL): theme, language, messages, notifications, user */}
      <div className="flex items-center gap-1">
        <ThemeToggle />
        <Tooltip>
          <TooltipTrigger
            render={
              <span
                aria-disabled
                className="inline-flex size-8 cursor-not-allowed items-center justify-center rounded-md text-muted-foreground/60"
              />
            }
          >
            <Languages className="size-4" />
          </TooltipTrigger>
          <TooltipContent>{labels.common.arabicOnly}</TooltipContent>
        </Tooltip>
        <IconButton label={labels.common.messages}>
          <MessageCircle className="size-4" />
        </IconButton>
        {notifications ?? (
          <IconButton label={labels.common.notifications}>
            <Bell className="size-4" />
          </IconButton>
        )}
        {userArea}
      </div>

      <CommandPalette open={paletteOpen} onOpenChange={setPaletteOpen} />
    </header>
  );
}

export function IconButton({
  label,
  children,
  className,
  onClick,
}: {
  label: string;
  children: ReactNode;
  className?: string;
  onClick?: () => void;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      className={cn(
        "relative inline-flex size-8 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground",
        className,
      )}
    >
      {children}
    </button>
  );
}
