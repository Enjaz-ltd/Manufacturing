import { Cog, Hand, Rows3 } from "lucide-react";
import { StatusBadge } from "@/components/common/status-badge";
import { labels } from "@/lib/i18n/labels";
import type { WorkCenterType } from "@/lib/types/manufacturing";

const L = labels.workCenters;

export function ActiveBadge({ active }: { active: boolean }) {
  return <StatusBadge label={active ? labels.common.active : labels.common.inactive} tone={active ? "success" : "neutral"} />;
}

const typeIcon = { line: Rows3, machine: Cog, manual: Hand } as const;

export function WorkCenterTypeLabel({ type }: { type: WorkCenterType }) {
  const Icon = typeIcon[type];
  return (
    <span className="inline-flex items-center gap-1.5">
      <Icon className="size-3.5 text-muted-foreground" />
      {L.types[type]}
    </span>
  );
}
