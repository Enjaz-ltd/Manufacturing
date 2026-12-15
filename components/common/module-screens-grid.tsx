import type { LucideIcon } from "lucide-react";
import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import type { Tone } from "@/lib/types/common";
import { cn } from "@/lib/utils";
import { toneClasses } from "./status-badge";

export interface ModuleScreen {
  href: string;
  title: string;
  description: string;
  icon: LucideIcon;
  tone?: Tone;
  /** Headline metric for the card (e.g. a count) */
  metric?: ReactNode;
  disabled?: boolean;
}

/** Card grid of a module's screens on its landing page. */
export function ModuleScreensGrid({ screens, className }: { screens: ModuleScreen[]; className?: string }) {
  return (
    <div className={cn("grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4", className)}>
      {screens.map((s) => {
        const Icon = s.icon;
        const card = (
          <div
            className={cn(
              "group flex h-full items-start gap-3 rounded-xl border bg-card p-4 transition-colors",
              s.disabled ? "opacity-60" : "hover:border-primary/40 hover:bg-accent/40",
            )}
          >
            <span className={cn("inline-flex size-10 shrink-0 items-center justify-center rounded-lg", toneClasses[s.tone ?? "info"])}>
              <Icon className="size-5" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="flex items-center justify-between gap-2">
                <span className="font-semibold">{s.title}</span>
                {s.metric !== undefined && <span className="text-lg font-bold tabular-nums">{s.metric}</span>}
              </span>
              <span className="mt-0.5 block text-xs leading-relaxed text-muted-foreground">{s.description}</span>
            </span>
            {!s.disabled && (
              <ArrowLeft className="mt-1 size-4 shrink-0 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100" />
            )}
          </div>
        );
        return s.disabled ? (
          <div key={s.href}>{card}</div>
        ) : (
          <Link key={s.href} href={s.href}>
            {card}
          </Link>
        );
      })}
    </div>
  );
}
