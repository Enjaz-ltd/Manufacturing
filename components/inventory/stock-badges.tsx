import Link from "next/link";
import { makeStatusBadge, StatusBadge } from "@/components/common/status-badge";
import { isExpired } from "@/lib/engine/batches";
import { labels } from "@/lib/i18n/labels";
import type { Batch, GoodsIssue, GoodsReceipt, IssueSource, ReceiptKind } from "@/lib/types/inventory";

const L = labels.inventory;

export const IssueSourceBadge = makeStatusBadge<IssueSource>({
  manual: { label: L.sources.manual, tone: "info" },
  backflush: { label: L.sources.backflush, tone: "violet" },
});

export const ReceiptKindBadge = makeStatusBadge<ReceiptKind>({
  production_receipt: { label: L.kinds.production_receipt, tone: "success" },
  component_return: { label: L.kinds.component_return, tone: "warning" },
  other_receipt: { label: L.kinds.other_receipt, tone: "neutral" },
});

/** "تصحيح" on a correction, "مُصحَّح" on a corrected document. */
export function CorrectionBadge({ doc }: { doc: Pick<GoodsIssue | GoodsReceipt, "isCorrection" | "correctedById"> }) {
  if (doc.isCorrection) return <StatusBadge label={L.correctionBadge} tone="warning" />;
  if (doc.correctedById) return <StatusBadge label={L.correctedBadge} tone="neutral" />;
  return null;
}

export type BatchState = "available" | "locked" | "expired" | "empty";

export function batchState(b: Batch, date: string): BatchState {
  if (b.qty <= 1e-9) return "empty";
  if (b.status === "locked") return "locked";
  return isExpired(b, date) ? "expired" : "available";
}

export const BatchStateBadge = makeStatusBadge<BatchState>({
  available: { label: L.batchStatuses.available, tone: "success" },
  locked: { label: L.batchStatuses.locked, tone: "neutral" },
  expired: { label: L.batchStatuses.expired, tone: "danger" },
  empty: { label: L.batchStatuses.empty, tone: "neutral" },
});

export function IssueLink({ id, number }: { id: string; number: string }) {
  return (
    <Link href={`/inventory/goods-issues/${id}`} className="font-mono text-xs font-semibold text-primary hover:underline" dir="ltr" onClick={(e) => e.stopPropagation()}>
      {number}
    </Link>
  );
}

export function ReceiptLink({ id, number }: { id: string; number: string }) {
  return (
    <Link href={`/inventory/goods-receipts/${id}`} className="font-mono text-xs font-semibold text-primary hover:underline" dir="ltr" onClick={(e) => e.stopPropagation()}>
      {number}
    </Link>
  );
}
