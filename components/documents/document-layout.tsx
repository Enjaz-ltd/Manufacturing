"use client";

import { useRouter } from "next/navigation";
import { ChevronDown, Ellipsis, FileText, type LucideIcon } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Breadcrumbs, type Crumb } from "@/components/shell/breadcrumbs";
import { buttonVariants } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { labels } from "@/lib/i18n/labels";
import type { Permission } from "@/lib/permissions";
import { useSession } from "@/lib/store/session";
import { roleHas } from "@/lib/permissions";
import { cn } from "@/lib/utils";

export interface DocAction {
  key: string;
  label: string;
  icon?: LucideIcon;
  onClick?: () => void;
  perm?: Permission;
  /** Disabled with this reason shown as a tooltip (e.g. wrong status) */
  disabledReason?: string | null;
  destructive?: boolean;
  hidden?: boolean;
  /** Visual separator before this item in menus */
  separatorBefore?: boolean;
}

export interface DocTab {
  key: string;
  label: string;
  icon?: LucideIcon;
  badge?: ReactNode;
  content: ReactNode;
  /** Button shown on the tab row when this tab is active (e.g. "+ إضافة سطر") */
  action?: ReactNode;
}

function useActionState(a: DocAction) {
  const role = useSession((s) => s.user.role);
  const overrides = useSession((s) => s.overrides);
  const allowed = a.perm ? roleHas(role, a.perm, overrides) : true;
  const reason = !allowed ? labels.common.notAllowed : (a.disabledReason ?? null);
  return { disabled: !!reason, reason };
}

/** Standalone toolbar button honoring permission + disabled reason. */
export function ActionButton({ action, variant = "outline", className }: { action: DocAction; variant?: "outline" | "default" | "brand" | "ghost" | "destructive"; className?: string }) {
  const { disabled, reason } = useActionState(action);
  if (action.hidden) return null;
  const Icon = action.icon;
  const btn = (
    <button
      type="button"
      disabled={disabled}
      onClick={action.onClick}
      className={cn(
        buttonVariants({ variant: variant === "brand" ? "default" : variant, size: "lg" }),
        variant === "brand" && "bg-brand text-brand-foreground hover:bg-brand/90",
        className,
      )}
    >
      {Icon && <Icon />}
      {action.label}
    </button>
  );
  if (!reason) return btn;
  return (
    <Tooltip>
      <TooltipTrigger render={<span className="inline-flex" />}>{btn}</TooltipTrigger>
      <TooltipContent>{reason}</TooltipContent>
    </Tooltip>
  );
}

function MenuAction({ action }: { action: DocAction }) {
  const { disabled, reason } = useActionState(action);
  if (action.hidden) return null;
  const Icon = action.icon;
  return (
    <>
      {action.separatorBefore && <DropdownMenuSeparator />}
      <DropdownMenuItem disabled={disabled} variant={action.destructive ? "destructive" : "default"} onClick={action.onClick} title={reason ?? undefined}>
        {Icon && <Icon />}
        <span className="flex flex-1 flex-col">
          <span className="whitespace-nowrap">{action.label}</span>
          {reason && <span className="max-w-64 text-[10px] leading-snug text-muted-foreground">{reason}</span>}
        </span>
      </DropdownMenuItem>
    </>
  );
}

/** "حفظ ▾" split button (navy) — primary action + secondary menu. */
function SplitButton({ primary, menu }: { primary: DocAction; menu?: DocAction[] }) {
  const { disabled, reason } = useActionState(primary);
  const Icon = primary.icon;
  const visibleMenu = menu?.filter((m) => !m.hidden) ?? [];
  const main = (
    <button
      type="button"
      disabled={disabled}
      onClick={primary.onClick}
      className={cn(
        buttonVariants({ size: "lg" }),
        "bg-brand text-brand-foreground hover:bg-brand/90",
        visibleMenu.length && "rounded-e-none",
      )}
    >
      {Icon && <Icon />}
      {primary.label}
    </button>
  );
  return (
    <div className="inline-flex">
      {reason ? (
        <Tooltip>
          <TooltipTrigger render={<span className="inline-flex" />}>{main}</TooltipTrigger>
          <TooltipContent>{reason}</TooltipContent>
        </Tooltip>
      ) : (
        main
      )}
      {visibleMenu.length > 0 && (
        <DropdownMenu>
          <DropdownMenuTrigger
            className={cn(buttonVariants({ size: "icon-lg" }), "rounded-s-none border-s border-brand-foreground/20 bg-brand text-brand-foreground hover:bg-brand/90")}
            aria-label={labels.common.actions}
          >
            <ChevronDown />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="min-w-52">
            {visibleMenu.map((m) => (
              <MenuAction key={m.key} action={m} />
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      )}
    </div>
  );
}

/**
 * Document screen in the style of the "مستند جديد" screenshot.
 * Sticky header: breadcrumbs + title (start) · summary · actions (end):
 * [التفاصيل] [··· إجراءات] [buttons…] [إغلاق] [primary ▾].
 */
export function DocumentLayout({
  title,
  crumbs,
  status,
  subtitle,
  summary,
  primary,
  primaryMenu,
  actions,
  buttons,
  closeHref,
  details,
  header,
  banner,
  tabs,
  defaultTab,
  children,
}: {
  title: ReactNode;
  crumbs?: Crumb[];
  status?: ReactNode;
  subtitle?: ReactNode;
  summary?: { label: string; value: ReactNode; unit?: string }[];
  primary?: DocAction;
  primaryMenu?: DocAction[];
  actions?: DocAction[];
  buttons?: DocAction[];
  /** Where "إغلاق" goes (defaults to history back) */
  closeHref?: string;
  /** Content of the "التفاصيل" side sheet */
  details?: ReactNode;
  header?: ReactNode;
  banner?: ReactNode;
  tabs?: DocTab[];
  defaultTab?: string;
  children?: ReactNode;
}) {
  const router = useRouter();
  const [tab, setTab] = useState(defaultTab ?? tabs?.[0]?.key);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const active = tabs?.find((t) => t.key === tab) ?? tabs?.[0];
  const visibleActions = actions?.filter((a) => !a.hidden) ?? [];

  return (
    <div className="flex flex-1 flex-col">
      <div className="sticky top-14 z-20 border-b bg-background/95 px-4 py-2.5 backdrop-blur">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <Breadcrumbs extra={crumbs} />
            <div className="mt-0.5 flex flex-wrap items-center gap-2">
              <h1 className="text-xl font-bold">{title}</h1>
              {status}
              {subtitle && <span className="text-xs text-muted-foreground">{subtitle}</span>}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {summary?.map((s) => (
              <div key={s.label} className="flex flex-col items-start px-2 leading-tight">
                <span className="text-[10px] text-muted-foreground">{s.label}</span>
                <span className="text-sm font-bold tabular-nums">
                  {s.unit && <span className="me-1 text-[10px] font-normal text-muted-foreground">{s.unit}</span>}
                  {s.value}
                </span>
              </div>
            ))}
            {details && (
              <button type="button" onClick={() => setDetailsOpen(true)} className={buttonVariants({ variant: "outline", size: "lg" })}>
                <FileText />
                {labels.common.details}
              </button>
            )}
            {visibleActions.length > 0 && (
              <DropdownMenu>
                <DropdownMenuTrigger className={buttonVariants({ variant: "outline", size: "lg" })}>
                  <Ellipsis />
                  {labels.common.actions}
                  <ChevronDown className="size-3.5" />
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="min-w-56">
                  {visibleActions.map((a) => (
                    <MenuAction key={a.key} action={a} />
                  ))}
                </DropdownMenuContent>
              </DropdownMenu>
            )}
            {buttons?.map((b) => <ActionButton key={b.key} action={b} />)}
            <button
              type="button"
              onClick={() => (closeHref ? router.push(closeHref) : router.back())}
              className={buttonVariants({ variant: "outline", size: "lg" })}
            >
              {labels.common.close}
            </button>
            {primary && !primary.hidden && <SplitButton primary={primary} menu={primaryMenu} />}
          </div>
        </div>
      </div>

      <div className="flex flex-col gap-3 p-4">
        {banner}
        {header && <section className="rounded-xl border bg-card p-4">{header}</section>}
        {tabs && tabs.length > 0 && (
          <section className="overflow-hidden rounded-xl border bg-card">
            <div className="flex items-center justify-between gap-2 border-b px-3">
              <div className="flex items-center gap-1 overflow-x-auto">
                {tabs.map((t) => {
                  const Icon = t.icon;
                  const on = t.key === active?.key;
                  return (
                    <button
                      key={t.key}
                      type="button"
                      onClick={() => setTab(t.key)}
                      className={cn(
                        "relative flex h-11 items-center gap-1.5 px-3 text-[13px] whitespace-nowrap transition-colors",
                        on ? "font-semibold text-foreground" : "text-muted-foreground hover:text-foreground",
                      )}
                    >
                      {Icon && <Icon className="size-4" />}
                      {t.label}
                      {t.badge}
                      {on && <span className="absolute inset-x-2 bottom-0 h-0.5 rounded-full bg-primary" />}
                    </button>
                  );
                })}
              </div>
              {active?.action && <div className="shrink-0 py-1.5">{active.action}</div>}
            </div>
            <div className="min-w-0">{active?.content}</div>
          </section>
        )}
        {children}
      </div>

      {details && (
        <Sheet open={detailsOpen} onOpenChange={setDetailsOpen}>
          <SheetContent side="left" className="w-96 sm:max-w-md">
            <SheetHeader>
              <SheetTitle>{labels.common.details}</SheetTitle>
            </SheetHeader>
            <div className="overflow-y-auto px-4 pb-6">{details}</div>
          </SheetContent>
        </Sheet>
      )}
    </div>
  );
}

/** Plain titled card section used inside detail screens. */
export function Section({ title, icon: Icon, action, children, className, bodyClassName }: { title?: ReactNode; icon?: LucideIcon; action?: ReactNode; children: ReactNode; className?: string; bodyClassName?: string }) {
  return (
    <section className={cn("rounded-xl border bg-card", className)}>
      {(title || action) && (
        <div className="flex items-center justify-between gap-2 border-b px-4 py-2.5">
          <h2 className="flex items-center gap-2 text-sm font-semibold">
            {Icon && <Icon className="size-4 text-muted-foreground" />}
            {title}
          </h2>
          {action}
        </div>
      )}
      <div className={cn("p-4", bodyClassName)}>{children}</div>
    </section>
  );
}
