"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { Command } from "@/components/ui/command";
import { labels } from "@/lib/i18n/labels";
import { navigation } from "@/lib/navigation";

/** Ctrl K palette. Phase 0: navigation search; Polish adds entity search. */
export function CommandPalette({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const router = useRouter();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        onOpenChange(!open);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onOpenChange]);

  const go = (href: string) => {
    onOpenChange(false);
    router.push(href);
  };

  return (
    <CommandDialog open={open} onOpenChange={onOpenChange} title={labels.common.search} description={labels.common.searchPlaceholder}>
      <Command>
        <CommandInput placeholder={labels.common.searchPlaceholder} />
        <CommandList>
          <CommandEmpty>{labels.common.noResults}</CommandEmpty>
          {navigation
            .filter((g) => g.key === "manufacturing" || g.key === "inventory")
            .map((g) => (
              <CommandGroup key={g.key} heading={g.label}>
                {g.children?.map((c) => (
                  <CommandItem key={c.href} value={`${g.label} ${c.label}`} onSelect={() => go(c.href)}>
                    <g.icon className="text-muted-foreground" />
                    {c.label}
                  </CommandItem>
                ))}
              </CommandGroup>
            ))}
        </CommandList>
      </Command>
    </CommandDialog>
  );
}
