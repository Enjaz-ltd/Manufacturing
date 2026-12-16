import { AlertTriangle, Inbox, RotateCcw, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { labels } from "@/lib/i18n/labels";
import { cn } from "@/lib/utils";

export function EmptyState({
  title = labels.common.emptyTitle,
  body = labels.common.emptyBody,
  icon: Icon = Inbox,
  action,
  className,
}: {
  title?: string;
  body?: ReactNode;
  icon?: LucideIcon;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-col items-center justify-center gap-2 px-6 py-12 text-center", className)}>
      <span className="mb-1 inline-flex size-12 items-center justify-center rounded-full bg-muted">
        <Icon className="size-6 text-muted-foreground" />
      </span>
      <p className="text-sm font-semibold">{title}</p>
      {body && <p className="max-w-sm text-xs text-muted-foreground">{body}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

export function ErrorState({
  title = labels.common.errorTitle,
  body = labels.common.errorBody,
  onRetry,
  className,
}: {
  title?: string;
  body?: ReactNode;
  onRetry?: () => void;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-col items-center justify-center gap-2 px-6 py-12 text-center", className)}>
      <span className="mb-1 inline-flex size-12 items-center justify-center rounded-full bg-danger-soft">
        <AlertTriangle className="size-6 text-danger" />
      </span>
      <p className="text-sm font-semibold">{title}</p>
      <p className="max-w-sm text-xs text-muted-foreground">{body}</p>
      {onRetry && (
        <Button variant="outline" size="sm" className="mt-2" onClick={onRetry}>
          <RotateCcw />
          {labels.common.retry}
        </Button>
      )}
    </div>
  );
}

export function LoadingSkeleton({ variant = "table", rows = 8 }: { variant?: "table" | "document" | "cards"; rows?: number }) {
  if (variant === "cards") {
    return (
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5" aria-busy>
        {Array.from({ length: 5 }).map((_, i) => (
          <Skeleton key={i} className="h-24 rounded-xl" />
        ))}
      </div>
    );
  }
  if (variant === "document") {
    return (
      <div className="space-y-4 p-4" aria-busy>
        <Skeleton className="h-10 w-64" />
        <div className="grid grid-cols-2 gap-3 rounded-xl border p-4 md:grid-cols-4">
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="space-y-2">
              <Skeleton className="h-3 w-20" />
              <Skeleton className="h-8 w-full" />
            </div>
          ))}
        </div>
        <Skeleton className="h-64 w-full rounded-xl" />
      </div>
    );
  }
  return (
    <div className="space-y-2 p-3" aria-busy>
      <Skeleton className="h-8 w-full" />
      {Array.from({ length: rows }).map((_, i) => (
        <Skeleton key={i} className="h-7 w-full opacity-70" />
      ))}
    </div>
  );
}

/** Rule messages under a form: errors block, warnings inform. */
export function MessageList({ title, items, tone = "danger", className }: { title?: string; items: string[]; tone?: "danger" | "warning" | "info"; className?: string }) {
  if (!items.length) return null;
  const toneCls = { danger: "border-danger/30 bg-danger-soft text-danger", warning: "border-warning/30 bg-warning-soft text-warning", info: "border-info/30 bg-info-soft text-info" }[tone];
  return (
    <div className={cn("space-y-1 rounded-xl border px-4 py-2.5 text-sm", toneCls, className)}>
      {title && <p className="flex items-center gap-1.5 font-semibold"><AlertTriangle className="size-4" />{title}</p>}
      <ul className="list-disc space-y-0.5 ps-5 text-xs">
        {items.map((m) => (
          <li key={m}>{m}</li>
        ))}
      </ul>
    </div>
  );
}
