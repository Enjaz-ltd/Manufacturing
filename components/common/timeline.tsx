import type { LucideIcon } from "lucide-react";
import { History } from "lucide-react";
import type { ReactNode } from "react";
import { formatAmount, formatDateTime } from "@/lib/format";
import { labels } from "@/lib/i18n/labels";
import type { AuditEntry, Tone } from "@/lib/types/common";
import { cn } from "@/lib/utils";
import { EmptyState } from "./states";
import { toneClasses } from "./status-badge";

export interface TimelineItem {
  id: string;
  title: ReactNode;
  at?: string;
  meta?: ReactNode;
  body?: ReactNode;
  icon?: LucideIcon;
  tone?: Tone;
}

/** Vertical timeline (start-aligned rail for RTL). */
export function Timeline({ items, className }: { items: TimelineItem[]; className?: string }) {
  return (
    <ol className={cn("relative space-y-4 ps-6", className)}>
      <span className="absolute inset-y-1 start-[9px] w-px bg-border" aria-hidden />
      {items.map((it) => {
        const Icon = it.icon;
        return (
          <li key={it.id} className="relative">
            <span
              className={cn(
                "absolute -start-6 top-0.5 flex size-[19px] items-center justify-center rounded-full ring-4 ring-background",
                toneClasses[it.tone ?? "neutral"],
              )}
            >
              {Icon ? <Icon className="size-3" /> : <span className="size-1.5 rounded-full bg-current" />}
            </span>
            <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
              <span className="text-sm font-medium">{it.title}</span>
              {it.at && <span className="text-[11px] text-muted-foreground tabular-nums">{formatDateTime(it.at)}</span>}
            </div>
            {it.meta && <div className="text-xs text-muted-foreground">{it.meta}</div>}
            {it.body && <div className="mt-1 text-xs">{it.body}</div>}
          </li>
        );
      })}
    </ol>
  );
}

const fmtChange = (v: string | number | null | undefined) =>
  v === null || v === undefined || v === "" ? "—" : typeof v === "number" ? formatAmount(v).replace(/\.00$/, "") : v;

/** Audit trail rendered as a timeline, newest first. */
export function AuditTrail({ entries, className }: { entries: AuditEntry[]; className?: string }) {
  if (!entries.length) return <EmptyState icon={History} title={labels.common.auditTrail} body="لا توجد أحداث مسجلة بعد." />;
  const sorted = [...entries].sort((a, b) => b.at.localeCompare(a.at));
  return (
    <Timeline
      className={className}
      items={sorted.map((e) => ({
        id: e.id,
        title: e.label,
        at: e.at,
        tone: toneForAction(e.action),
        meta: (
          <>
            {e.userName} · {labels.roles[e.role]}
          </>
        ),
        body:
          e.details || e.changes?.length ? (
            <div className="space-y-1">
              {e.details && <p className="text-muted-foreground">{e.details}</p>}
              {e.changes?.map((c, i) => (
                <p key={i} className="text-muted-foreground">
                  <span className="font-medium text-foreground">{c.field}:</span> {fmtChange(c.from)} ← {fmtChange(c.to)}
                </p>
              ))}
            </div>
          ) : undefined,
      }))}
    />
  );
}

function toneForAction(action: string): Tone {
  if (/(cancel|delete|deactivate|archive|unreserve)/.test(action)) return "danger";
  if (/(correct|reopen)/.test(action)) return "warning";
  if (/(release|activate|post|close|receive|confirm|complete)/.test(action)) return "success";
  if (/(create|copy|version)/.test(action)) return "info";
  return "neutral";
}
