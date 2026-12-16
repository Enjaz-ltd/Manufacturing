import Link from "next/link";
import { makeStatusBadge } from "@/components/common/status-badge";
import { labels } from "@/lib/i18n/labels";
import type { ConfirmationType } from "@/lib/types/manufacturing";

const C = labels.confirmations;

export const ConfirmationTypeBadge = makeStatusBadge<ConfirmationType>({
  partial: { label: C.types.partial, tone: "info" },
  final: { label: C.types.final, tone: "success" },
});

export function ConfirmationLink({ id, number }: { id: string; number: string }) {
  return (
    <Link href={`/manufacturing/confirmations/${id}`} className="font-mono text-xs font-semibold text-primary hover:underline" dir="ltr" onClick={(e) => e.stopPropagation()}>
      {number}
    </Link>
  );
}
