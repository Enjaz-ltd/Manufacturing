import { Ghost, Star } from "lucide-react";
import { makeStatusBadge, StatusBadge } from "@/components/common/status-badge";
import { labels } from "@/lib/i18n/labels";
import type { ComponentKind } from "@/lib/engine/explode";
import type { BomStatus, BomType } from "@/lib/types/manufacturing";

const L = labels.boms;

export const BomStatusBadge = makeStatusBadge<BomStatus>({
  draft: { label: L.statuses.draft, tone: "warning" },
  active: { label: L.statuses.active, tone: "success" },
  archived: { label: L.statuses.archived, tone: "neutral" },
});

export function BomTypeLabel({ type }: { type: BomType }) {
  if (type === "phantom")
    return (
      <span className="inline-flex items-center gap-1 text-violet">
        <Ghost className="size-3.5" />
        {L.types.phantom}
      </span>
    );
  return <span>{L.types.manufacture}</span>;
}

export function DefaultBadge() {
  return (
    <span className="inline-flex items-center gap-1 text-[11px] font-medium text-warning">
      <Star className="size-3 fill-current" />
      {L.defaultBadge}
    </span>
  );
}

const kindTone = { raw: "neutral", normal: "neutral", semi: "info", finished: "success", phantom: "violet" } as const;

export function KindBadge({ kind }: { kind: ComponentKind }) {
  return <StatusBadge label={L.kinds[kind]} tone={kindTone[kind]} dot={false} />;
}

/** "BOM-OJ-250 · v1" */
export function BomRef({ code, version }: { code: string; version: number }) {
  return (
    <span className="font-mono text-xs" dir="ltr">
      {code} · v{version}
    </span>
  );
}
