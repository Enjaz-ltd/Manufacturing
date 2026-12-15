import { cn } from "@/lib/utils";
import type { Tone } from "@/lib/types/common";

export const toneClasses: Record<Tone, string> = {
  info: "bg-info-soft text-info",
  success: "bg-success-soft text-success",
  warning: "bg-warning-soft text-warning",
  danger: "bg-danger-soft text-danger",
  neutral: "bg-neutral-soft text-neutral",
  violet: "bg-violet-soft text-violet",
  brand: "bg-primary text-primary-foreground",
};

/** Pill with a leading dot, as in the screenshots ("● مفتوح"). */
export function StatusBadge({
  label,
  tone = "neutral",
  dot = true,
  className,
}: {
  label: string;
  tone?: Tone;
  dot?: boolean;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex h-5 items-center gap-1 rounded-full px-2 text-[11px] font-medium whitespace-nowrap",
        toneClasses[tone],
        className,
      )}
    >
      {dot && <span className="size-1.5 rounded-full bg-current" />}
      {label}
    </span>
  );
}

/** Build a typed badge for a domain status map. */
export function makeStatusBadge<S extends string>(map: Record<S, { label: string; tone: Tone }>) {
  return function DomainStatusBadge({ status, className }: { status: S; className?: string }) {
    const m = map[status];
    return <StatusBadge label={m?.label ?? status} tone={m?.tone ?? "neutral"} className={className} />;
  };
}

/** Small count chip used in status tabs (e.g. red "1" for overdue). */
export function CountChip({ count, tone = "neutral", active }: { count: number; tone?: Tone; active?: boolean }) {
  return (
    <span
      className={cn(
        "inline-flex h-4.5 min-w-4.5 items-center justify-center rounded-full px-1 text-[10px] font-semibold",
        active ? "bg-primary text-primary-foreground" : toneClasses[tone],
      )}
    >
      {count}
    </span>
  );
}
